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
import {
  careerProfiles,
  portfolioSnapshots,
  portfolios,
  profiles,
  shareLinks,
  tailoredViews,
} from '../db/schema.js';
import type { StorageAdapter } from '../storage/adapter.js';
import { hashToken, verifyPassword } from '../auth/crypto.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sceneBundleDir = path.resolve(__dirname, '../../../../packages/scenes/dist-bundle');
const sceneBundlePath = path.join(sceneBundleDir, 'sf-scene.js');
const rendererFontsDir = path.resolve(__dirname, '../../../../packages/renderer/assets/fonts');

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

    const ownerProf = await dbCtx.db
      .select({ status: profiles.status })
      .from(profiles)
      .where(eq(profiles.userId, port.userId))
      .limit(1);
    if (ownerProf[0]?.status === 'suspended') {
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
      cinematicScriptUrl:
        mode === 'immersive' && bundle.portfolioDoc.templateKey === 'cinematic'
          ? '/sf-scene/sf-cinematic.js'
          : undefined,
      gameScriptUrl: '/sf-scene/sf-game.js',
      worldScriptUrl: mode === 'immersive' ? '/sf-scene/worlds/sf-worlds.js' : undefined,
      liveScriptUrl: '/sf-scene/sf-live.js',
      livePortfolioId: bundle.portfolioId,
      liveSubdomain: subdomain,
      fontBaseUrl: '/sf-fonts',
      analyticsEndpoint: `/api/analytics/collect/${bundle.portfolioId}`,
      reportEndpoint: '/api/public/reports',
      reportSubdomain: subdomain,
    });

    applySecurityHeaders(c);
    return c.html(html);
  }

  // Self-hosted subset WOFF2 fonts (Cinematic template)
  async function serveFontFile(c: Context) {
    const file = path.basename(c.req.param('file') ?? '');
    if (!/^[a-z0-9-]+\.woff2$/i.test(file)) {
      return c.text('Not found', 404);
    }
    try {
      const buf = await fs.readFile(path.join(rendererFontsDir, file));
      c.header('Content-Type', 'font/woff2');
      c.header('Cache-Control', 'public, max-age=31536000, immutable');
      return c.body(buf);
    } catch {
      return c.text('Not found', 404);
    }
  }
  router.get('/sf-fonts/:file', serveFontFile);
  router.get('/p/:subdomain/sf-fonts/:file', serveFontFile);

  // Lazy 3D & Cinematic hydration bundles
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
  router.get('/sf-scene/sf-cinematic.js', async (c) => {
    try {
      const code = await fs.readFile(path.join(sceneBundleDir, 'sf-cinematic.js'), 'utf-8');
      c.header('Content-Type', 'application/javascript; charset=utf-8');
      c.header('Cache-Control', 'public, max-age=3600');
      return c.body(code);
    } catch {
      return c.text('// Run pnpm build to generate sf-cinematic.js', 404);
    }
  });
  router.get('/sf-scene/sf-game.js', async (c) => {
    try {
      const code = await fs.readFile(path.join(sceneBundleDir, 'sf-game.js'), 'utf-8');
      c.header('Content-Type', 'application/javascript; charset=utf-8');
      c.header('Cache-Control', 'public, max-age=3600');
      return c.body(code);
    } catch {
      return c.text('// Run pnpm build to generate sf-game.js', 404);
    }
  });
  router.get('/sf-scene/sf-live.js', async (c) => {
    try {
      const code = await fs.readFile(path.join(sceneBundleDir, 'sf-live.js'), 'utf-8');
      c.header('Content-Type', 'application/javascript; charset=utf-8');
      c.header('Cache-Control', 'public, max-age=3600');
      return c.body(code);
    } catch {
      return c.text('// Run pnpm build to generate sf-live.js', 404);
    }
  });
  router.get('/sf-scene/worlds/:file', async (c) => {
    const file = path.basename(c.req.param('file') ?? '');
    if (!/^[a-z0-9._-]+\.js$/i.test(file)) {
      return c.text('Not found', 404);
    }
    try {
      const code = await fs.readFile(path.join(sceneBundleDir, 'worlds', file), 'utf-8');
      c.header('Content-Type', 'application/javascript; charset=utf-8');
      c.header('Cache-Control', 'public, max-age=3600');
      return c.body(code);
    } catch {
      return c.text('// World chunk missing — run pnpm build', 404);
    }
  });

  // Explicit path routes (/p/:subdomain)
  router.get('/p/:subdomain', async (c) => {
    const sub = c.req.param('subdomain').toLowerCase();
    const origin = new URL(c.req.url).origin;
    return servePortfolioPage(c, sub, `${origin}/p/${sub}`);
  });

  // Share link routes (/s/:token)
  async function handleShareRequest(c: Context, suppliedPassword?: string) {
    const rawToken = c.req.param('token') ?? '';
    const tokenHash = hashToken(rawToken);
    const linkRows = await dbCtx.db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.tokenHash, tokenHash))
      .limit(1);

    const link = linkRows[0];
    if (!link) {
      return c.html(
        '<!doctype html><html><body style="font-family:sans-serif;background:#07080B;color:#E8EAF0;padding:48px"><h1>Link not found</h1><p>This share link is invalid.</p></body></html>',
        404,
      );
    }
    if (link.revokedAt) {
      return c.html(
        '<!doctype html><html><body style="font-family:sans-serif;background:#07080B;color:#E8EAF0;padding:48px"><h1>Link revoked</h1><p>The owner has revoked access to this link.</p></body></html>',
        410,
      );
    }
    if (link.expiresAt && link.expiresAt.getTime() < Date.now()) {
      return c.html(
        '<!doctype html><html><body style="font-family:sans-serif;background:#07080B;color:#E8EAF0;padding:48px"><h1>Link expired</h1><p>This share link has expired.</p></body></html>',
        410,
      );
    }

    if (link.passwordHash) {
      const ok = suppliedPassword ? verifyPassword(suppliedPassword, link.passwordHash) : false;
      if (!ok) {
        const errHtml = suppliedPassword
          ? '<p style="color:#FF6B6B;font-size:13px">Incorrect passphrase. Try again.</p>'
          : '';
        return c.html(
          `<!doctype html><html><body style="font-family:system-ui,sans-serif;background:#07080B;color:#E8EAF0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
            <form method="POST" style="background:#0E1117;border:1px solid rgba(255,255,255,0.12);border-radius:16px;padding:32px;max-width:360px;width:100%">
              <div style="font-family:monospace;font-size:11px;color:#C6F24E;margin-bottom:8px">PROTECTED PORTFOLIO LINK</div>
              <h1 style="margin:0 0 8px;font-size:20px">${link.label.replace(/</g, '&lt;')}</h1>
              <p style="color:#8A93A6;font-size:13px;margin:0 0 16px">Enter the passphrase shared with you to view this portfolio.</p>
              ${errHtml}
              <input name="password" type="password" required placeholder="Passphrase" style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.16);background:#151A23;color:#E8EAF0;margin-bottom:12px" />
              <button type="submit" style="width:100%;padding:10px;border:none;border-radius:8px;background:#C6F24E;color:#0B1200;font-weight:600;cursor:pointer">Unlock portfolio</button>
            </form>
          </body></html>`,
          suppliedPassword ? 401 : 200,
        );
      }
    }

    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.id, link.portfolioId))
      .limit(1);
    const port = portRows[0];
    if (!port) return c.text('Portfolio not found', 404);

    const shareOwnerProf = await dbCtx.db
      .select({ status: profiles.status })
      .from(profiles)
      .where(eq(profiles.userId, port.userId))
      .limit(1);
    if (shareOwnerProf[0]?.status === 'suspended') {
      return c.html(
        '<!doctype html><html><body style="font-family:sans-serif;background:#07080B;color:#E8EAF0;padding:48px"><h1>Unavailable</h1><p>This portfolio is currently unavailable.</p></body></html>',
        404,
      );
    }

    let bundle = await loadPublishedBundle(port.subdomain);
    if (!bundle) {
      // Allow share link preview from draft if not published yet
      const cpRows = await dbCtx.db
        .select()
        .from(careerProfiles)
        .where(eq(careerProfiles.id, port.careerProfileId))
        .limit(1);
      if (!cpRows[0]) return c.text('Profile missing', 404);
      bundle = {
        portfolioId: port.id,
        portfolioDoc: port.draftDoc,
        profileDoc: cpRows[0].doc,
        snapshotId: 'draft',
      };
    }

    let tailoredLabel: string | undefined;
    let highlightedProjectIds: string[] | undefined;
    let highlightedActivityIds: string[] | undefined;
    if (link.tailoredViewId) {
      const tvRows = await dbCtx.db
        .select()
        .from(tailoredViews)
        .where(eq(tailoredViews.id, link.tailoredViewId))
        .limit(1);
      const tv = tvRows[0];
      if (tv) {
        tailoredLabel = `${tv.jobTitle} · ${tv.company}`;
        const sel = tv.selection as { projectIds?: string[]; activityIds?: string[] };
        highlightedProjectIds = sel.projectIds;
        highlightedActivityIds = sel.activityIds;
      }
    }

    const modeParam = c.req.query('mode');
    const mode: DeliveryMode =
      modeParam === 'immersive' || modeParam === 'recruiter'
        ? modeParam
        : (link.mode as DeliveryMode);

    const origin = new URL(c.req.url).origin;
    const html = renderPortfolioHtml({
      profile: bundle.profileDoc,
      portfolio: bundle.portfolioDoc,
      canonicalUrl: `${origin}/s/${rawToken}`,
      mode,
      ogImageUrl: `${origin}/p/${port.subdomain}/og.svg`,
      sceneScriptUrl: mode === 'immersive' ? '/sf-scene/sf-scene.js' : undefined,
      cinematicScriptUrl:
        mode === 'immersive' && bundle.portfolioDoc.templateKey === 'cinematic'
          ? '/sf-scene/sf-cinematic.js'
          : undefined,
      gameScriptUrl: '/sf-scene/sf-game.js',
      worldScriptUrl: mode === 'immersive' ? '/sf-scene/worlds/sf-worlds.js' : undefined,
      liveScriptUrl: '/sf-scene/sf-live.js',
      livePortfolioId: bundle.portfolioId,
      liveSubdomain: port.subdomain,
      fontBaseUrl: '/sf-fonts',
      analyticsEndpoint: `/api/analytics/collect/${bundle.portfolioId}`,
      shareToken: rawToken,
      tailoredLabel,
      highlightedProjectIds,
      highlightedActivityIds,
      reportEndpoint: '/api/public/reports',
      reportSubdomain: port.subdomain,
    });
    applySecurityHeaders(c);
    return c.html(html);
  }

  router.get('/s/:token', (c) => handleShareRequest(c));
  router.post('/s/:token', async (c) => {
    const form = await c.req.formData().catch(() => null);
    const pw = form?.get('password');
    return handleShareRequest(c, typeof pw === 'string' ? pw : undefined);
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
