import { Hono } from 'hono';
import { desc, eq, isNull } from 'drizzle-orm';
import { getActiveProviderStatus } from '@signalfolio/ai';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import {
  aiRuns,
  auditLog,
  careerProfiles,
  portfolioReports,
  portfolios,
  profiles,
  sessions,
  subscriptions,
  users,
} from '../db/schema.js';
import { requireAdmin, type AppEnv } from '../auth/middleware.js';
import { SimpleRateLimiter } from '../auth/rate-limit.js';
import {
  FeatureSwitchesSchema,
  QuotaOverridesSchema,
  getFeatureSwitches,
  getQuotaOverrides,
  updateFeatureSwitches,
  updateQuotaOverrides,
} from '../lib/system-settings.js';

const SuspendSchema = z.object({
  reason: z.string().trim().min(3).max(400),
});

const ChangePlanSchema = z.object({
  plan: z.enum(['free', 'pro']),
});

const UnpublishSchema = z.object({
  reason: z.string().trim().min(3).max(400),
});

const ResolveReportSchema = z.object({
  action: z.enum(['dismissed', 'actioned']),
  note: z.string().trim().max(400).optional().default(''),
  unpublish: z.boolean().optional().default(false),
});

const UpdateSystemSchema = z.object({
  featureSwitches: FeatureSwitchesSchema.optional(),
  quotaOverrides: QuotaOverridesSchema.optional(),
});

export function createAdminRoutes(dbCtx: DatabaseContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  const limiter = new SimpleRateLimiter(120, 60 * 1000);

  // Enforce server-side rate limiting and admin RBAC on every /api/admin/* route
  router.use('*', async (c, next) => {
    const ip = c.req.header('x-forwarded-for') ?? 'local';
    if (!limiter.check(`admin:${ip}`)) {
      return c.json({ error: 'rate_limited', message: 'Admin rate limit exceeded.' }, 429);
    }
    requireAdmin(c);
    await next();
  });

  router.get('/overview', async (c) => {
    requireAdmin(c);
    const [allUsers, allProfiles, allPortfolios, allAiRuns, allReports, allLogs] = await Promise.all([
      dbCtx.db
        .select({
          id: users.id,
          createdAt: users.createdAt,
          deletedAt: users.deletedAt,
        })
        .from(users)
        .where(isNull(users.deletedAt)),
      dbCtx.db
        .select({
          userId: profiles.userId,
          role: profiles.role,
          status: profiles.status,
          plan: profiles.plan,
        })
        .from(profiles),
      dbCtx.db
        .select({
          id: portfolios.id,
          status: portfolios.status,
        })
        .from(portfolios),
      dbCtx.db
        .select({
          id: aiRuns.id,
          costMicros: aiRuns.costMicros,
          createdAt: aiRuns.createdAt,
          provider: aiRuns.provider,
        })
        .from(aiRuns),
      dbCtx.db
        .select({
          id: portfolioReports.id,
          status: portfolioReports.status,
        })
        .from(portfolioReports),
      dbCtx.db
        .select({
          action: auditLog.action,
          at: auditLog.at,
        })
        .from(auditLog)
        .orderBy(desc(auditLog.at))
        .limit(200),
    ]);

    const profileMap = new Map(allProfiles.map((p) => [p.userId, p]));
    const activeUsers = allUsers.filter((u) => profileMap.get(u.id)?.status !== 'suspended').length;
    const suspendedUsers = allUsers.filter((u) => profileMap.get(u.id)?.status === 'suspended').length;
    const publishedPortfolios = allPortfolios.filter(
      (p) => p.status === 'published' || p.status === 'has_changes',
    ).length;
    const openReports = allReports.filter((r) => r.status === 'open').length;
    const estimatedCostMicros = allAiRuns.reduce((sum, run) => sum + run.costMicros, 0);

    // Build 7-day timeseries for signups + AI runs
    const days: Array<{ date: string; signups: number; aiRuns: number }> = [];
    const dayIndex = new Map<string, { date: string; signups: number; aiRuns: number }>();
    const today = new Date();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const entry = { date: iso, signups: 0, aiRuns: 0 };
      days.push(entry);
      dayIndex.set(iso, entry);
    }

    for (const u of allUsers) {
      const bucket = dayIndex.get(u.createdAt.toISOString().slice(0, 10));
      if (bucket) bucket.signups += 1;
    }
    for (const run of allAiRuns) {
      const bucket = dayIndex.get(run.createdAt.toISOString().slice(0, 10));
      if (bucket) bucket.aiRuns += 1;
    }

    const errorCounts = new Map<string, { kind: string; count: number; lastSeen: string }>();
    for (const row of allLogs) {
      if (row.action.includes('error') || row.action.includes('fail') || row.action.includes('denied')) {
        const existing = errorCounts.get(row.action);
        if (existing) {
          existing.count += 1;
        } else {
          errorCounts.set(row.action, {
            kind: row.action,
            count: 1,
            lastSeen: row.at.toISOString(),
          });
        }
      }
    }

    return c.json({
      kpis: {
        totalUsers: allUsers.length,
        activeUsers,
        suspendedUsers,
        totalPortfolios: allPortfolios.length,
        publishedPortfolios,
        openReports,
        totalAiRuns: allAiRuns.length,
        estimatedAiCostUsd: Number((estimatedCostMicros / 1_000_000).toFixed(4)),
      },
      timeseries: days,
      topErrors: [...errorCounts.values()].slice(0, 6),
    });
  });

  // Users list: metadata ONLY (never returns resume text, bio, or CareerProfile contents)
  router.get('/users', async (c) => {
    requireAdmin(c);
    const q = (c.req.query('q') ?? '').trim().toLowerCase();
    const planFilter = (c.req.query('plan') ?? 'all').toLowerCase();
    const statusFilter = (c.req.query('status') ?? 'all').toLowerCase();

    const [allUsers, allProfiles, allPortfolios, allAiRuns] = await Promise.all([
      dbCtx.db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          isDemo: users.isDemo,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(isNull(users.deletedAt))
        .orderBy(desc(users.createdAt)),
      dbCtx.db
        .select({
          userId: profiles.userId,
          handle: profiles.handle,
          plan: profiles.plan,
          role: profiles.role,
          status: profiles.status,
          suspensionReason: profiles.suspensionReason,
          emailConfirmedAt: profiles.emailConfirmedAt,
        })
        .from(profiles),
      dbCtx.db
        .select({
          userId: portfolios.userId,
          status: portfolios.status,
        })
        .from(portfolios),
      dbCtx.db
        .select({
          userId: aiRuns.userId,
        })
        .from(aiRuns),
    ]);

    const profMap = new Map(allProfiles.map((p) => [p.userId, p]));
    const portCountMap = new Map<string, { total: number; published: number }>();
    for (const port of allPortfolios) {
      const cur = portCountMap.get(port.userId) ?? { total: 0, published: 0 };
      cur.total += 1;
      if (port.status === 'published' || port.status === 'has_changes') {
        cur.published += 1;
      }
      portCountMap.set(port.userId, cur);
    }

    const aiCountMap = new Map<string, number>();
    for (const run of allAiRuns) {
      aiCountMap.set(run.userId, (aiCountMap.get(run.userId) ?? 0) + 1);
    }

    const list = allUsers
      .map((u) => {
        const p = profMap.get(u.id);
        const counts = portCountMap.get(u.id) ?? { total: 0, published: 0 };
        return {
          id: u.id,
          email: u.email,
          name: u.name,
          handle: p?.handle ?? 'user',
          plan: p?.plan ?? 'free',
          role: p?.role ?? 'user',
          status: p?.status ?? 'active',
          suspensionReason: p?.suspensionReason ?? null,
          emailConfirmed: Boolean(p?.emailConfirmedAt),
          isDemo: u.isDemo,
          createdAt: u.createdAt.toISOString(),
          portfolioCount: counts.total,
          publishedCount: counts.published,
          aiRunCount: aiCountMap.get(u.id) ?? 0,
        };
      })
      .filter((item) => {
        if (planFilter !== 'all' && item.plan !== planFilter) return false;
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (
          q &&
          !item.email.toLowerCase().includes(q) &&
          !item.name.toLowerCase().includes(q) &&
          !item.handle.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });

    return c.json({ users: list });
  });

  router.post('/users/:id/suspend', async (c) => {
    const admin = requireAdmin(c);
    const id = c.req.param('id');
    if (id === admin.id) {
      return c.json({ error: 'cannot_suspend_self', message: 'Admins cannot suspend themselves.' }, 400);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = SuspendSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const existing = await dbCtx.db.select().from(profiles).where(eq(profiles.userId, id)).limit(1);
    if (!existing[0]) {
      return c.json({ error: 'not_found' }, 404);
    }

    const now = new Date();
    await dbCtx.db
      .update(profiles)
      .set({
        status: 'suspended',
        suspensionReason: parsed.data.reason,
      })
      .where(eq(profiles.userId, id));

    await dbCtx.db.delete(sessions).where(eq(sessions.userId, id));

    const unpublished = await dbCtx.db
      .update(portfolios)
      .set({
        status: 'draft',
        currentSnapshotId: null,
        unpublishReason: `Owner account suspended: ${parsed.data.reason}`,
        unpublishedByAdminAt: now,
        updatedAt: now,
      })
      .where(eq(portfolios.userId, id))
      .returning({ id: portfolios.id });

    await dbCtx.db.insert(auditLog).values({
      userId: admin.id,
      action: 'admin.user.suspend',
      target: id,
      meta: { reason: parsed.data.reason, unpublishedPortfolios: unpublished.length },
    });

    return c.json({ ok: true, unpublishedPortfolios: unpublished.length });
  });

  router.post('/users/:id/reactivate', async (c) => {
    const admin = requireAdmin(c);
    const id = c.req.param('id');

    const existing = await dbCtx.db.select().from(profiles).where(eq(profiles.userId, id)).limit(1);
    if (!existing[0]) {
      return c.json({ error: 'not_found' }, 404);
    }

    await dbCtx.db
      .update(profiles)
      .set({
        status: 'active',
        suspensionReason: null,
      })
      .where(eq(profiles.userId, id));

    await dbCtx.db.insert(auditLog).values({
      userId: admin.id,
      action: 'admin.user.reactivate',
      target: id,
      meta: {},
    });

    return c.json({ ok: true });
  });

  router.post('/users/:id/plan', async (c) => {
    const admin = requireAdmin(c);
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = ChangePlanSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const existing = await dbCtx.db.select().from(profiles).where(eq(profiles.userId, id)).limit(1);
    if (!existing[0]) {
      return c.json({ error: 'not_found' }, 404);
    }

    await dbCtx.db
      .update(profiles)
      .set({ plan: parsed.data.plan })
      .where(eq(profiles.userId, id));

    const existingSub = await dbCtx.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, id))
      .limit(1);
    if (existingSub[0]) {
      await dbCtx.db
        .update(subscriptions)
        .set({ plan: parsed.data.plan })
        .where(eq(subscriptions.userId, id));
    }

    await dbCtx.db.insert(auditLog).values({
      userId: admin.id,
      action: 'admin.user.plan_change',
      target: id,
      meta: { from: existing[0].plan, to: parsed.data.plan },
    });

    return c.json({ ok: true, plan: parsed.data.plan });
  });

  router.get('/portfolios', async (c) => {
    requireAdmin(c);
    const statusFilter = (c.req.query('status') ?? 'all').toLowerCase();
    const q = (c.req.query('q') ?? '').trim().toLowerCase();

    const [allPortfolios, allUsers, allProfiles] = await Promise.all([
      dbCtx.db
        .select({
          id: portfolios.id,
          userId: portfolios.userId,
          title: portfolios.title,
          subdomain: portfolios.subdomain,
          status: portfolios.status,
          unpublishReason: portfolios.unpublishReason,
          unpublishedByAdminAt: portfolios.unpublishedByAdminAt,
          updatedAt: portfolios.updatedAt,
          draftDoc: portfolios.draftDoc,
        })
        .from(portfolios)
        .orderBy(desc(portfolios.updatedAt)),
      dbCtx.db
        .select({ id: users.id, name: users.name, email: users.email, deletedAt: users.deletedAt })
        .from(users),
      dbCtx.db
        .select({ userId: profiles.userId, handle: profiles.handle, status: profiles.status })
        .from(profiles),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const profMap = new Map(allProfiles.map((p) => [p.userId, p]));

    const items = allPortfolios
      .filter((port) => {
        const owner = userMap.get(port.userId);
        if (!owner || owner.deletedAt) return false;
        if (statusFilter !== 'all' && port.status !== statusFilter) return false;
        if (
          q &&
          !port.title.toLowerCase().includes(q) &&
          !port.subdomain.toLowerCase().includes(q) &&
          !owner.email.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .map((port) => {
        const owner = userMap.get(port.userId)!;
        const prof = profMap.get(port.userId);
        return {
          id: port.id,
          title: port.title,
          subdomain: port.subdomain,
          templateKey: port.draftDoc.templateKey,
          status: port.status,
          unpublishReason: port.unpublishReason,
          unpublishedByAdminAt: port.unpublishedByAdminAt?.toISOString() ?? null,
          updatedAt: port.updatedAt.toISOString(),
          ownerId: port.userId,
          ownerName: owner.name,
          ownerHandle: prof?.handle ?? 'user',
          ownerStatus: prof?.status ?? 'active',
        };
      });

    return c.json({ portfolios: items });
  });

  router.post('/portfolios/:id/unpublish', async (c) => {
    const admin = requireAdmin(c);
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = UnpublishSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const existingRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.id, id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'not_found' }, 404);
    }

    const now = new Date();
    const [updated] = await dbCtx.db
      .update(portfolios)
      .set({
        status: 'draft',
        currentSnapshotId: null,
        unpublishReason: parsed.data.reason,
        unpublishedByAdminAt: now,
        updatedAt: now,
      })
      .where(eq(portfolios.id, id))
      .returning({
        id: portfolios.id,
        status: portfolios.status,
        unpublishReason: portfolios.unpublishReason,
      });

    await dbCtx.db.insert(auditLog).values({
      userId: admin.id,
      action: 'admin.portfolio.unpublish',
      target: id,
      meta: { subdomain: existing.subdomain, reason: parsed.data.reason },
    });

    return c.json({ ok: true, portfolio: updated });
  });

  router.get('/reports', async (c) => {
    requireAdmin(c);
    const statusFilter = (c.req.query('status') ?? 'all').toLowerCase();

    const [allReports, allPortfolios, allProfiles] = await Promise.all([
      dbCtx.db.select().from(portfolioReports).orderBy(desc(portfolioReports.createdAt)),
      dbCtx.db
        .select({
          id: portfolios.id,
          userId: portfolios.userId,
          title: portfolios.title,
          subdomain: portfolios.subdomain,
          status: portfolios.status,
        })
        .from(portfolios),
      dbCtx.db
        .select({ userId: profiles.userId, handle: profiles.handle, status: profiles.status })
        .from(profiles),
    ]);

    const portMap = new Map(allPortfolios.map((p) => [p.id, p]));
    const profMap = new Map(allProfiles.map((p) => [p.userId, p]));

    const items = allReports
      .filter((r) => statusFilter === 'all' || r.status === statusFilter)
      .map((r) => {
        const port = portMap.get(r.portfolioId);
        const ownerProf = port ? profMap.get(port.userId) : undefined;
        return {
          id: r.id,
          portfolioId: r.portfolioId,
          portfolioTitle: port?.title ?? 'Removed portfolio',
          subdomain: port?.subdomain ?? '',
          portfolioStatus: port?.status ?? 'draft',
          ownerHandle: ownerProf?.handle ?? 'unknown',
          ownerStatus: ownerProf?.status ?? 'active',
          reason: r.reason,
          details: r.details,
          status: r.status,
          resolutionNote: r.resolutionNote,
          resolvedAt: r.resolvedAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
        };
      });

    return c.json({ reports: items });
  });

  // Explicit, audit-logged action required to view private draft/profile content of a reported portfolio
  router.post('/reports/:id/open-private', async (c) => {
    const admin = requireAdmin(c);
    const id = c.req.param('id');

    const reportRows = await dbCtx.db
      .select()
      .from(portfolioReports)
      .where(eq(portfolioReports.id, id))
      .limit(1);
    const report = reportRows[0];
    if (!report) {
      return c.json({ error: 'not_found' }, 404);
    }

    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.id, report.portfolioId))
      .limit(1);
    const port = portRows[0];
    if (!port) {
      return c.json({ error: 'portfolio_not_found' }, 404);
    }

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.id, port.careerProfileId))
      .limit(1);

    await dbCtx.db.insert(auditLog).values({
      userId: admin.id,
      action: 'admin.report.open_private',
      target: port.id,
      meta: { reportId: report.id, subdomain: port.subdomain, reason: report.reason },
    });

    return c.json({
      warning: 'AUDIT LOGGED: Private portfolio draft and Career Profile content opened for moderation review.',
      portfolio: {
        id: port.id,
        title: port.title,
        subdomain: port.subdomain,
        status: port.status,
        draftDoc: port.draftDoc,
      },
      careerProfile: cpRows[0]?.doc ?? null,
    });
  });

  router.post('/reports/:id/resolve', async (c) => {
    const admin = requireAdmin(c);
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = ResolveReportSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const reportRows = await dbCtx.db
      .select()
      .from(portfolioReports)
      .where(eq(portfolioReports.id, id))
      .limit(1);
    const report = reportRows[0];
    if (!report) {
      return c.json({ error: 'not_found' }, 404);
    }

    const now = new Date();
    await dbCtx.db
      .update(portfolioReports)
      .set({
        status: parsed.data.action,
        resolutionNote: parsed.data.note,
        resolvedByUserId: admin.id,
        resolvedAt: now,
      })
      .where(eq(portfolioReports.id, id));

    if (parsed.data.action === 'actioned' && parsed.data.unpublish) {
      const reason = parsed.data.note || `Moderation action on report (${report.reason})`;
      await dbCtx.db
        .update(portfolios)
        .set({
          status: 'draft',
          currentSnapshotId: null,
          unpublishReason: reason,
          unpublishedByAdminAt: now,
          updatedAt: now,
        })
        .where(eq(portfolios.id, report.portfolioId));
    }

    await dbCtx.db.insert(auditLog).values({
      userId: admin.id,
      action: 'admin.report.resolve',
      target: id,
      meta: {
        resolution: parsed.data.action,
        unpublish: parsed.data.action === 'actioned' && parsed.data.unpublish,
        note: parsed.data.note,
      },
    });

    return c.json({ ok: true, status: parsed.data.action });
  });

  router.get('/system', async (c) => {
    requireAdmin(c);
    const [{ status: aiStatus }, featureSwitches, quotaOverrides, recentRuns, recentLogs] =
      await Promise.all([
        getActiveProviderStatus({ refresh: true }),
        getFeatureSwitches(dbCtx),
        getQuotaOverrides(dbCtx),
        dbCtx.db
          .select({
            id: aiRuns.id,
            kind: aiRuns.kind,
            provider: aiRuns.provider,
            model: aiRuns.model,
            costMicros: aiRuns.costMicros,
            createdAt: aiRuns.createdAt,
          })
          .from(aiRuns)
          .orderBy(desc(aiRuns.createdAt))
          .limit(12),
        dbCtx.db
          .select({
            id: auditLog.id,
            action: auditLog.action,
            target: auditLog.target,
            at: auditLog.at,
            meta: auditLog.meta,
          })
          .from(auditLog)
          .orderBy(desc(auditLog.at))
          .limit(40),
      ]);

    const recentFailures = recentLogs
      .filter((l) => l.action.includes('error') || l.action.includes('fail'))
      .slice(0, 8);

    return c.json({
      aiProvider: aiStatus,
      featureSwitches,
      quotaOverrides,
      recentRuns,
      recentFailures,
      queueStatus: {
        mode: 'in-process (PGlite local)',
        healthy: true,
        pendingJobs: 0,
      },
    });
  });

  router.put('/system', async (c) => {
    const admin = requireAdmin(c);
    const body = await c.req.json().catch(() => null);
    const parsed = UpdateSystemSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const updatedSwitches = parsed.data.featureSwitches
      ? await updateFeatureSwitches(dbCtx, parsed.data.featureSwitches)
      : await getFeatureSwitches(dbCtx);

    const updatedQuotas = parsed.data.quotaOverrides
      ? await updateQuotaOverrides(dbCtx, parsed.data.quotaOverrides)
      : await getQuotaOverrides(dbCtx);

    await dbCtx.db.insert(auditLog).values({
      userId: admin.id,
      action: 'admin.system.update',
      target: 'system',
      meta: {
        featureSwitches: updatedSwitches,
        quotaOverrides: updatedQuotas,
      },
    });

    return c.json({
      ok: true,
      featureSwitches: updatedSwitches,
      quotaOverrides: updatedQuotas,
    });
  });

  router.get('/audit-log', async (c) => {
    requireAdmin(c);
    const q = (c.req.query('q') ?? '').trim().toLowerCase();

    const [logs, allUsers] = await Promise.all([
      dbCtx.db.select().from(auditLog).orderBy(desc(auditLog.at)).limit(150),
      dbCtx.db.select({ id: users.id, email: users.email, name: users.name }).from(users),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const rows = logs
      .map((l) => {
        const actor = userMap.get(l.userId);
        return {
          id: l.id,
          actorEmail: actor?.email ?? 'deleted-user',
          actorName: actor?.name ?? 'Deleted',
          action: l.action,
          target: l.target,
          at: l.at.toISOString(),
          meta: l.meta,
        };
      })
      .filter((row) => {
        if (!q) return true;
        return (
          row.action.toLowerCase().includes(q) ||
          row.target.toLowerCase().includes(q) ||
          row.actorEmail.toLowerCase().includes(q) ||
          JSON.stringify(row.meta).toLowerCase().includes(q)
        );
      });

    return c.json({ logs: rows });
  });

  return router;
}
