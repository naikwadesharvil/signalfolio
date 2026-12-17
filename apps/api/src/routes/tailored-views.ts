import crypto from 'node:crypto';
import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import { tailorProfileForJob } from '@signalfolio/ai';
import { exportResumePdfBuffer } from '@signalfolio/exporters';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import {
  aiRuns,
  careerProfiles,
  portfolios,
  shareLinks,
  tailoredViews,
} from '../db/schema.js';
import { generateOpaqueToken, hashToken } from '../auth/crypto.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';
import { getFeatureSwitches } from '../lib/system-settings.js';

const CreateTailoredViewSchema = z.object({
  jobTitle: z.string().min(1).max(120),
  company: z.string().min(1).max(120),
  jobDescription: z.string().min(20).max(15000),
});

export function createTailoredViewRoutes(dbCtx: DatabaseContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get('/portfolios/:id/tailored-views', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const rows = await dbCtx.db
      .select()
      .from(tailoredViews)
      .where(and(eq(tailoredViews.portfolioId, id), eq(tailoredViews.userId, user.id)))
      .orderBy(desc(tailoredViews.createdAt));

    return c.json({ tailoredViews: rows });
  });

  router.post('/portfolios/:id/tailored-views', async (c) => {
    const user = requireAuth(c);
    const switches = await getFeatureSwitches(dbCtx);
    if (!switches.aiEnabled) {
      return c.json({ error: 'ai_disabled', message: 'AI features are temporarily disabled by an administrator.' }, 403);
    }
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

    const body = await c.req.json().catch(() => null);
    const parsed = CreateTailoredViewSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const result = await tailorProfileForJob(
      cp.doc,
      parsed.data.jobTitle,
      parsed.data.company,
      parsed.data.jobDescription,
    );

    const jdHash = crypto
      .createHash('sha256')
      .update(parsed.data.jobDescription)
      .digest('hex');

    await dbCtx.db.insert(aiRuns).values({
      userId: user.id,
      kind: 'job_tailor',
      provider: result.usage.provider,
      model: result.usage.model,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      costMicros: result.usage.costMicros,
      accepted: true,
    });

    const [createdView] = await dbCtx.db
      .insert(tailoredViews)
      .values({
        portfolioId: port.id,
        userId: user.id,
        jobTitle: parsed.data.jobTitle,
        company: parsed.data.company,
        jdHash,
        selection: {
          projectIds: result.projectIds,
          experienceIds: result.experienceIds,
          skillIds: result.skillIds,
          activityIds: result.activityIds,
          matchedKeywords: result.matchedKeywords,
          projectDiff: result.projectDiff,
          experienceDiff: result.experienceDiff,
          activityDiff: result.activityDiff,
        },
      })
      .returning();

    // Automatically create a tailored Recruiter-mode share link
    const rawToken = `sf_${generateOpaqueToken(18)}`;
    await dbCtx.db.insert(shareLinks).values({
      portfolioId: port.id,
      userId: user.id,
      tokenHash: hashToken(rawToken),
      tokenPreview: `${rawToken.slice(0, 8)}…${rawToken.slice(-4)}`,
      mode: 'recruiter',
      label: `${parsed.data.jobTitle} @ ${parsed.data.company}`,
      tailoredViewId: createdView!.id,
    });

    return c.json(
      {
        tailoredView: createdView,
        selection: result,
        sharePath: `/s/${rawToken}`,
        pdfPath: `/api/tailored-views/${createdView!.id}/pdf`,
      },
      201,
    );
  });

  router.get('/tailored-views/:id/pdf', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');

    const tvRows = await dbCtx.db
      .select()
      .from(tailoredViews)
      .where(and(eq(tailoredViews.id, id), eq(tailoredViews.userId, user.id)))
      .limit(1);
    const tv = tvRows[0];
    if (!tv) return c.json({ error: 'not_found' }, 404);

    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, tv.portfolioId), eq(portfolios.userId, user.id)))
      .limit(1);
    const port = portRows[0];
    if (!port) return c.json({ error: 'not_found' }, 404);

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.id, port.careerProfileId))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) return c.json({ error: 'not_found' }, 404);

    const sel = tv.selection as { projectIds?: string[]; activityIds?: string[] };
    const pdfBytes = await exportResumePdfBuffer(cp.doc, {
      titleSuffix: `${tv.jobTitle} (${tv.company})`,
      highlightedProjectIds: sel.projectIds,
      highlightedActivityIds: sel.activityIds,
    });

    c.header('Content-Type', 'application/pdf');
    c.header(
      'Content-Disposition',
      `attachment; filename="resume-${tv.company.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf"`,
    );
    return c.body(pdfBytes as Uint8Array<ArrayBuffer>);
  });

  return router;
}
