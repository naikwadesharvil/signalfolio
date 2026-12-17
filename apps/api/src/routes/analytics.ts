import { Hono } from 'hono';
import { and, asc, desc, eq, lt } from 'drizzle-orm';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import { analyticsDaily, analyticsEvents, portfolios, shareLinks } from '../db/schema.js';
import { hashToken, hashVisitor } from '../auth/crypto.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';
import { realtimeBus } from '../realtime/bus.js';

const CollectSchema = z.object({
  eventType: z.enum(['view', 'section', 'item_open', 'game_play', 'heartbeat']).optional(),
  mode: z.string().max(24).optional(),
  token: z.string().max(120).nullable().optional(),
  referrer: z.string().max(300).optional(),
  section: z.string().max(60).optional(),
  itemId: z.string().max(80).optional(),
  deviceClass: z.enum(['mobile', 'tablet', 'desktop']).optional(),
  durationSec: z.number().int().min(0).max(3600).optional(),
});

function inferDeviceClass(
  explicit: string | undefined,
  ua: string,
): 'mobile' | 'tablet' | 'desktop' {
  if (explicit === 'mobile' || explicit === 'tablet' || explicit === 'desktop') return explicit;
  const low = ua.toLowerCase();
  if (/ipad|tablet/.test(low)) return 'tablet';
  if (/mobile|iphone|android/.test(low)) return 'mobile';
  return 'desktop';
}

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
  // Ephemeral live presence (45s TTL) keyed by portfolioId -> Map<visitorHash, { lastSeenMs, section, deviceClass }>
  const livePresence = new Map<
    string,
    Map<string, { lastSeenMs: number; section: string; deviceClass: string }>
  >();

  function getActivePresence(portfolioId: string) {
    const now = Date.now();
    const map = livePresence.get(portfolioId);
    if (!map) return { activeViewersCount: 0, sections: {} as Record<string, number> };
    const sections: Record<string, number> = {};
    let active = 0;
    for (const [k, v] of map.entries()) {
      if (now - v.lastSeenMs > 45_000) {
        map.delete(k);
        continue;
      }
      active += 1;
      const sec = v.section || 'hero';
      sections[sec] = (sections[sec] ?? 0) + 1;
    }
    return { activeViewersCount: active, sections };
  }

  router.post('/collect/:portfolioId', async (c) => {
    const portfolioId = c.req.param('portfolioId');
    const portRows = await dbCtx.db
      .select({ id: portfolios.id, userId: portfolios.userId, title: portfolios.title })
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
    const deviceClass = inferDeviceClass(payload.deviceClass, ua);
    const eventType = payload.eventType ?? (payload.section ? 'section' : 'view');

    let pMap = livePresence.get(portfolioId);
    if (!pMap) {
      pMap = new Map();
      livePresence.set(portfolioId, pMap);
    }
    pMap.set(visitorHash, {
      lastSeenMs: Date.now(),
      section: payload.section ?? pMap.get(visitorHash)?.section ?? 'hero',
      deviceClass,
    });
    const presence = getActivePresence(portfolioId);

    let daySet = seenVisitors.get(`${portfolioId}:${today}`);
    if (!daySet) {
      daySet = new Set();
      seenVisitors.set(`${portfolioId}:${today}`, daySet);
    }
    const isNewUnique = !daySet.has(visitorHash);
    daySet.add(visitorHash);

    let linkLabel = 'Public URL';
    let shareLinkOpened: string | null = null;
    if (payload.token) {
      const linkRows = await dbCtx.db
        .select({ label: shareLinks.label })
        .from(shareLinks)
        .where(eq(shareLinks.tokenHash, hashToken(payload.token)))
        .limit(1);
      if (linkRows[0]) {
        linkLabel = linkRows[0].label;
        if (eventType === 'view') shareLinkOpened = linkLabel;
      }
    }

    const refHost = normalizeReferrer(payload.referrer);

    // Log raw event cleanly (no IP/cookies, rotated hash only) & prune events > 30 days
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    await dbCtx.db
      .delete(analyticsEvents)
      .where(and(eq(analyticsEvents.portfolioId, portfolioId), lt(analyticsEvents.createdAt, thirtyDaysAgo)))
      .catch(() => {});

    await dbCtx.db.insert(analyticsEvents).values({
      portfolioId,
      userId: port.userId,
      eventType,
      section: payload.section ?? '',
      itemId: payload.itemId ?? '',
      referrerType: refHost,
      deviceClass,
      linkLabel,
      durationSec: payload.durationSec ?? 0,
      visitorHash,
    });

    const existingRows = await dbCtx.db
      .select()
      .from(analyticsDaily)
      .where(and(eq(analyticsDaily.portfolioId, portfolioId), eq(analyticsDaily.date, today)))
      .limit(1);

    const row = existingRows[0];
    const isViewPing = eventType === 'view';

    if (!row) {
      await dbCtx.db.insert(analyticsDaily).values({
        portfolioId,
        userId: port.userId,
        date: today,
        views: isViewPing ? 1 : 0,
        approxUniques: isViewPing ? 1 : 0,
        referrers: isViewPing ? { [refHost]: 1 } : {},
        linkViews: isViewPing ? { [linkLabel]: 1 } : {},
        sectionViews: payload.section ? { [payload.section]: 1 } : { hero: isViewPing ? 1 : 0 },
      });
    } else {
      const nextRefs = { ...row.referrers };
      const nextLinks = { ...row.linkViews };
      const nextSections = { ...row.sectionViews };

      if (isViewPing) {
        nextRefs[refHost] = (nextRefs[refHost] ?? 0) + 1;
        nextLinks[linkLabel] = (nextLinks[linkLabel] ?? 0) + 1;
        nextSections['hero'] = (nextSections['hero'] ?? 0) + 1;
      } else if (payload.section) {
        nextSections[payload.section] = (nextSections[payload.section] ?? 0) + 1;
      }

      await dbCtx.db
        .update(analyticsDaily)
        .set({
          views: row.views + (isViewPing ? 1 : 0),
          approxUniques: row.approxUniques + (isViewPing && isNewUnique ? 1 : 0),
          referrers: nextRefs,
          linkViews: nextLinks,
          sectionViews: nextSections,
        })
        .where(eq(analyticsDaily.id, row.id));
    }

    realtimeBus.publish(`user:${port.userId}`, 'analytics.tick', {
      portfolioId,
      portfolioTitle: port.title,
      eventType,
      section: payload.section ?? 'hero',
      itemId: payload.itemId ?? '',
      referrerType: refHost,
      deviceClass,
      linkLabel,
      shareLinkOpened,
      durationSec: payload.durationSec ?? 0,
      activeViewersCount: presence.activeViewersCount,
      sectionDistribution: presence.sections,
    });

    // Zero cookies set!
    return c.json({ ok: true }, 202);
  });

  router.get('/live-now', async (c) => {
    const user = requireAuth(c);
    const portfolioIdFilter = c.req.query('portfolioId');
    const userPortfolios = await dbCtx.db
      .select({ id: portfolios.id, title: portfolios.title })
      .from(portfolios)
      .where(eq(portfolios.userId, user.id));
    const targetIds = portfolioIdFilter
      ? userPortfolios.filter((p) => p.id === portfolioIdFilter).map((p) => p.id)
      : userPortfolios.map((p) => p.id);

    let viewersNow = 0;
    const sectionDistribution: Record<string, number> = {};
    for (const pid of targetIds) {
      const pres = getActivePresence(pid);
      viewersNow += pres.activeViewersCount;
      for (const [sec, cnt] of Object.entries(pres.sections)) {
        sectionDistribution[sec] = (sectionDistribution[sec] ?? 0) + cnt;
      }
    }

    const recentRows = await dbCtx.db
      .select({
        id: analyticsEvents.id,
        portfolioId: analyticsEvents.portfolioId,
        eventType: analyticsEvents.eventType,
        section: analyticsEvents.section,
        itemId: analyticsEvents.itemId,
        referrerType: analyticsEvents.referrerType,
        deviceClass: analyticsEvents.deviceClass,
        linkLabel: analyticsEvents.linkLabel,
        durationSec: analyticsEvents.durationSec,
        createdAt: analyticsEvents.createdAt,
      })
      .from(analyticsEvents)
      .where(
        portfolioIdFilter
          ? and(
              eq(analyticsEvents.userId, user.id),
              eq(analyticsEvents.portfolioId, portfolioIdFilter),
            )
          : eq(analyticsEvents.userId, user.id),
      )
      .orderBy(desc(analyticsEvents.createdAt))
      .limit(30);

    const heartbeats = recentRows.filter((r) => r.durationSec > 0);
    const avgEngagementSec =
      heartbeats.length > 0
        ? Math.round(heartbeats.reduce((sum, r) => sum + r.durationSec, 0) / heartbeats.length)
        : 0;

    return c.json({
      viewersNow,
      sectionDistribution,
      avgEngagementSec,
      recentEvents: recentRows,
    });
  });

  router.get('/presence/:subdomain', async (c) => {
    const sub = c.req.param('subdomain').toLowerCase();
    const portRows = await dbCtx.db
      .select({ id: portfolios.id, draftDoc: portfolios.draftDoc })
      .from(portfolios)
      .where(eq(portfolios.subdomain, sub))
      .limit(1);
    const port = portRows[0];
    if (!port || !port.draftDoc.showLiveViewersBadge) {
      return c.json({ showBadge: false, activeViewers: null });
    }
    const { activeViewersCount } = getActivePresence(port.id);
    return c.json({ showBadge: true, activeViewers: activeViewersCount });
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
