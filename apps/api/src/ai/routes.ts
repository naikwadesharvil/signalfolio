import { Hono } from 'hono';
import { and, desc, eq, gte } from 'drizzle-orm';
import {
  critiquePortfolio,
  draftActivityFromThreeQuestions,
  draftFromGapAnswers,
  draftRepoCaseStudy,
  getActiveProviderStatus,
  getGapQuestions,
  improveBullet,
  parseQuickCaptureActivity,
} from '@signalfolio/ai';
import { ActivityTypeSchema } from '@signalfolio/schema';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import { aiRuns, careerProfiles, portfolios } from '../db/schema.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';
import { getFeatureSwitches, getQuotaOverrides } from '../lib/system-settings.js';

const ImproveSchema = z.object({
  text: z.string().min(1).max(600),
  sourceContext: z.string().max(2000).default(''),
});

const AskQuestionsSchema = z.object({
  projectName: z.string().min(1).max(120),
  answers: z
    .object({
      goal: z.string().min(1).max(500),
      role: z.string().min(1).max(500),
      outcome: z.string().min(1).max(500),
    })
    .optional(),
});

const CaseStudySchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(1000).default(''),
  techStack: z.array(z.string()).default([]),
  highlights: z.array(z.string()).default([]),
  repoUrl: z.string().optional(),
});

const AcceptSchema = z.object({
  runId: z.string().uuid(),
});

export function createAiRoutes(dbCtx: DatabaseContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  async function getQuotaSummary(userId: string, plan: string) {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [runs, overrides] = await Promise.all([
      dbCtx.db
        .select({
          costMicros: aiRuns.costMicros,
          inputTokens: aiRuns.inputTokens,
          outputTokens: aiRuns.outputTokens,
        })
        .from(aiRuns)
        .where(and(eq(aiRuns.userId, userId), gte(aiRuns.createdAt, since))),
      getQuotaOverrides(dbCtx),
    ]);

    const limit = plan === 'pro' ? overrides.proMonthlyCalls : overrides.freeMonthlyCalls;
    const used = runs.length;
    const totalCostMicros = runs.reduce((acc, r) => acc + r.costMicros, 0);
    return { limit, used, remaining: Math.max(0, limit - used), totalCostMicros };
  }

  async function ensureAiEnabled(): Promise<boolean> {
    const switches = await getFeatureSwitches(dbCtx);
    return switches.aiEnabled;
  }

  async function enforceQuotaAndLog(
    userId: string,
    plan: string,
    kind: string,
    usage: { provider: string; model: string; inputTokens: number; outputTokens: number; costMicros: number },
  ): Promise<string> {
    const [row] = await dbCtx.db
      .insert(aiRuns)
      .values({
        userId,
        kind,
        provider: usage.provider,
        model: usage.model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        costMicros: usage.costMicros,
        accepted: false,
      })
      .returning({ id: aiRuns.id });
    void plan;
    return row!.id;
  }

  router.get('/status', async (c) => {
    const user = requireAuth(c);
    const { status } = await getActiveProviderStatus({ refresh: true });
    const quota = await getQuotaSummary(user.id, user.plan);
    const recentRuns = await dbCtx.db
      .select({
        id: aiRuns.id,
        kind: aiRuns.kind,
        provider: aiRuns.provider,
        model: aiRuns.model,
        inputTokens: aiRuns.inputTokens,
        outputTokens: aiRuns.outputTokens,
        costMicros: aiRuns.costMicros,
        accepted: aiRuns.accepted,
        createdAt: aiRuns.createdAt,
      })
      .from(aiRuns)
      .where(eq(aiRuns.userId, user.id))
      .orderBy(desc(aiRuns.createdAt))
      .limit(10);

    const adapters = [
      {
        id: 'mock',
        label: 'Offline Fallback AI',
        state: status.active === 'mock' ? 'active' : 'standby',
        detail: 'Deterministic offline fallback when Local AI is unavailable.',
      },
      {
        id: 'ollama',
        label: `Local AI: ${status.ollamaModel.replace(/:latest$/, '')}`,
        state: status.ollamaReachable ? (status.active === 'ollama' ? 'active' : 'ready') : 'offline',
        detail: status.ollamaReachable
          ? `Connected to ${status.ollamaUrl} (${status.ollamaModel}).`
          : `Ollama unreachable or ${status.ollamaModel} not pulled at ${status.ollamaUrl}.`,
      },
      {
        id: 'hosted',
        label: 'Hosted LLM Adapter',
        state: status.hostedEnabled ? 'active' : 'disabled',
        detail: status.hostedEnabled
          ? 'Configured via HOSTED_AI_API_KEY.'
          : 'Disabled without HOSTED_AI_API_KEY (no paid calls made).',
      },
    ];

    return c.json({ status, adapters, quota, recentRuns });
  });

  router.post('/improve', async (c) => {
    const user = requireAuth(c);
    if (!(await ensureAiEnabled())) {
      return c.json({ error: 'ai_disabled', message: 'AI features are temporarily disabled by an administrator.' }, 403);
    }
    const quota = await getQuotaSummary(user.id, user.plan);
    if (quota.remaining <= 0) {
      return c.json(
        { error: 'quota_exceeded', message: 'Monthly AI quota reached.', quota },
        429,
      );
    }

    const body = await c.req.json().catch(() => null);
    const parsed = ImproveSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const result = await improveBullet(parsed.data.text, parsed.data.sourceContext);
    const runId = await enforceQuotaAndLog(user.id, user.plan, 'improve_bullet', result.usage);

    return c.json({ runId, result });
  });

  router.post('/ask-questions', async (c) => {
    const user = requireAuth(c);
    if (!(await ensureAiEnabled())) {
      return c.json({ error: 'ai_disabled', message: 'AI features are temporarily disabled by an administrator.' }, 403);
    }
    const body = await c.req.json().catch(() => null);
    const parsed = AskQuestionsSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    if (!parsed.data.answers) {
      return c.json({ questions: getGapQuestions(parsed.data.projectName) });
    }

    const quota = await getQuotaSummary(user.id, user.plan);
    if (quota.remaining <= 0) {
      return c.json(
        { error: 'quota_exceeded', message: 'Monthly AI quota reached.', quota },
        429,
      );
    }

    const draft = await draftFromGapAnswers(parsed.data.projectName, parsed.data.answers);
    const runId = await enforceQuotaAndLog(user.id, user.plan, 'gap_filler', draft.usage);
    return c.json({ runId, draft });
  });

  router.post('/case-study', async (c) => {
    const user = requireAuth(c);
    if (!(await ensureAiEnabled())) {
      return c.json({ error: 'ai_disabled', message: 'AI features are temporarily disabled by an administrator.' }, 403);
    }
    const quota = await getQuotaSummary(user.id, user.plan);
    if (quota.remaining <= 0) {
      return c.json(
        { error: 'quota_exceeded', message: 'Monthly AI quota reached.', quota },
        429,
      );
    }

    const body = await c.req.json().catch(() => null);
    const parsed = CaseStudySchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const caseStudy = await draftRepoCaseStudy(parsed.data);
    const runId = await enforceQuotaAndLog(user.id, user.plan, 'repo_case_study', caseStudy.usage);
    return c.json({ runId, caseStudy });
  });

  router.post('/critic', async (c) => {
    const user = requireAuth(c);
    if (!(await ensureAiEnabled())) {
      return c.json({ error: 'ai_disabled', message: 'AI features are temporarily disabled by an administrator.' }, 403);
    }
    const quota = await getQuotaSummary(user.id, user.plan);
    if (quota.remaining <= 0) {
      return c.json(
        { error: 'quota_exceeded', message: 'Monthly AI quota reached.', quota },
        429,
      );
    }

    const body = await c.req.json().catch(() => null);
    const parsed = z.object({ portfolioId: z.string().uuid() }).safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, parsed.data.portfolioId), eq(portfolios.userId, user.id)))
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

    const critique = await critiquePortfolio(cp.doc, port.draftDoc);
    const runId = await enforceQuotaAndLog(user.id, user.plan, 'portfolio_critic', critique.usage);
    return c.json({ runId, critique });
  });

  router.post('/accept', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.json().catch(() => null);
    const parsed = AcceptSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error' }, 400);
    }
    await dbCtx.db
      .update(aiRuns)
      .set({ accepted: true })
      .where(and(eq(aiRuns.id, parsed.data.runId), eq(aiRuns.userId, user.id)));
    return c.json({ ok: true });
  });

  router.post('/activity-draft', async (c) => {
    const user = requireAuth(c);
    if (!(await ensureAiEnabled())) {
      return c.json({ error: 'ai_disabled', message: 'AI features are disabled by an administrator.' }, 403);
    }
    const quota = await getQuotaSummary(user.id, user.plan);
    if (quota.remaining <= 0) {
      return c.json({ error: 'quota_exceeded', message: 'Monthly AI quota reached.', quota }, 429);
    }
    const body = await c.req.json().catch(() => null);
    const parsed = z
      .object({
        type: ActivityTypeSchema,
        title: z.string().max(160).optional(),
        organization: z.string().max(140).optional(),
        answers: z.object({
          goal: z.string().min(1).max(600),
          role: z.string().min(1).max(400),
          outcome: z.string().max(500).default(''),
        }),
        knownSkills: z.array(z.string().max(60)).max(40).optional(),
      })
      .safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }
    const draft = await draftActivityFromThreeQuestions(parsed.data);
    const runId = await enforceQuotaAndLog(user.id, user.plan, 'activity_draft', draft.usage);
    return c.json({ runId, draft });
  });

  router.post('/quick-capture', async (c) => {
    const user = requireAuth(c);
    if (!(await ensureAiEnabled())) {
      return c.json({ error: 'ai_disabled', message: 'AI features are disabled by an administrator.' }, 403);
    }
    const quota = await getQuotaSummary(user.id, user.plan);
    if (quota.remaining <= 0) {
      return c.json({ error: 'quota_exceeded', message: 'Monthly AI quota reached.', quota }, 429);
    }
    const body = await c.req.json().catch(() => null);
    const parsed = z
      .object({
        rawText: z.string().min(3).max(4000),
        urlHint: z.string().max(1000).optional(),
      })
      .safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }
    const capture = await parseQuickCaptureActivity(parsed.data);
    const runId = await enforceQuotaAndLog(user.id, user.plan, 'quick_capture', capture.usage);
    return c.json({ runId, capture });
  });

  return router;
}
