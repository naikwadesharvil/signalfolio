import crypto from 'node:crypto';
import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import { CareerProfileDocSchema, fromJsonResume } from '@signalfolio/schema';
import { parseResumeText, parseResumeWithAi } from '@signalfolio/ai';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import {
  auditLog,
  careerProfileRevisions,
  careerProfiles,
  integrations,
  sourceDocuments,
} from '../db/schema.js';
import type { StorageAdapter } from '../storage/adapter.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';
import { detectKindFromFilename, extractTextFromBuffer } from './extract.js';
import { importGithubRepos } from './github.js';

const GithubImportSchema = z.object({
  username: z.string().min(1).max(60),
});

export function createImportRoutes(dbCtx: DatabaseContext, storage: StorageAdapter): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.post('/resume', async (c) => {
    const user = requireAuth(c);
    const formData = await c.req.formData().catch(() => null);
    const file = formData?.get('file');
    if (!(file instanceof File)) {
      return c.json({ error: 'missing_file', message: 'Please attach a PDF, DOCX, TXT, or JSON Resume file.' }, 400);
    }

    const kind = detectKindFromFilename(file.name);
    if (!kind) {
      return c.json(
        { error: 'unsupported_format', message: 'Supported formats: PDF, DOCX, TXT, JSON.' },
        400,
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');

    // Reuse cached parse for same user + sha256 if already parsed cleanly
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

    const storagePath = `imports/${user.id}/${sha256}.${kind}`;
    await storage.put(storagePath, bytes, { contentType: file.type || 'application/octet-stream' });

    let outcome;
    try {
      outcome = await extractTextFromBuffer(bytes, kind);
    } catch (err) {
      await storage.delete(storagePath);
      const msg = err instanceof Error ? err.message : 'Unable to extract text from file.';
      return c.json({ error: 'extraction_failed', message: msg }, 400);
    }

    if (outcome.scanned) {
      const [failedDoc] = await dbCtx.db
        .insert(sourceDocuments)
        .values({
          userId: user.id,
          storagePath,
          kind,
          sha256,
          status: 'scanned_pdf',
          parseResult: null,
          error: 'No selectable text layer detected.',
        })
        .returning();

      return c.json(
        {
          error: 'scanned_pdf',
          documentId: failedDoc?.id,
          message:
            'This looks like a scanned document with no text layer. Please upload a text-based PDF/DOCX or use manual entry in Career Profile.',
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
          fields: [{ field: 'basics.name', valuePreview: doc.basics.name, span: 'JSON Resume', confidence: 1 }],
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
        kind,
        sha256,
        status: 'pending_review',
        parseResult: parseResult as unknown as Record<string, unknown>,
      })
      .returning();

    return c.json({
      documentId: createdDoc!.id,
      cached: false,
      kind,
      pageCount: outcome.pageCount,
      parseResult,
    });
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

    const [updated] = await dbCtx.db
      .update(careerProfiles)
      .set({
        doc: parsedProfile.data,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(careerProfiles.id, cp.id), eq(careerProfiles.userId, user.id)))
      .returning();

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: cp.id,
      userId: user.id,
      doc: parsedProfile.data,
      source: 'import',
    });

    await dbCtx.db
      .update(sourceDocuments)
      .set({ status: 'confirmed' })
      .where(and(eq(sourceDocuments.id, srcDoc.id), eq(sourceDocuments.userId, user.id)));

    // Data minimization: purge raw uploaded resume file after confirmation
    await storage.delete(srcDoc.storagePath);

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'import.confirm',
      target: srcDoc.id,
      meta: { kind: srcDoc.kind },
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
