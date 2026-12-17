import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import {
  CareerProfileDocSchema,
  PortfolioDocSchema,
  PortfolioSettingsSchema,
  createDefaultPortfolioDoc,
  makeProvenance,
  toJsonResume,
  type CareerProfileDoc,
} from '@signalfolio/schema';
import { CINEMATIC_FONT_FILES, renderOgSvg, renderPortfolioHtml } from '@signalfolio/renderer';
import {
  applyHealthFix,
  buildProfileGrowthTimeline,
  DEFAULT_ROLE_TAXONOMY,
  evaluateCareerIntelligence,
  evaluatePortfolioHealth,
  extractClaimsFromProfile,
  type HealthCheckResult,
} from '@signalfolio/ai';
import {
  exportResumeDocxBuffer,
  exportResumePdfBuffer,
  exportStaticSiteZipBuffer,
} from '@signalfolio/exporters';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import {
  auditLog,
  careerProfileRevisions,
  careerProfiles,
  portfolioSnapshots,
  portfolios,
  sourceDocuments,
} from '../db/schema.js';
import type { StorageAdapter } from '../storage/adapter.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';
import { getFeatureSwitches } from '../lib/system-settings.js';
import { realtimeBus } from '../realtime/bus.js';

const CreatePortfolioSchema = z.object({
  title: z.string().min(1).max(120),
  subdomain: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9-]+$/),
  templateKey: z.enum(['cinematic', 'constellation', 'path', 'gallery']).default('cinematic'),
});

export function computeProfileGaps(doc: CareerProfileDoc): {
  gaps: Array<{ id: string; section: string; message: string; severity: 'warn' | 'info' }>;
  checklist: Array<{ id: string; label: string; passed: boolean; hint: string }>;
  completenessPct: number;
} {
  const gaps: Array<{ id: string; section: string; message: string; severity: 'warn' | 'info' }> =
    [];

  if (!doc.basics.headline.trim()) {
    gaps.push({
      id: 'gap-headline',
      section: 'basics',
      message: 'Add a clear headline so recruiters know your role in 3 seconds.',
      severity: 'warn',
    });
  }
  if (!doc.basics.summary.trim()) {
    gaps.push({
      id: 'gap-summary',
      section: 'basics',
      message: 'Add a 2–3 sentence summary grounded in your real work.',
      severity: 'warn',
    });
  }
  if (!doc.basics.email && doc.basics.links.length === 0) {
    gaps.push({
      id: 'gap-contact',
      section: 'basics',
      message: 'No contact email or external link is set.',
      severity: 'warn',
    });
  }

  const projectsNoOutcome = doc.projects.filter((p) => !p.outcome?.trim());
  if (projectsNoOutcome.length > 0) {
    gaps.push({
      id: 'gap-project-outcome',
      section: 'projects',
      message: `${projectsNoOutcome.length} project${projectsNoOutcome.length > 1 ? 's have' : ' has'} no measurable outcome.`,
      severity: 'info',
    });
  }

  const projectsNoLink = doc.projects.filter((p) => !p.url && !p.repoUrl);
  if (projectsNoLink.length > 0) {
    gaps.push({
      id: 'gap-project-link',
      section: 'projects',
      message: `No live or repo link on ${projectsNoLink[0]?.name ?? 'a project'}.`,
      severity: 'info',
    });
  }

  if (doc.skills.length < 3) {
    gaps.push({
      id: 'gap-skills',
      section: 'skills',
      message: 'Add at least 3 skills linked to projects or roles.',
      severity: 'info',
    });
  }

  const checklist = [
    {
      id: 'chk-contact',
      label: 'Contact method present',
      passed: Boolean(doc.basics.email || doc.basics.links.length > 0),
      hint: 'Email or verified external link in Basics',
    },
    {
      id: 'chk-experience-or-projects',
      label: 'Evidence of work (projects or roles)',
      passed: doc.projects.length > 0 || doc.experience.length > 0,
      hint: 'At least 1 project or experience entry',
    },
    {
      id: 'chk-outcomes',
      label: 'Project outcomes recorded',
      passed: doc.projects.length > 0 && projectsNoOutcome.length === 0,
      hint: 'Each project specifies an observable outcome',
    },
    {
      id: 'chk-alt-text',
      label: 'All project media has alt text',
      passed: doc.projects.every((p) => p.media.every((m) => m.alt.trim().length > 0)),
      hint: 'Screen-reader accessibility requirement',
    },
  ];

  const passedCount = checklist.filter((c) => c.passed).length;
  const completenessPct = Math.round((passedCount / checklist.length) * 100);

  return { gaps, checklist, completenessPct };
}

export function createProtectedRoutes(
  dbCtx: DatabaseContext,
  storage?: StorageAdapter,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get('/overview', async (c) => {
    const user = requireAuth(c);
    const [cpRows, userPortfolios] = await Promise.all([
      dbCtx.db
        .select()
        .from(careerProfiles)
        .where(eq(careerProfiles.userId, user.id))
        .limit(1),
      dbCtx.db
        .select()
        .from(portfolios)
        .where(eq(portfolios.userId, user.id))
        .orderBy(desc(portfolios.updatedAt)),
    ]);

    const cp = cpRows[0];
    const analysis = cp
      ? computeProfileGaps(cp.doc)
      : { gaps: [], checklist: [], completenessPct: 0 };

    return c.json({
      careerProfile: cp ?? null,
      portfolios: userPortfolios,
      analysis,
    });
  });

  router.get('/career-profile', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return c.json({ error: 'not_found' }, 404);
    }

    const revisions = await dbCtx.db
      .select({
        id: careerProfileRevisions.id,
        source: careerProfileRevisions.source,
        createdAt: careerProfileRevisions.createdAt,
      })
      .from(careerProfileRevisions)
      .where(
        and(
          eq(careerProfileRevisions.careerProfileId, row.id),
          eq(careerProfileRevisions.userId, user.id),
        ),
      )
      .orderBy(desc(careerProfileRevisions.createdAt))
      .limit(20);

    return c.json({ careerProfile: row, revisions });
  });

  router.put('/career-profile', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.json().catch(() => null);
    const parsed = CareerProfileDocSchema.safeParse(body?.doc ?? body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const existing = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);

    const row = existing[0];
    if (!row) {
      return c.json({ error: 'not_found' }, 404);
    }

    const rawIfMatch = c.req.header('if-match')?.replace(/["']/g, '').trim();
    const expectedRev =
      rawIfMatch && /^\d+$/.test(rawIfMatch)
        ? Number.parseInt(rawIfMatch, 10)
        : typeof body?.baseRevision === 'number'
          ? body.baseRevision
          : undefined;

    let docToSave = parsed.data;
    let merged = false;

    if (expectedRev !== undefined && expectedRev !== row.revision) {
      const exactRevRows = await dbCtx.db
        .select({ doc: careerProfileRevisions.doc })
        .from(careerProfileRevisions)
        .where(
          and(
            eq(careerProfileRevisions.careerProfileId, row.id),
            eq(careerProfileRevisions.userId, user.id),
            eq(careerProfileRevisions.revision, expectedRev),
          ),
        )
        .limit(1);

      const baseDoc = exactRevRows[0]?.doc;
      if (!baseDoc) {
        return c.json(
          {
            error: 'revision_conflict',
            message: 'Your Career Profile was updated on another device or tab.',
            serverRevision: row.revision,
            serverProfile: row.doc,
            conflictingSections: ['profile'],
          },
          409,
        );
      }

      const sectionKeys = [
        'basics',
        'experience',
        'education',
        'projects',
        'skills',
        'awards',
        'activities',
        'evidence',
        'journal',
      ] as const;

      const serverChanged = new Set<string>(
        sectionKeys.filter((k) => JSON.stringify(row.doc[k]) !== JSON.stringify(baseDoc[k])),
      );
      const explicitChanged = Array.isArray(body?.changedSections)
        ? (body.changedSections as string[]).filter((s) =>
            (sectionKeys as readonly string[]).includes(s),
          )
        : null;
      const clientChanged =
        explicitChanged ??
        sectionKeys.filter((k) => JSON.stringify(parsed.data[k]) !== JSON.stringify(baseDoc[k]));

      const conflicts = clientChanged.filter(
        (k) =>
          serverChanged.has(k) &&
          JSON.stringify(parsed.data[k as keyof CareerProfileDoc]) !==
            JSON.stringify(row.doc[k as keyof CareerProfileDoc]),
      );

      if (conflicts.length > 0 || clientChanged.length === 0) {
        return c.json(
          {
            error: 'revision_conflict',
            message: 'Your Career Profile was updated on another device or tab.',
            serverRevision: row.revision,
            serverProfile: row.doc,
            conflictingSections: conflicts.length > 0 ? conflicts : ['profile'],
          },
          409,
        );
      }

      // Disjoint field changes: cleanly merge client sections onto current server doc
      const mergedDoc: Record<string, unknown> = { ...row.doc };
      for (const k of clientChanged) {
        mergedDoc[k] = parsed.data[k as keyof CareerProfileDoc];
      }
      docToSave = CareerProfileDocSchema.parse(mergedDoc);
      merged = true;
    }

    const nextRevision = (row.revision ?? 1) + 1;
    const [updated] = await dbCtx.db
      .update(careerProfiles)
      .set({
        doc: docToSave,
        revision: nextRevision,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(careerProfiles.id, row.id), eq(careerProfiles.userId, user.id)))
      .returning();

    const editSource = typeof body?.source === 'string' ? body.source : 'edit';
    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: row.id,
      userId: user.id,
      revision: nextRevision,
      doc: docToSave,
      source: editSource,
    });

    realtimeBus.publish(`user:${user.id}`, 'profile.changed', {
      revision: nextRevision,
      source: editSource,
      merged,
    });

    const revisions = await dbCtx.db
      .select({
        id: careerProfileRevisions.id,
        source: careerProfileRevisions.source,
        createdAt: careerProfileRevisions.createdAt,
      })
      .from(careerProfileRevisions)
      .where(
        and(
          eq(careerProfileRevisions.careerProfileId, row.id),
          eq(careerProfileRevisions.userId, user.id),
        ),
      )
      .orderBy(desc(careerProfileRevisions.createdAt))
      .limit(20);

    return c.json({ careerProfile: updated, revisions, merged });
  });

  router.post('/career-profile/revisions/:id/restore', async (c) => {
    const user = requireAuth(c);
    const revId = c.req.param('id');

    const revRows = await dbCtx.db
      .select()
      .from(careerProfileRevisions)
      .where(and(eq(careerProfileRevisions.id, revId), eq(careerProfileRevisions.userId, user.id)))
      .limit(1);

    const rev = revRows[0];
    if (!rev) {
      return c.json({ error: 'not_found' }, 404);
    }

    const [updated] = await dbCtx.db
      .update(careerProfiles)
      .set({
        doc: rev.doc,
        updatedAt: new Date(),
      })
      .where(and(eq(careerProfiles.id, rev.careerProfileId), eq(careerProfiles.userId, user.id)))
      .returning();

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: rev.careerProfileId,
      userId: user.id,
      doc: rev.doc,
      source: 'restore',
    });

    return c.json({ careerProfile: updated });
  });

  router.get('/career-profile/intelligence', async (c) => {
    const user = requireAuth(c);
    const roleKey = c.req.query('role') ?? 'full-stack-engineer';
    const customSkillsRaw = c.req.query('customSkills');

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) return c.json({ error: 'not_found' }, 404);

    const revs = await dbCtx.db
      .select({
        revision: careerProfileRevisions.revision,
        source: careerProfileRevisions.source,
        createdAt: careerProfileRevisions.createdAt,
        doc: careerProfileRevisions.doc,
      })
      .from(careerProfileRevisions)
      .where(and(eq(careerProfileRevisions.careerProfileId, cp.id), eq(careerProfileRevisions.userId, user.id)));

    const customTaxonomy = customSkillsRaw
      ? DEFAULT_ROLE_TAXONOMY.map((r) =>
          r.key === roleKey
            ? {
                ...r,
                expectedSkills: customSkillsRaw
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .slice(0, 12),
              }
            : r,
        )
      : undefined;

    const report = evaluateCareerIntelligence(cp.doc, roleKey, customTaxonomy);
    const growth = buildProfileGrowthTimeline(revs);

    return c.json({
      roles: DEFAULT_ROLE_TAXONOMY.map((r) => ({ key: r.key, label: r.label })),
      report,
      growth,
    });
  });

  router.post('/career-profile/intelligence/quick-fix', async (c) => {
    const user = requireAuth(c);
    const parsed = z
      .object({
        kind: z.enum(['link-matching-evidence', 'add-expected-skill']),
        targetId: z.string().min(1).max(120),
      })
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'validation_error' }, 400);
    }

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) return c.json({ error: 'not_found' }, 404);

    const nextDoc: CareerProfileDoc = structuredClone(cp.doc);
    let changed = false;

    if (parsed.data.kind === 'link-matching-evidence') {
      const skIdx = nextDoc.skills.findIndex((s) => s.id === parsed.data.targetId);
      if (skIdx >= 0) {
        const sk = nextDoc.skills[skIdx]!;
        const low = sk.name.toLowerCase();
        const matches = [
          ...nextDoc.projects
            .filter((p) => `${p.name} ${p.description} ${p.tagline}`.toLowerCase().includes(low))
            .map((p) => p.id),
          ...(nextDoc.activities ?? [])
            .filter((a) => `${a.title} ${a.description}`.toLowerCase().includes(low))
            .map((a) => a.id),
        ];
        if (matches.length > 0) {
          sk.evidenceIds = [...new Set([...sk.evidenceIds, ...matches])];
          changed = true;
        }
      }
    } else if (parsed.data.kind === 'add-expected-skill') {
      const exists = nextDoc.skills.some(
        (s) => s.name.toLowerCase() === parsed.data.targetId.toLowerCase(),
      );
      if (!exists) {
        nextDoc.skills.push({
          id: `sk-${Date.now().toString(36)}`,
          name: parsed.data.targetId,
          category: 'Core',
          level: 'proficient',
          evidenceIds: [],
          provenance: makeProvenance('typed', { ref: 'career-intelligence' }),
        });
        changed = true;
      }
    }

    if (!changed) return c.json({ careerProfile: cp, changed: false });

    const nextRev = (cp.revision ?? 1) + 1;
    const validated = CareerProfileDocSchema.parse(nextDoc);
    const [updated] = await dbCtx.db
      .update(careerProfiles)
      .set({ doc: validated, revision: nextRev, updatedAt: new Date() })
      .where(and(eq(careerProfiles.id, cp.id), eq(careerProfiles.userId, user.id)))
      .returning();

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: cp.id,
      userId: user.id,
      revision: nextRev,
      doc: validated,
      source: `intelligence:${parsed.data.kind}`,
    });

    realtimeBus.publish(`user:${user.id}`, 'profile.changed', {
      revision: nextRev,
      source: 'intelligence-fix',
    });

    return c.json({ careerProfile: updated, changed: true });
  });

  const JOURNAL_PROMPTS = [
    'What did you ship, simplify, or unblock this month that had measurable impact?',
    'Which technical bottleneck or tricky bug did you solve, and what metric moved?',
    'What architecture trade-off or cross-team decision did you own recently?',
    'What side project or prototype taught you something worth highlighting?',
  ];

  router.get('/career-profile/journal', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const row = rows[0];
    if (!row) return c.json({ error: 'not_found' }, 404);

    const monthIdx = new Date().getUTCMonth() % JOURNAL_PROMPTS.length;
    return c.json({
      entries: row.doc.journal,
      currentPrompt: JOURNAL_PROMPTS[monthIdx]!,
      prompts: JOURNAL_PROMPTS,
    });
  });

  router.post('/career-profile/journal', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.json().catch(() => null);
    const parsed = z
      .object({
        prompt: z.string().min(1).max(300).optional(),
        entry: z.string().min(3).max(2000),
        date: z.string().max(40).optional(),
      })
      .safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const rows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const row = rows[0];
    if (!row) return c.json({ error: 'not_found' }, 404);

    const monthIdx = new Date().getUTCMonth() % JOURNAL_PROMPTS.length;
    const newEntry = {
      id: `jrn-${Date.now()}`,
      date: parsed.data.date?.trim() || new Date().toISOString().slice(0, 7),
      prompt: parsed.data.prompt?.trim() || JOURNAL_PROMPTS[monthIdx]!,
      entry: parsed.data.entry.trim(),
      promotedToProfile: false,
    };

    const nextDoc = CareerProfileDocSchema.parse({
      ...row.doc,
      journal: [newEntry, ...row.doc.journal],
    });

    const [updated] = await dbCtx.db
      .update(careerProfiles)
      .set({ doc: nextDoc, updatedAt: new Date() })
      .where(and(eq(careerProfiles.id, row.id), eq(careerProfiles.userId, user.id)))
      .returning();

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: row.id,
      userId: user.id,
      doc: nextDoc,
      source: 'journal',
    });

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'career_profile.journal.add',
      target: newEntry.id,
      meta: { date: newEntry.date },
    });

    return c.json({ entry: newEntry, entries: nextDoc.journal, careerProfile: updated }, 201);
  });

  router.post('/career-profile/journal/:id/promote', async (c) => {
    const user = requireAuth(c);
    const entryId = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = z
      .object({
        targetType: z.enum(['experience', 'project']),
        targetId: z.string().optional(),
      })
      .safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const rows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const row = rows[0];
    if (!row) return c.json({ error: 'not_found' }, 404);

    const entry = row.doc.journal.find((j) => j.id === entryId);
    if (!entry) {
      return c.json({ error: 'not_found' }, 404);
    }

    const nextDoc = structuredClone(row.doc);
    const journalProv = makeProvenance('journal', { ref: `Journal ${entry.date}` });
    let summary = '';

    if (parsed.data.targetType === 'experience') {
      const targetExp =
        nextDoc.experience.find((e) => e.id === parsed.data.targetId) ?? nextDoc.experience[0];
      if (!targetExp) {
        return c.json({ error: 'no_experience_entry' }, 400);
      }
      targetExp.highlights.unshift({
        id: `hl-jrn-${Date.now()}`,
        text: entry.entry.slice(0, 480),
        provenance: journalProv,
      });
      summary = `Promoted journal entry into ${targetExp.role} at ${targetExp.company}.`;
    } else {
      const targetProj = parsed.data.targetId
        ? nextDoc.projects.find((p) => p.id === parsed.data.targetId)
        : undefined;
      if (targetProj) {
        targetProj.highlights.unshift({
          id: `ph-jrn-${Date.now()}`,
          text: entry.entry.slice(0, 480),
          provenance: journalProv,
        });
        summary = `Promoted journal entry into project "${targetProj.name}".`;
      } else {
        const titleGuess = entry.entry.split(/[.:]/)[0]?.slice(0, 60).trim() || `Milestone ${entry.date}`;
        nextDoc.projects.unshift({
          id: `proj-jrn-${Date.now()}`,
          name: titleGuess,
          tagline: `Monthly journal highlight (${entry.date})`,
          description: entry.entry,
          techStack: [],
          highlights: [
            {
              id: `ph-jrn-${Date.now()}`,
              text: entry.entry.slice(0, 480),
              provenance: journalProv,
            },
          ],
          media: [],
          featured: false,
          provenance: journalProv,
        });
        summary = `Created new project "${titleGuess}" from journal entry.`;
      }
    }

    nextDoc.journal = nextDoc.journal.map((j) =>
      j.id === entryId ? { ...j, promotedToProfile: true } : j,
    );

    const validated = CareerProfileDocSchema.parse(nextDoc);
    const [updated] = await dbCtx.db
      .update(careerProfiles)
      .set({ doc: validated, updatedAt: new Date() })
      .where(and(eq(careerProfiles.id, row.id), eq(careerProfiles.userId, user.id)))
      .returning();

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: row.id,
      userId: user.id,
      doc: validated,
      source: 'journal-promote',
    });

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'career_profile.journal.promote',
      target: entryId,
      meta: { targetType: parsed.data.targetType, summary },
    });

    return c.json({
      careerProfile: updated,
      entries: validated.journal,
      summary,
    });
  });

  router.get('/career-profile/export/json', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return c.json({ error: 'not_found' }, 404);
    }

    const jsonResume = toJsonResume(row.doc);
    c.header('Content-Disposition', 'attachment; filename="career-profile.json"');
    return c.json(jsonResume);
  });

  router.get('/career-profile/export/pdf', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return c.json({ error: 'not_found' }, 404);
    }

    const pdfBytes = await exportResumePdfBuffer(row.doc);
    c.header('Content-Type', 'application/pdf');
    c.header('Content-Disposition', 'attachment; filename="resume-ats.pdf"');
    return c.body(pdfBytes as Uint8Array<ArrayBuffer>);
  });

  router.get('/career-profile/export/docx', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return c.json({ error: 'not_found' }, 404);
    }

    const docxBytes = await exportResumeDocxBuffer(row.doc);
    c.header(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    c.header('Content-Disposition', 'attachment; filename="resume-ats.docx"');
    return c.body(docxBytes as Uint8Array<ArrayBuffer>);
  });

  router.get('/portfolios/:id/export/zip', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .limit(1);
    const port = portRows[0];
    if (!port) return c.json({ error: 'not_found' }, 404);

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.id, port.careerProfileId))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) return c.json({ error: 'career_profile_missing' }, 400);

    let portfolioDoc = port.draftDoc;
    if (port.currentSnapshotId) {
      const snapRows = await dbCtx.db
        .select()
        .from(portfolioSnapshots)
        .where(eq(portfolioSnapshots.id, port.currentSnapshotId))
        .limit(1);
      if (snapRows[0]) portfolioDoc = snapRows[0].doc;
    }

    const bundleDir = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../../packages/scenes/dist-bundle',
    );
    const fontsDir = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../../packages/renderer/assets/fonts',
    );
    const [sceneBundleBytes, cinematicBundleBytes, gameBundleBytes] = await Promise.all([
      fs.readFile(path.join(bundleDir, 'sf-scene.js')).catch(() => null),
      fs.readFile(path.join(bundleDir, 'sf-cinematic.js')).catch(() => null),
      fs.readFile(path.join(bundleDir, 'sf-game.js')).catch(() => null),
    ]);
    const fontFiles: Record<string, Buffer> = {};
    for (const fontName of CINEMATIC_FONT_FILES) {
      const buf = await fs.readFile(path.join(fontsDir, fontName)).catch(() => null);
      if (buf) fontFiles[fontName] = buf;
    }
    const worldFiles: Record<string, Buffer> = {};
    const worldsDir = path.join(bundleDir, 'worlds');
    const worldEntries = await fs.readdir(worldsDir).catch(() => []);
    for (const fname of worldEntries) {
      if (fname.endsWith('.js')) {
        const buf = await fs.readFile(path.join(worldsDir, fname)).catch(() => null);
        if (buf) worldFiles[fname] = buf;
      }
    }

    const zipBytes = await exportStaticSiteZipBuffer({
      profile: cp.doc,
      portfolio: portfolioDoc,
      canonicalUrl: `https://${port.subdomain}.example.invalid`,
      sceneBundleBytes,
      cinematicBundleBytes,
      gameBundleBytes,
      worldFiles,
      fontFiles,
    });

    c.header('Content-Type', 'application/zip');
    c.header(
      'Content-Disposition',
      `attachment; filename="${port.subdomain}-static-site.zip"`,
    );
    return c.body(zipBytes as Uint8Array<ArrayBuffer>);
  });

  router.get('/portfolios', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.userId, user.id))
      .orderBy(desc(portfolios.updatedAt));
    return c.json({ portfolios: rows });
  });

  router.get('/portfolios/:id', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const rows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .limit(1);
    if (!rows[0]) {
      return c.json({ error: 'not_found' }, 404);
    }
    return c.json({ portfolio: rows[0] });
  });

  router.post('/portfolios', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.json().catch(() => null);
    const parsed = CreatePortfolioSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const switches = await getFeatureSwitches(dbCtx);
    if (!switches.enabledTemplates[parsed.data.templateKey]) {
      return c.json(
        {
          error: 'template_disabled',
          message: `Template "${parsed.data.templateKey}" is currently disabled by an administrator.`,
        },
        403,
      );
    }

    if (user.plan !== 'pro') {
      if (parsed.data.templateKey === 'gallery') {
        return c.json(
          {
            error: 'pro_plan_required',
            message: 'Gallery 3D template requires Pro plan (testable via local billing stub).',
          },
          403,
        );
      }
      const existingOwned = await dbCtx.db
        .select({ id: portfolios.id })
        .from(portfolios)
        .where(eq(portfolios.userId, user.id));
      if (existingOwned.length >= 2) {
        return c.json(
          {
            error: 'pro_plan_required',
            message: 'Free plan supports up to 2 portfolios. Upgrade via local billing stub.',
          },
          403,
        );
      }
    }

    const existingSub = await dbCtx.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.subdomain, parsed.data.subdomain))
      .limit(1);
    if (existingSub.length > 0) {
      return c.json({ error: 'subdomain_taken' }, 409);
    }

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) {
      return c.json({ error: 'career_profile_missing' }, 400);
    }

    const [created] = await dbCtx.db
      .insert(portfolios)
      .values({
        userId: user.id,
        careerProfileId: cp.id,
        title: parsed.data.title,
        subdomain: parsed.data.subdomain,
        draftDoc: createDefaultPortfolioDoc(parsed.data.title, parsed.data.templateKey),
        settings: { qualityOverride: 'auto', enable3D: true },
        status: 'draft',
      })
      .returning();

    return c.json({ portfolio: created }, 201);
  });

  router.put('/portfolios/:id', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsedDoc = PortfolioDocSchema.safeParse(body?.draftDoc ?? body);
    if (!parsedDoc.success) {
      return c.json({ error: 'validation_error', issues: parsedDoc.error.issues }, 400);
    }

    const existingRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'not_found' }, 404);
    }

    const parsedSettings = body?.settings
      ? PortfolioSettingsSchema.safeParse(body.settings)
      : null;

    const nextStatus = existing.currentSnapshotId ? 'has_changes' : 'draft';

    const [updated] = await dbCtx.db
      .update(portfolios)
      .set({
        title: parsedDoc.data.title,
        draftDoc: parsedDoc.data,
        settings: parsedSettings?.success ? parsedSettings.data : existing.settings,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .returning();

    return c.json({ portfolio: updated });
  });

  router.post('/portfolios/:id/publish', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');

    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .limit(1);
    const port = portRows[0];
    if (!port) {
      return c.json({ error: 'not_found' }, 404);
    }

    const switches = await getFeatureSwitches(dbCtx);
    if (!switches.enabledTemplates[port.draftDoc.templateKey]) {
      return c.json(
        {
          error: 'template_disabled',
          message: `Template "${port.draftDoc.templateKey}" is currently disabled by an administrator.`,
        },
        403,
      );
    }

    // Claims gate (enforced here and expanded in B4): reject unsupported unconfirmed claims
    const unconfirmed = port.draftDoc.claims.filter((cl) => cl.status === 'unsupported');
    if (unconfirmed.length > 0) {
      return c.json(
        {
          error: 'unsupported_claims',
          message: 'Confirm or remove unsupported AI claims before publishing.',
          claims: unconfirmed,
        },
        400,
      );
    }

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(and(eq(careerProfiles.id, port.careerProfileId), eq(careerProfiles.userId, user.id)))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) {
      return c.json({ error: 'career_profile_missing' }, 400);
    }

    const existingSnaps = await dbCtx.db
      .select({ version: portfolioSnapshots.version })
      .from(portfolioSnapshots)
      .where(eq(portfolioSnapshots.portfolioId, port.id))
      .orderBy(desc(portfolioSnapshots.version))
      .limit(1);
    const nextVersion = (existingSnaps[0]?.version ?? 0) + 1;

    const [snapshot] = await dbCtx.db
      .insert(portfolioSnapshots)
      .values({
        portfolioId: port.id,
        userId: user.id,
        version: nextVersion,
        doc: port.draftDoc,
        renderManifest: {
          subdomain: port.subdomain,
          templateKey: port.draftDoc.templateKey,
          profileSnapshot: cp.doc,
        },
      })
      .returning();

    if (snapshot && storage) {
      const canonical = `http://${port.subdomain}.localhost:5173`;
      const html = renderPortfolioHtml({
        profile: cp.doc,
        portfolio: port.draftDoc,
        canonicalUrl: canonical,
        mode: port.draftDoc.defaultMode,
        sceneScriptUrl: '/sf-scene/sf-scene.js',
      });
      const ogSvg = renderOgSvg(cp.doc, port.draftDoc);
      await storage.put(`published/${snapshot.id}/index.html`, html, { contentType: 'text/html' });
      await storage.put(`published/${snapshot.id}/og.svg`, ogSvg, { contentType: 'image/svg+xml' });
    }

    const [updated] = await dbCtx.db
      .update(portfolios)
      .set({
        status: 'published',
        unpublishReason: null,
        unpublishedByAdminAt: null,
        currentSnapshotId: snapshot!.id,
        updatedAt: new Date(),
      })
      .where(and(eq(portfolios.id, port.id), eq(portfolios.userId, user.id)))
      .returning();

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'portfolio.publish',
      target: port.id,
      meta: { snapshotId: snapshot!.id, version: nextVersion },
    });

    realtimeBus.publish(`user:${user.id}`, 'publish.completed', {
      portfolioId: port.id,
      subdomain: port.subdomain,
      version: nextVersion,
      snapshotId: snapshot!.id,
    });
    realtimeBus.publish(`public-portfolio:${port.subdomain}`, 'publish.completed', {
      subdomain: port.subdomain,
      version: nextVersion,
      snapshotId: snapshot!.id,
      publishedAt: new Date().toISOString(),
    });

    return c.json({ portfolio: updated, snapshot });
  });

  router.get('/portfolios/:id/snapshots', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const rows = await dbCtx.db
      .select()
      .from(portfolioSnapshots)
      .where(and(eq(portfolioSnapshots.portfolioId, id), eq(portfolioSnapshots.userId, user.id)))
      .orderBy(desc(portfolioSnapshots.version));
    return c.json({ snapshots: rows });
  });

  router.post('/portfolios/:id/rollback/:snapshotId', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const snapshotId = c.req.param('snapshotId');

    const snapRows = await dbCtx.db
      .select()
      .from(portfolioSnapshots)
      .where(
        and(
          eq(portfolioSnapshots.id, snapshotId),
          eq(portfolioSnapshots.portfolioId, id),
          eq(portfolioSnapshots.userId, user.id),
        ),
      )
      .limit(1);
    const snap = snapRows[0];
    if (!snap) {
      return c.json({ error: 'not_found' }, 404);
    }

    const [updated] = await dbCtx.db
      .update(portfolios)
      .set({
        title: snap.doc.title,
        draftDoc: snap.doc,
        currentSnapshotId: snap.id,
        status: 'published',
        unpublishReason: null,
        unpublishedByAdminAt: null,
        updatedAt: new Date(),
      })
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .returning();

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'portfolio.rollback',
      target: id,
      meta: { snapshotId: snap.id, version: snap.version },
    });

    return c.json({ portfolio: updated, snapshot: snap });
  });

  router.post('/portfolios/:id/claims/sync', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .limit(1);
    const port = portRows[0];
    if (!port) return c.json({ error: 'not_found' }, 404);

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.id, port.careerProfileId))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) return c.json({ error: 'career_profile_missing' }, 400);

    const nextClaims = extractClaimsFromProfile(cp.doc, port.draftDoc.claims);
    const nextDoc = { ...port.draftDoc, claims: nextClaims };

    const [updated] = await dbCtx.db
      .update(portfolios)
      .set({ draftDoc: nextDoc, updatedAt: new Date() })
      .where(and(eq(portfolios.id, port.id), eq(portfolios.userId, user.id)))
      .returning();

    return c.json({ portfolio: updated, claims: nextClaims });
  });

  router.get('/portfolios/:id/health', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .limit(1);
    const port = portRows[0];
    if (!port) return c.json({ error: 'not_found' }, 404);

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.id, port.careerProfileId))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) return c.json({ error: 'career_profile_missing' }, 400);

    const renderedHtml = renderPortfolioHtml({
      profile: cp.doc,
      portfolio: port.draftDoc,
      mode: 'recruiter',
      canonicalUrl: `http://${port.subdomain}.localhost`,
    });
    const estimatedHtmlBytes = gzipSync(Buffer.from(renderedHtml, 'utf8')).length;
    const health = evaluatePortfolioHealth(cp.doc, port.draftDoc, {
      estimatedHtmlBytes,
      fallbackEmail: user.email,
    });
    return c.json({ health });
  });

  router.post('/portfolios/:id/health/fix', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = z
      .object({
        fixId: z.enum([
          'contact-method',
          'valid-links',
          'media-alt-text',
          'page-weight',
          'strong-verbs',
          'quantified-metrics',
          'seo-metadata',
        ]),
      })
      .safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error' }, 400);
    }

    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .limit(1);
    const port = portRows[0];
    if (!port) return c.json({ error: 'not_found' }, 404);

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.id, port.careerProfileId))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) return c.json({ error: 'career_profile_missing' }, 400);

    const fixResult = applyHealthFix(
      cp.doc,
      port.draftDoc,
      parsed.data.fixId as HealthCheckResult['id'],
      { fallbackEmail: user.email },
    );

    let nextCp = cp;
    let nextPort = port;

    if (fixResult.profileChanged) {
      const validatedCp = CareerProfileDocSchema.parse(fixResult.profile);
      const [updatedCp] = await dbCtx.db
        .update(careerProfiles)
        .set({ doc: validatedCp, updatedAt: new Date() })
        .where(and(eq(careerProfiles.id, cp.id), eq(careerProfiles.userId, user.id)))
        .returning();
      if (updatedCp) {
        nextCp = updatedCp;
        await dbCtx.db.insert(careerProfileRevisions).values({
          careerProfileId: cp.id,
          userId: user.id,
          doc: validatedCp,
          source: `health-fix:${parsed.data.fixId}`,
        });
      }
    }

    if (fixResult.portfolioChanged) {
      const validatedPort = PortfolioDocSchema.parse(fixResult.portfolio);
      const [updatedPort] = await dbCtx.db
        .update(portfolios)
        .set({
          draftDoc: validatedPort,
          updatedAt: new Date(),
        })
        .where(and(eq(portfolios.id, port.id), eq(portfolios.userId, user.id)))
        .returning();
      if (updatedPort) nextPort = updatedPort;
    }

    const renderedHtml = renderPortfolioHtml({
      profile: nextCp.doc,
      portfolio: nextPort.draftDoc,
      mode: 'recruiter',
      canonicalUrl: `http://${nextPort.subdomain}.localhost`,
    });
    const estimatedHtmlBytes = gzipSync(Buffer.from(renderedHtml, 'utf8')).length;
    const health = evaluatePortfolioHealth(nextCp.doc, nextPort.draftDoc, {
      estimatedHtmlBytes,
      fallbackEmail: user.email,
    });

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'portfolio.health.fix',
      target: port.id,
      meta: { fixId: parsed.data.fixId, summary: fixResult.summary },
    });

    return c.json({
      health,
      portfolio: nextPort,
      careerProfile: nextCp,
      summary: fixResult.summary,
    });
  });

  router.delete('/portfolios/:id', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const deleted = await dbCtx.db
      .delete(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .returning();
    if (deleted.length === 0) {
      return c.json({ error: 'not_found' }, 404);
    }
    return c.json({ ok: true });
  });

  router.get('/source-documents', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(sourceDocuments)
      .where(eq(sourceDocuments.userId, user.id));
    return c.json({ sourceDocuments: rows });
  });

  return router;
}
