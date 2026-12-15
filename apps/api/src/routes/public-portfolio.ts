import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono, type Context } from 'hono';
import { eq } from 'drizzle-orm';
import type { CareerProfileDoc, DeliveryMode, PortfolioDoc } from '@signalfolio/schema';
import {
  renderOgSvg,
  renderPortfolioHtml,
  renderRobotsTxt,
  renderSitemapXml,
} from '@signalfolio/renderer';
import type { DatabaseContext } from '../db/client.js';
import { careerProfiles, portfolioSnapshots, portfolios } from '../db/schema.js';
import type { StorageAdapter } from '../storage/adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sceneBundlePath = path.resolve(__dirname, '../../../../packages/scenes/dist-bundle/sf-scene.js');

export function extractSubdomainFromHost(hostHeader: string | undefined): string | null {
  if (!hostHeader) return null;
  const hostname = hostHeader.split(':')[0]?.toLowerCase() ?? '';
  if (hostname.endsWith('.localhost') && hostname.length > '.localhost'.length) {
    const sub = hostname.slice(0, -'.localhost'.length);
    if (/^[a-z0-9-]+$/.test(sub)) return sub;
  }
  return null;
}

export function createPublicPortfolioRoutes(
  dbCtx: DatabaseContext,
  _storage: StorageAdapter,
): Hono {
  const router = new Hono();

  async function loadPublishedBundle(subdomain: string): Promise<{
    portfolioId: string;
    portfolioDoc: PortfolioDoc;
    profileDoc: CareerProfileDoc;
    snapshotId: string;
  } | null> {
    const rows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.subdomain, subdomain))
      .limit(1);

    const port = rows[0];
    if (
      !port ||
      (port.status !== 'published' && port.status !== 'has_changes') ||
      !port.currentSnapshotId
    ) {
      return null;
    }

    const snapRows = await dbCtx.db
      .select()
      .from(portfolioSnapshots)
      .where(eq(portfolioSnapshots.id, port.currentSnapshotId))
      .limit(1);

    const snap = snapRows[0];
    if (!snap) return null;

    const manifestProfile = (snap.renderManifest as { profileSnapshot?: CareerProfileDoc })
      ?.profileSnapshot;
    if (manifestProfile) {
      return {
        portfolioId: port.id,
        portfolioDoc: snap.doc,
        profileDoc: manifestProfile,
        snapshotId: snap.id,
      };
    }

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.id, port.careerProfileId))
      .limit(1);

    if (!cpRows[0]) return null;
    return {
      portfolioId: port.id,
      portfolioDoc: snap.doc,
      profileDoc: cpRows[0].doc,
      snapshotId: snap.id,
    };
  }

  function applySecurityHeaders(c: Context) {
    c.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'",
    );
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  }

  async function servePortfolioPage(
    c: Context,
    subdomain: string,
    canonicalUrl: string,
  ) {
    const bundle = await loadPublishedBundle(subdomain);
    if (!bundle) {
      return c.html(
        `<!doctype html><html><body style="font-family:sans-serif;background:#07080B;color:#E8EAF0;padding:48px"><h1>Portfolio not found</h1><p>No published snapshot exists for <code>${subdomain}</code>.</p></body></html>`,
        404,
      );
    }

    const modeParam = c.req.query('mode');
    const mode: DeliveryMode =
      modeParam === 'immersive' || modeParam === 'recruiter'
        ? modeParam
        : bundle.portfolioDoc.defaultMode;

    const html = renderPortfolioHtml({
      profile: bundle.profileDoc,
      portfolio: bundle.portfolioDoc,
      canonicalUrl,
      mode,
      ogImageUrl: `${canonicalUrl.replace(/\/+$/, '')}/og.svg`,
      sceneScriptUrl: mode === 'immersive' ? '/sf-scene/sf-scene.js' : undefined,
    });

    applySecurityHeaders(c);
    return c.html(html);
  }

  // Lazy 3D hydration bundle
  router.get('/sf-scene/sf-scene.js', async (c) => {
    try {
      const code = await fs.readFile(sceneBundlePath, 'utf-8');
      c.header('Content-Type', 'application/javascript; charset=utf-8');
      c.header('Cache-Control', 'public, max-age=3600');
      return c.body(code);
    } catch {
      return c.text('// Run pnpm build to generate sf-scene.js', 404);
    }
  });

  // Explicit path routes (/p/:subdomain)
  router.get('/p/:subdomain', async (c) => {
    const sub = c.req.param('subdomain').toLowerCase();
    const origin = new URL(c.req.url).origin;
    return servePortfolioPage(c, sub, `${origin}/p/${sub}`);
  });

  router.get('/p/:subdomain/og.svg', async (c) => {
    const sub = c.req.param('subdomain').toLowerCase();
    const bundle = await loadPublishedBundle(sub);
    if (!bundle) return c.text('Not found', 404);
    c.header('Content-Type', 'image/svg+xml; charset=utf-8');
    return c.body(renderOgSvg(bundle.profileDoc, bundle.portfolioDoc));
  });

  router.get('/p/:subdomain/sitemap.xml', async (c) => {
    const sub = c.req.param('subdomain').toLowerCase();
    const origin = new URL(c.req.url).origin;
    c.header('Content-Type', 'application/xml; charset=utf-8');
    return c.body(renderSitemapXml(`${origin}/p/${sub}`));
  });

  router.get('/p/:subdomain/robots.txt', async (c) => {
    const sub = c.req.param('subdomain').toLowerCase();
    const origin = new URL(c.req.url).origin;
    return c.text(renderRobotsTxt(`${origin}/p/${sub}`));
  });

  // Subdomain routes (http://demo.localhost:5173 or :3001)
  router.get('/og.svg', async (c, next) => {
    const sub = extractSubdomainFromHost(c.req.header('host'));
    if (!sub) return next();
    const bundle = await loadPublishedBundle(sub);
    if (!bundle) return c.text('Not found', 404);
    c.header('Content-Type', 'image/svg+xml; charset=utf-8');
    return c.body(renderOgSvg(bundle.profileDoc, bundle.portfolioDoc));
  });

  router.get('/sitemap.xml', async (c, next) => {
    const sub = extractSubdomainFromHost(c.req.header('host'));
    if (!sub) return next();
    const host = c.req.header('host') ?? `${sub}.localhost:5173`;
    c.header('Content-Type', 'application/xml; charset=utf-8');
    return c.body(renderSitemapXml(`http://${host}`));
  });

  router.get('/robots.txt', async (c, next) => {
    const sub = extractSubdomainFromHost(c.req.header('host'));
    if (!sub) return next();
    const host = c.req.header('host') ?? `${sub}.localhost:5173`;
    return c.text(renderRobotsTxt(`http://${host}`));
  });

  router.get('/', async (c, next) => {
    const sub = extractSubdomainFromHost(c.req.header('host'));
    if (!sub) return next();
    const host = c.req.header('host') ?? `${sub}.localhost:5173`;
    return servePortfolioPage(c, sub, `http://${host}`);
  });

  return router;
}
