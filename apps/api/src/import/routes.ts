import crypto from 'node:crypto';
import { Hono } from 'hono';
import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  CareerProfileDocSchema,
  createDefaultPortfolioDoc,
  fromJsonResume,
} from '@signalfolio/schema';
import {
  buildPortfolioDraftFromProfile,
  parseResumeText,
  parseResumeWithAi,
} from '@signalfolio/ai';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import {
  aiRuns,
  auditLog,
  careerProfileRevisions,
  careerProfiles,
  integrations,
  portfolios,
  sourceDocuments,
} from '../db/schema.js';
import type { StorageAdapter } from '../storage/adapter.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';
import { getFeatureSwitches } from '../lib/system-settings.js';
import {
  ImportValidationError,
  detectKindFromFilename,
  extractTextFromBuffer,
  validateMagicBytes,
  type ResumeFileKind,
} from './extract.js';
import { importGithubRepos } from './github.js';
import { realtimeBus } from '../realtime/bus.js';
import { applyProfileMergeDecisions, computeProfileMergeDiff } from './diff-merge.js';

const GithubImportSchema = z.object({
  username: z.string().min(1).max(60),
});

const TextImportSchema = z.object({
  text: z.string().min(40).max(200000),
  filename: z.string().max(120).optional().default('pasted-resume.txt'),
  async: z.boolean().optional().default(false),
});

function slugifySubdomain(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return base || 'portfolio';
}

export function createImportRoutes(dbCtx: DatabaseContext, storage: StorageAdapter): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  const cancelledJobs = new Set<string>();

  async function runExtractionPipeline(opts: {
    docId: string;
    userId: string;
    bytes: Uint8Array;
    kind: ResumeFileKind;
    filename: string;
    storagePath: string;
    enableOcr: boolean;
  }) {
    const isCancelled = () => cancelledJobs.has(opts.docId);

    const emitProgress = (stage: string, progressPct: number, extra?: Record<string, unknown>) => {
      realtimeBus.publish(`user:${opts.userId}`, 'parse.progress', {
        documentId: opts.docId,
        filename: opts.filename,
        stage,
        progressPct,
        ...extra,
      });
    };

    try {
      await dbCtx.db
        .update(sourceDocuments)
        .set({ stage: 'reading', progressPct: 25, updatedAt: new Date() })
        .where(eq(sourceDocuments.id, opts.docId));
      emitProgress('reading', 25);

      const outcome = await extractTextFromBuffer(opts.bytes, opts.kind, {
        enableOcr: opts.enableOcr,
      });

      if (isCancelled()) return;

      if (outcome.scanned) {
        await dbCtx.db
          .update(sourceDocuments)
          .set({
            status: 'scanned_pdf',
            stage: 'scanned',
            progressPct: 100,
            error:
              'This looks like an image-only scanned PDF with no selectable text layer. Use local OCR, paste text, or enter details manually.',
            updatedAt: new Date(),
          })
          .where(eq(sourceDocuments.id, opts.docId));
        emitProgress('scanned', 100);
        return;
      }

      await dbCtx.db
        .update(sourceDocuments)
        .set({ stage: 'understanding', progressPct: 58, updatedAt: new Date() })
        .where(eq(sourceDocuments.id, opts.docId));
      emitProgress('understanding', 58);

      if (isCancelled()) return;

      let parseResult;
      if (opts.kind === 'json') {
        try {
          const parsedJson = JSON.parse(outcome.text);
          const doc = fromJsonResume(parsedJson);
          parseResult = {
            doc,
            fields: [
              { field: 'basics.name', valuePreview: doc.basics.name, span: 'JSON Resume', confidence: 1 },
            ],
            warnings: [],
            injectionFlagged: false,
            rawText: outcome.text,
          };
        } catch {
          parseResult = parseResumeText(outcome.text, opts.filename);
        }
      } else {
        parseResult = await parseResumeWithAi(outcome.text, opts.filename);
      }

      if (isCancelled()) return;

      await dbCtx.db
        .update(sourceDocuments)
        .set({ stage: 'checking', progressPct: 86, updatedAt: new Date() })
        .where(eq(sourceDocuments.id, opts.docId));
      emitProgress('checking', 86);

      if (isCancelled()) return;

      await dbCtx.db
        .update(sourceDocuments)
        .set({
          status: 'pending_review',
          stage: 'review',
          progressPct: 100,
          parseResult: parseResult as unknown as Record<string, unknown>,
          error: null,
          updatedAt: new Date(),
        })
        .where(eq(sourceDocuments.id, opts.docId));
      emitProgress('review', 100);
    } catch (err) {
      if (isCancelled()) return;
      const msg =
        err instanceof ImportValidationError
          ? `${err.message} ${err.nextStep}`
          : err instanceof Error
            ? err.message
            : 'Unable to process resume file.';
      await dbCtx.db
        .update(sourceDocuments)
        .set({
          status: 'error',
          stage: 'failed',
          progressPct: 0,
          error: msg,
          updatedAt: new Date(),
        })
        .where(eq(sourceDocuments.id, opts.docId));
      emitProgress('failed', 0, { error: msg });
    } finally {
      // Delete raw uploaded file immediately after parsing by default
      await storage.delete(opts.storagePath).catch(() => {});
    }
  }

  router.post('/resume', async (c) => {
    const user = requireAuth(c);
    const isAsync = c.req.query('async') === 'true';
    const enableOcr = c.req.query('ocr') === 'true';

    const formData = await c.req.formData().catch(() => null);
    const file = formData?.get('file');
    if (!(file instanceof File)) {
      return c.json(
        {
          error: 'missing_file',
          message: 'Please attach a PDF or DOCX resume file.',
          nextStep: 'Choose a .pdf or .docx file (or paste your resume text).',
        },
        400,
      );
    }

    const kind = detectKindFromFilename(file.name);
    if (!kind) {
      return c.json(
        {
          error: 'unsupported_format',
          message: `Unsupported file format for "${file.name}".`,
          nextStep: 'Upload a PDF or DOCX file (TXT/JSON also accepted), or switch to Paste Text.',
        },
        400,
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength === 0) {
      return c.json(
        {
          error: 'empty_file',
          message: 'Uploaded file is empty (0 bytes).',
          nextStep: 'Choose a valid resume file or paste your text directly.',
        },
        400,
      );
    }
    if (bytes.byteLength > 10 * 1024 * 1024) {
      return c.json(
        {
          error: 'file_too_large',
          message: 'File exceeds the 10 MB upload limit.',
          nextStep: 'Export a lighter PDF/DOCX or paste your resume text.',
        },
        400,
      );
    }
    if (!validateMagicBytes(bytes, kind)) {
      return c.json(
        {
          error: 'magic_byte_mismatch',
          message: `File contents do not match declared ${kind.toUpperCase()} format.`,
          nextStep: 'Ensure the file is a valid PDF or DOCX (not a renamed image/webpage).',
        },
        400,
      );
    }

    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');

    if (!enableOcr && !isAsync) {
      const cachedRows = await dbCtx.db
        .select()
        .from(sourceDocuments)
        .where(and(eq(sourceDocuments.userId, user.id), eq(sourceDocuments.sha256, sha256)))
        .limit(1);

      const existingDoc = cachedRows[0];
      if (existingDoc && existingDoc.parseResult && existingDoc.status !== 'error') {
        return c.json({
          documentId: existingDoc.id,
          cached: true,
          kind: existingDoc.kind,
          parseResult: existingDoc.parseResult,
        });
      }
    }

    const storagePath = `imports/${user.id}/${sha256}-${Date.now()}.${kind}`;
    await storage.put(storagePath, bytes, { contentType: file.type || 'application/octet-stream' });

    if (isAsync) {
      const [job] = await dbCtx.db
        .insert(sourceDocuments)
        .values({
          userId: user.id,
          storagePath,
          filename: file.name,
          kind,
          sha256,
          status: 'processing',
          stage: 'reading',
          progressPct: 20,
          parseResult: null,
        })
        .returning();

      const jobId = job!.id;
      void runExtractionPipeline({
        docId: jobId,
        userId: user.id,
        bytes,
        kind,
        filename: file.name,
        storagePath,
        enableOcr,
      });

      return c.json(
        {
          documentId: jobId,
          async: true,
          filename: file.name,
          kind,
          stage: 'reading',
          progressPct: 20,
        },
        202,
      );
    }

    // Synchronous path (keeps direct API callers & integration tests fast)
    let outcome;
    try {
      outcome = await extractTextFromBuffer(bytes, kind, { enableOcr });
    } catch (err) {
      if (err instanceof ImportValidationError) {
        return c.json(
          { error: err.code, message: err.message, nextStep: err.nextStep },
          err.statusCode as 400 | 422,
        );
      }
      const msg = err instanceof Error ? err.message : 'Unable to extract text from file.';
      return c.json({ error: 'extraction_failed', message: msg }, 400);
    } finally {
      await storage.delete(storagePath).catch(() => {});
    }

    if (outcome.scanned) {
      const [failedDoc] = await dbCtx.db
        .insert(sourceDocuments)
        .values({
          userId: user.id,
          storagePath,
          filename: file.name,
          kind,
          sha256,
          status: 'scanned_pdf',
          stage: 'scanned',
          progressPct: 100,
          parseResult: null,
          error: 'No selectable text layer detected.',
        })
        .returning();

      return c.json(
        {
          error: 'scanned_pdf',
          documentId: failedDoc?.id,
          message:
            'This looks like a scanned document with no text layer. Run local OCR, paste text, or enter details manually.',
          nextStep: 'Upload a text-based PDF/DOCX, try local OCR, or enter details manually.',
        },
        422,
      );
    }

    let parseResult;
    if (kind === 'json') {
      try {
        const parsedJson = JSON.parse(outcome.text);
        const doc = fromJsonResume(parsedJson);
        parseResult = {
          doc,
          fields: [
            { field: 'basics.name', valuePreview: doc.basics.name, span: 'JSON Resume', confidence: 1 },
          ],
          warnings: [],
          injectionFlagged: false,
          rawText: outcome.text,
        };
      } catch {
        parseResult = parseResumeText(outcome.text, file.name);
      }
    } else {
      parseResult = await parseResumeWithAi(outcome.text, file.name);
    }

    const [createdDoc] = await dbCtx.db
      .insert(sourceDocuments)
      .values({
        userId: user.id,
        storagePath,
        filename: file.name,
        kind,
        sha256,
        status: 'pending_review',
        stage: 'review',
        progressPct: 100,
        parseResult: parseResult as unknown as Record<string, unknown>,
      })
      .returning();

    return c.json({
      documentId: createdDoc!.id,
      cached: false,
      kind,
      pageCount: outcome.pageCount,
      ocrUsed: outcome.ocrUsed ?? false,
      parseResult,
    });
  });

  router.post('/text', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.json().catch(() => null);
    const parsed = TextImportSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          error: 'validation_error',
          message: 'Please paste at least 40 characters of resume text.',
          nextStep: 'Copy your full resume text or upload a PDF/DOCX file.',
        },
        400,
      );
    }

    const sha256 = crypto.createHash('sha256').update(parsed.data.text).digest('hex');
    const [job] = await dbCtx.db
      .insert(sourceDocuments)
      .values({
        userId: user.id,
        storagePath: 'inline-text',
        filename: parsed.data.filename,
        kind: 'txt',
        sha256,
        status: parsed.data.async ? 'processing' : 'pending_review',
        stage: parsed.data.async ? 'understanding' : 'review',
        progressPct: parsed.data.async ? 55 : 100,
        parseResult: null,
      })
      .returning();

    const jobId = job!.id;
    if (parsed.data.async) {
      void (async () => {
        try {
          const parseResult = await parseResumeWithAi(parsed.data.text, parsed.data.filename);
          if (cancelledJobs.has(jobId)) return;
          await dbCtx.db
            .update(sourceDocuments)
            .set({
              status: 'pending_review',
              stage: 'review',
              progressPct: 100,
              parseResult: parseResult as unknown as Record<string, unknown>,
              updatedAt: new Date(),
            })
            .where(eq(sourceDocuments.id, jobId));
        } catch (err) {
          if (cancelledJobs.has(jobId)) return;
          await dbCtx.db
            .update(sourceDocuments)
            .set({
              status: 'error',
              stage: 'failed',
              progressPct: 0,
              error: err instanceof Error ? err.message : 'Unable to parse pasted text.',
              updatedAt: new Date(),
            })
            .where(eq(sourceDocuments.id, jobId));
        }
      })();
      return c.json({ documentId: jobId, async: true, stage: 'understanding', progressPct: 55 }, 202);
    }

    const parseResult = await parseResumeWithAi(parsed.data.text, parsed.data.filename);
    await dbCtx.db
      .update(sourceDocuments)
      .set({
        parseResult: parseResult as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(sourceDocuments.id, jobId));

    return c.json({
      documentId: jobId,
      kind: 'txt',
      parseResult,
    });
  });

  router.get('/active', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(sourceDocuments)
      .where(
        and(
          eq(sourceDocuments.userId, user.id),
          inArray(sourceDocuments.stage, [
            'uploading',
            'reading',
            'understanding',
            'checking',
            'building',
            'review',
            'scanned',
          ]),
        ),
      )
      .orderBy(desc(sourceDocuments.updatedAt))
      .limit(1);

    const active = rows[0];
    if (!active) {
      return c.json({ activeJob: null });
    }
    return c.json({
      activeJob: {
        documentId: active.id,
        filename: active.filename,
        kind: active.kind,
        status: active.status,
        stage: active.stage,
        progressPct: active.progressPct,
        error: active.error,
        parseResult: active.parseResult,
        updatedAt: active.updatedAt.toISOString(),
      },
    });
  });

  router.get('/:id/status', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const rows = await dbCtx.db
      .select()
      .from(sourceDocuments)
      .where(and(eq(sourceDocuments.id, id), eq(sourceDocuments.userId, user.id)))
      .limit(1);

    const doc = rows[0];
    if (!doc) {
      return c.json({ error: 'not_found' }, 404);
    }

    return c.json({
      documentId: doc.id,
      filename: doc.filename,
      kind: doc.kind,
      status: doc.status,
      stage: doc.stage,
      progressPct: doc.progressPct,
      error: doc.error,
      parseResult: doc.parseResult,
      updatedAt: doc.updatedAt.toISOString(),
    });
  });

  router.post('/:id/cancel', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const rows = await dbCtx.db
      .select()
      .from(sourceDocuments)
      .where(and(eq(sourceDocuments.id, id), eq(sourceDocuments.userId, user.id)))
      .limit(1);
    const doc = rows[0];
    if (!doc) {
      return c.json({ error: 'not_found' }, 404);
    }

    cancelledJobs.add(id);
    await dbCtx.db
      .update(sourceDocuments)
      .set({
        status: 'cancelled',
        stage: 'cancelled',
        progressPct: 0,
        updatedAt: new Date(),
      })
      .where(and(eq(sourceDocuments.id, id), eq(sourceDocuments.userId, user.id)));

    if (doc.storagePath && doc.storagePath !== 'inline-text') {
      await storage.delete(doc.storagePath).catch(() => {});
    }

    return c.json({ ok: true, stage: 'cancelled' });
  });

  router.post('/:id/confirm', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');

    const docRows = await dbCtx.db
      .select()
      .from(sourceDocuments)
      .where(and(eq(sourceDocuments.id, id), eq(sourceDocuments.userId, user.id)))
      .limit(1);

    const srcDoc = docRows[0];
    if (!srcDoc) {
      return c.json({ error: 'not_found' }, 404);
    }

    const body = await c.req.json().catch(() => null);
    const parsedProfile = CareerProfileDocSchema.safeParse(body?.doc ?? body);
    if (!parsedProfile.success) {
      return c.json({ error: 'validation_error', issues: parsedProfile.error.issues }, 400);
    }

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) {
      return c.json({ error: 'career_profile_missing' }, 404);
    }

    const nextRev = (cp.revision ?? 1) + 1;
    const [updated] = await dbCtx.db
      .update(careerProfiles)
      .set({
        doc: parsedProfile.data,
        revision: nextRev,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(careerProfiles.id, cp.id), eq(careerProfiles.userId, user.id)))
      .returning();

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: cp.id,
      userId: user.id,
      revision: nextRev,
      doc: parsedProfile.data,
      source: 'import',
    });

    realtimeBus.publish(`user:${user.id}`, 'profile.changed', {
      revision: nextRev,
      source: 'import',
    });

    await dbCtx.db
      .update(sourceDocuments)
      .set({ status: 'confirmed', stage: 'completed', progressPct: 100, updatedAt: new Date() })
      .where(and(eq(sourceDocuments.id, srcDoc.id), eq(sourceDocuments.userId, user.id)));

    if (srcDoc.storagePath && srcDoc.storagePath !== 'inline-text') {
      await storage.delete(srcDoc.storagePath).catch(() => {});
    }

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'import.confirm',
      target: srcDoc.id,
      meta: { kind: srcDoc.kind },
    });

    return c.json({ careerProfile: updated });
  });

  router.post('/:id/confirm-and-build', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');

    const docRows = await dbCtx.db
      .select()
      .from(sourceDocuments)
      .where(and(eq(sourceDocuments.id, id), eq(sourceDocuments.userId, user.id)))
      .limit(1);

    const srcDoc = docRows[0];
    if (!srcDoc) {
      return c.json({ error: 'not_found' }, 404);
    }

    const body = await c.req.json().catch(() => null);
    const parsedProfile = CareerProfileDocSchema.safeParse(body?.doc ?? body);
    if (!parsedProfile.success) {
      return c.json({ error: 'validation_error', issues: parsedProfile.error.issues }, 400);
    }

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) {
      return c.json({ error: 'career_profile_missing' }, 404);
    }

    const now = new Date();
    const nextRev = (cp.revision ?? 1) + 1;
    const [updatedProfile] = await dbCtx.db
      .update(careerProfiles)
      .set({
        doc: parsedProfile.data,
        revision: nextRev,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(and(eq(careerProfiles.id, cp.id), eq(careerProfiles.userId, user.id)))
      .returning();

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: cp.id,
      userId: user.id,
      revision: nextRev,
      doc: parsedProfile.data,
      source: 'import',
    });

    realtimeBus.publish(`user:${user.id}`, 'profile.changed', {
      revision: nextRev,
      source: 'import-autobuild',
    });

    await dbCtx.db
      .update(sourceDocuments)
      .set({ status: 'confirmed', stage: 'completed', progressPct: 100, updatedAt: now })
      .where(and(eq(sourceDocuments.id, srcDoc.id), eq(sourceDocuments.userId, user.id)));

    if (srcDoc.storagePath && srcDoc.storagePath !== 'inline-text') {
      await storage.delete(srcDoc.storagePath).catch(() => {});
    }

    // Load switches & existing portfolios
    const [switches, ownedPortfolios] = await Promise.all([
      getFeatureSwitches(dbCtx),
      dbCtx.db
        .select()
        .from(portfolios)
        .where(eq(portfolios.userId, user.id))
        .orderBy(desc(portfolios.updatedAt)),
    ]);

    const rawTextFromParse =
      typeof (srcDoc.parseResult as { rawText?: unknown } | null)?.rawText === 'string'
        ? (srcDoc.parseResult as { rawText: string }).rawText
        : undefined;

    const targetExisting =
      ownedPortfolios.find((p) => p.status === 'draft') ?? ownedPortfolios[0] ?? null;

    const built = await buildPortfolioDraftFromProfile(parsedProfile.data, {
      sourceRef: srcDoc.filename || `${srcDoc.kind} import`,
      rawText: rawTextFromParse,
      allowedTemplates: switches.enabledTemplates,
      existingDraft: targetExisting?.draftDoc ?? null,
    });

    let portfolioRow;
    const preferNew = body?.createNew === true;
    const canCreateNew =
      ownedPortfolios.length === 0 ||
      (preferNew && (user.plan === 'pro' || ownedPortfolios.length < 2));

    if (canCreateNew || !targetExisting) {
      let candidateSub = slugifySubdomain(parsedProfile.data.basics.name);
      const subExists = await dbCtx.db
        .select({ id: portfolios.id })
        .from(portfolios)
        .where(eq(portfolios.subdomain, candidateSub))
        .limit(1);
      if (subExists.length > 0) {
        candidateSub = `${candidateSub}-${crypto.randomBytes(2).toString('hex')}`;
      }
      const [createdPort] = await dbCtx.db
        .insert(portfolios)
        .values({
          userId: user.id,
          careerProfileId: cp.id,
          title: built.draftDoc.title,
          subdomain: candidateSub,
          draftDoc: built.draftDoc ?? createDefaultPortfolioDoc(parsedProfile.data.basics.name, built.templateKey),
          settings: { qualityOverride: 'auto', enable3D: true },
          status: 'draft',
          updatedAt: now,
        })
        .returning();
      portfolioRow = createdPort;
    } else {
      const nextStatus = targetExisting.currentSnapshotId ? 'has_changes' : 'draft';
      const [updatedPort] = await dbCtx.db
        .update(portfolios)
        .set({
          title: built.draftDoc.title,
          draftDoc: built.draftDoc,
          status: nextStatus,
          updatedAt: now,
        })
        .where(and(eq(portfolios.id, targetExisting.id), eq(portfolios.userId, user.id)))
        .returning();
      portfolioRow = updatedPort;
    }

    await dbCtx.db.insert(aiRuns).values({
      userId: user.id,
      kind: 'portfolio_autobuild',
      provider: built.aiUsage.provider,
      model: built.aiUsage.model,
      inputTokens: built.aiUsage.inputTokens,
      outputTokens: built.aiUsage.outputTokens,
      costMicros: built.aiUsage.costMicros,
      accepted: true,
    });

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'import.confirm_and_build',
      target: portfolioRow?.id ?? srcDoc.id,
      meta: {
        documentId: srcDoc.id,
        detectedRole: built.detectedRole,
        templateKey: built.templateKey,
      },
    });

    return c.json({
      careerProfile: updatedProfile,
      portfolio: portfolioRow,
      autoBuild: {
        detectedRole: built.detectedRole,
        templateKey: built.templateKey,
        reason: built.reason,
      },
    });
  });

  router.post('/:id/diff', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const docRows = await dbCtx.db
      .select()
      .from(sourceDocuments)
      .where(and(eq(sourceDocuments.id, id), eq(sourceDocuments.userId, user.id)))
      .limit(1);
    const srcDoc = docRows[0];
    if (!srcDoc) return c.json({ error: 'not_found' }, 404);

    const body = await c.req.json().catch(() => null);
    const fallbackDoc = (srcDoc.parseResult as { doc?: unknown } | null)?.doc;
    const incomingParsed = CareerProfileDocSchema.safeParse(body?.doc ?? fallbackDoc);
    if (!incomingParsed.success) {
      return c.json({ error: 'validation_error', issues: incomingParsed.error.issues }, 400);
    }

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) return c.json({ error: 'career_profile_missing' }, 404);

    const diff = computeProfileMergeDiff(cp.doc, incomingParsed.data);
    return c.json(diff);
  });

  router.post('/:id/merge', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const docRows = await dbCtx.db
      .select()
      .from(sourceDocuments)
      .where(and(eq(sourceDocuments.id, id), eq(sourceDocuments.userId, user.id)))
      .limit(1);
    const srcDoc = docRows[0];
    if (!srcDoc) return c.json({ error: 'not_found' }, 404);

    const body = await c.req.json().catch(() => null);
    const fallbackDoc = (srcDoc.parseResult as { doc?: unknown } | null)?.doc;
    const incomingParsed = CareerProfileDocSchema.safeParse(body?.doc ?? fallbackDoc);
    if (!incomingParsed.success) {
      return c.json({ error: 'validation_error', issues: incomingParsed.error.issues }, 400);
    }

    const decisions =
      body?.decisions && typeof body.decisions === 'object'
        ? (body.decisions as Record<string, boolean>)
        : {};

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) return c.json({ error: 'career_profile_missing' }, 404);

    const mergedDoc = applyProfileMergeDecisions(cp.doc, incomingParsed.data, decisions);
    const nextRev = (cp.revision ?? 1) + 1;
    const now = new Date();

    const [updated] = await dbCtx.db
      .update(careerProfiles)
      .set({
        doc: mergedDoc,
        revision: nextRev,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(and(eq(careerProfiles.id, cp.id), eq(careerProfiles.userId, user.id)))
      .returning();

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: cp.id,
      userId: user.id,
      revision: nextRev,
      doc: mergedDoc,
      source: 'resume-merge',
    });

    await dbCtx.db
      .update(sourceDocuments)
      .set({ status: 'confirmed', stage: 'completed', progressPct: 100, updatedAt: now })
      .where(and(eq(sourceDocuments.id, srcDoc.id), eq(sourceDocuments.userId, user.id)));

    if (srcDoc.storagePath && srcDoc.storagePath !== 'inline-text') {
      await storage.delete(srcDoc.storagePath).catch(() => {});
    }

    realtimeBus.publish(`user:${user.id}`, 'profile.changed', {
      revision: nextRev,
      source: 'resume-merge',
    });

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'import.merge',
      target: srcDoc.id,
      meta: { acceptedCount: Object.values(decisions).filter(Boolean).length },
    });

    return c.json({ careerProfile: updated });
  });

  router.post('/github', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.json().catch(() => null);
    const parsed = GithubImportSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const result = await importGithubRepos(parsed.data.username);

    await dbCtx.db.insert(integrations).values({
      userId: user.id,
      provider: 'github',
      externalId: result.username,
      scopes: 'read:user',
      lastSyncedAt: new Date(),
    });

    return c.json(result);
  });

  return router;
}
