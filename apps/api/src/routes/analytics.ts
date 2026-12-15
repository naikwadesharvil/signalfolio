import { Hono } from 'hono';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import { analyticsDaily, portfolios, shareLinks } from '../db/schema.js';
import { hashToken, hashVisitor } from '../auth/crypto.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';

const CollectSchema = z.object({
  mode: z.string().max(24).optional(),
  token: z.string().max(120).nullable().optional(),
  referrer: z.string().max(300).optional(),
  section: z.string().max(60).optional(),
});

function normalizeReferrer(raw: string | undefined): string {
  if (!raw || raw === 'direct') return 'direct';
  try {
    const u = new URL(raw);
    return u.hostname.replace(/^www\./, '') || 'direct';
  } catch {
    return raw.slice(0, 40) || 'direct';
  }
}

export function createAnalyticsRoutes(dbCtx: DatabaseContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  // Ephemeral in-memory set of hashed visitors per day (no raw IPs persisted)
  const seenVisitors = new Map<string, Set<string>>();

  router.post('/collect/:portfolioId', async (c) => {
    const portfolioId = c.req.param('portfolioId');
    const portRows = await dbCtx.db
      .select({ id: portfolios.id, userId: portfolios.userId })
      .from(portfolios)
      .where(eq(portfolios.id, portfolioId))
      .limit(1);
    const port = portRows[0];
    if (!port) return c.json({ ok: false }, 404);

    const rawBody = await c.req.text().catch(() => '{}');
    let parsedJson: unknown = {};
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      parsedJson = {};
    }
    const parsed = CollectSchema.safeParse(parsedJson);
    const payload = parsed.success ? parsed.data : {};

    const today = new Date().toISOString().slice(0, 10);
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? '127.0.0.1';
    const ua = c.req.header('user-agent') ?? 'unknown';
    const visitorHash = hashVisitor(ip, ua, today);

    let daySet = seenVisitors.get(`${portfolioId}:${today}`);
    if (!daySet) {
      daySet = new Set();
      seenVisitors.set(`${portfolioId}:${today}`, daySet);
    }
    const isNewUnique = !daySet.has(visitorHash);
    daySet.add(visitorHash);

    let linkLabel = 'Public URL';
    if (payload.token) {
      const linkRows = await dbCtx.db
        .select({ label: shareLinks.label })
        .from(shareLinks)
        .where(eq(shareLinks.tokenHash, hashToken(payload.token)))
        .limit(1);
      if (linkRows[0]) linkLabel = linkRows[0].label;
    }

    const refHost = normalizeReferrer(payload.referrer);

    const existingRows = await dbCtx.db
      .select()
      .from(analyticsDaily)
      .where(and(eq(analyticsDaily.portfolioId, portfolioId), eq(analyticsDaily.date, today)))
      .limit(1);

    const row = existingRows[0];
    const isSectionPing = Boolean(payload.section);

    if (!row) {
      await dbCtx.db.insert(analyticsDaily).values({
        portfolioId,
        userId: port.userId,
        date: today,
        views: isSectionPing ? 0 : 1,
        approxUniques: isSectionPing ? 0 : 1,
        referrers: isSectionPing ? {} : { [refHost]: 1 },
        linkViews: isSectionPing ? {} : { [linkLabel]: 1 },
        sectionViews: payload.section ? { [payload.section]: 1 } : { hero: 1 },
      });
    } else {
      const nextRefs = { ...row.referrers };
      const nextLinks = { ...row.linkViews };
      const nextSections = { ...row.sectionViews };

      if (!isSectionPing) {
        nextRefs[refHost] = (nextRefs[refHost] ?? 0) + 1;
        nextLinks[linkLabel] = (nextLinks[linkLabel] ?? 0) + 1;
        nextSections['hero'] = (nextSections['hero'] ?? 0) + 1;
      } else if (payload.section) {
        nextSections[payload.section] = (nextSections[payload.section] ?? 0) + 1;
      }

      await dbCtx.db
        .update(analyticsDaily)
        .set({
          views: row.views + (isSectionPing ? 0 : 1),
          approxUniques: row.approxUniques + (!isSectionPing && isNewUnique ? 1 : 0),
          referrers: nextRefs,
          linkViews: nextLinks,
          sectionViews: nextSections,
        })
        .where(eq(analyticsDaily.id, row.id));
    }

    // Zero cookies set!
    return c.json({ ok: true }, 202);
  });

  router.get('/', async (c) => {
    const user = requireAuth(c);
    const portfolioIdFilter = c.req.query('portfolioId');

    const userPortfolios = await dbCtx.db
      .select({ id: portfolios.id, title: portfolios.title, subdomain: portfolios.subdomain })
      .from(portfolios)
      .where(eq(portfolios.userId, user.id));

    const whereClause = portfolioIdFilter
      ? and(
          eq(analyticsDaily.userId, user.id),
          eq(analyticsDaily.portfolioId, portfolioIdFilter),
        )
      : eq(analyticsDaily.userId, user.id);

    const rows = await dbCtx.db
      .select()
      .from(analyticsDaily)
      .where(whereClause)
      .orderBy(asc(analyticsDaily.date));

    const referrers: Record<string, number> = {};
    const linkViews: Record<string, number> = {};
    const sectionViews: Record<string, number> = {};
    const byDate = new Map<string, { date: string; views: number; approxUniques: number }>();

    let totalViews = 0;
    let totalUniques = 0;

    for (const r of rows) {
      totalViews += r.views;
      totalUniques += r.approxUniques;
      const curDay = byDate.get(r.date) ?? { date: r.date, views: 0, approxUniques: 0 };
      curDay.views += r.views;
      curDay.approxUniques += r.approxUniques;
      byDate.set(r.date, curDay);

      for (const [k, v] of Object.entries(r.referrers)) {
        referrers[k] = (referrers[k] ?? 0) + v;
      }
      for (const [k, v] of Object.entries(r.linkViews)) {
        linkViews[k] = (linkViews[k] ?? 0) + v;
      }
      for (const [k, v] of Object.entries(r.sectionViews)) {
        sectionViews[k] = (sectionViews[k] ?? 0) + v;
      }
    }

    return c.json({
      portfolios: userPortfolios,
      totals: { views: totalViews, approxUniques: totalUniques },
      daily: Array.from(byDate.values()),
      referrers,
      linkViews,
      sectionViews,
    });
  });

  return router;
}
