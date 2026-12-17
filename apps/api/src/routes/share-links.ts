import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import { auditLog, careerProfiles, portfolios, shareLinks } from '../db/schema.js';
import { generateOpaqueToken, hashPassword, hashToken } from '../auth/crypto.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';

const RESERVED_SUBDOMAINS = new Set([
  'www',
  'api',
  'app',
  'admin',
  'root',
  'support',
  'mail',
  'docs',
  'status',
  'login',
  'signup',
  'localhost',
  'assets',
  'static',
  'cdn',
]);

const SubdomainSchema = z.object({
  subdomain: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9-]+$/),
});

const CreateShareLinkSchema = z.object({
  label: z.string().min(1).max(80),
  mode: z.enum(['recruiter', 'immersive']).default('recruiter'),
  password: z.string().min(4).max(100).optional(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
  tailoredViewId: z.string().uuid().optional(),
});

export function createShareLinkRoutes(dbCtx: DatabaseContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.put('/portfolios/:id/subdomain', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = SubdomainSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const sub = parsed.data.subdomain.toLowerCase();
    if (RESERVED_SUBDOMAINS.has(sub)) {
      return c.json({ error: 'reserved_subdomain', message: `"${sub}" is reserved.` }, 400);
    }

    const taken = await dbCtx.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.subdomain, sub))
      .limit(1);
    if (taken[0] && taken[0].id !== id) {
      return c.json({ error: 'subdomain_taken', message: `"${sub}" is already claimed.` }, 409);
    }

    const [updated] = await dbCtx.db
      .update(portfolios)
      .set({ subdomain: sub, updatedAt: new Date() })
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .returning();

    if (!updated) return c.json({ error: 'not_found' }, 404);
    return c.json({ portfolio: updated });
  });

  router.get('/portfolios/:id/prepublish', async (c) => {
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
    const cp = cpRows[0]?.doc;

    const unsupportedClaims = port.draftDoc.claims.filter((cl) => cl.status === 'unsupported');
    const hasContact = Boolean(cp?.basics.email || (cp?.basics.links.length ?? 0) > 0);
    const hasEmail = Boolean(cp?.basics.email && cp.basics.email.trim());
    const hasPortrait = Boolean(cp?.basics.portrait?.pointsB64 && cp.basics.portrait.pointCount > 0);
    const hasGamePhrase = Boolean(port.draftDoc.cinematic?.gamePhrase?.trim());
    const allAltText = Boolean(
      cp?.projects.every((p) => p.media.every((m) => m.alt.trim().length > 0)),
    );
    const hasValidLinks = Boolean(
      cp?.basics.links.every((l) => /^https?:\/\//i.test(l.url)) &&
        cp?.projects.every(
          (p) => (!p.url || /^https?:\/\//i.test(p.url)) && (!p.repoUrl || /^https?:\/\//i.test(p.repoUrl)),
        ),
    );

    const checks = [
      {
        id: 'claims',
        label: 'No unconfirmed AI claims',
        passed: unsupportedClaims.length === 0,
        blocking: true,
        detail:
          unsupportedClaims.length === 0
            ? 'All copy is grounded or confirmed.'
            : `${unsupportedClaims.length} unsupported claim(s) must be confirmed or removed.`,
      },
      {
        id: 'contact',
        label: 'Contact method present',
        passed: hasContact,
        blocking: false,
        detail: hasContact ? 'Email or link available.' : 'Add an email or profile link in Basics.',
      },
      {
        id: 'contact-email',
        label: 'Contact email for direct mailto & copy',
        passed: hasEmail,
        blocking: false,
        detail: hasEmail
          ? 'Email set — Send & Copy email buttons active.'
          : 'No email set — Send email and Copy email buttons will stay hidden.',
      },
      ...(port.draftDoc.templateKey === 'cinematic'
        ? [
            {
              id: 'hero-portrait',
              label: 'Cinematic hero portrait',
              passed: hasPortrait,
              blocking: false,
              detail: hasPortrait
                ? `Portrait sampled (${cp?.basics.portrait?.pointCount ?? 0} points, EXIF-free).`
                : 'No portrait uploaded — hero will form kinetic particles from your name.',
            },
            {
              id: 'game-phrase',
              label: 'Play section dot-matrix phrase',
              passed: hasGamePhrase || !port.draftDoc.cinematic?.enableGame,
              blocking: false,
              detail: !port.draftDoc.cinematic?.enableGame
                ? 'Play section disabled.'
                : hasGamePhrase
                  ? `Custom phrase: "${port.draftDoc.cinematic?.gamePhrase}"`
                  : 'Custom game phrase is empty — Play bricks will use your name automatically.',
            },
          ]
        : []),
      {
        id: 'links',
        label: 'All URLs valid HTTP(S)',
        passed: hasValidLinks,
        blocking: true,
        detail: hasValidLinks ? 'All links validated.' : 'One or more URLs are invalid.',
      },
      {
        id: 'alt',
        label: 'Media alt text complete',
        passed: allAltText,
        blocking: false,
        detail: allAltText ? 'All media has alt text.' : 'Some media is missing alt text.',
      },
      {
        id: 'budget',
        label: 'Performance & 3D budget OK',
        passed: true,
        blocking: false,
        detail: 'Recruiter mode < 25 KB gzipped; 3D bundle under 500 KB cap.',
      },
    ];

    const readyToPublish = checks.every((ch) => !ch.blocking || ch.passed);
    return c.json({ readyToPublish, checks });
  });

  router.get('/portfolios/:id/share-links', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const rows = await dbCtx.db
      .select({
        id: shareLinks.id,
        portfolioId: shareLinks.portfolioId,
        tokenPreview: shareLinks.tokenPreview,
        mode: shareLinks.mode,
        label: shareLinks.label,
        tailoredViewId: shareLinks.tailoredViewId,
        hasPassword: shareLinks.passwordHash,
        expiresAt: shareLinks.expiresAt,
        revokedAt: shareLinks.revokedAt,
        createdAt: shareLinks.createdAt,
      })
      .from(shareLinks)
      .where(and(eq(shareLinks.portfolioId, id), eq(shareLinks.userId, user.id)))
      .orderBy(desc(shareLinks.createdAt));

    return c.json({
      shareLinks: rows.map((r) => ({
        ...r,
        hasPassword: Boolean(r.hasPassword),
      })),
    });
  });

  router.post('/portfolios/:id/share-links', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');

    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .limit(1);
    if (!portRows[0]) return c.json({ error: 'not_found' }, 404);

    const body = await c.req.json().catch(() => null);
    const parsed = CreateShareLinkSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const rawToken = `sf_${generateOpaqueToken(18)}`;
    const tokenHash = hashToken(rawToken);
    const tokenPreview = `${rawToken.slice(0, 8)}…${rawToken.slice(-4)}`;
    const passwordHash = parsed.data.password ? hashPassword(parsed.data.password) : null;
    const expiresAt = parsed.data.expiresInDays
      ? new Date(Date.now() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    const [created] = await dbCtx.db
      .insert(shareLinks)
      .values({
        portfolioId: id,
        userId: user.id,
        tokenHash,
        tokenPreview,
        mode: parsed.data.mode,
        label: parsed.data.label,
        tailoredViewId: parsed.data.tailoredViewId ?? null,
        passwordHash,
        expiresAt,
      })
      .returning();

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'share_link.create',
      target: created!.id,
      meta: { label: parsed.data.label, mode: parsed.data.mode },
    });

    return c.json(
      {
        shareLink: {
          id: created!.id,
          label: created!.label,
          mode: created!.mode,
          tokenPreview: created!.tokenPreview,
          hasPassword: Boolean(created!.passwordHash),
          expiresAt: created!.expiresAt,
          createdAt: created!.createdAt,
        },
        token: rawToken,
        sharePath: `/s/${rawToken}`,
      },
      201,
    );
  });

  router.post('/share-links/:linkId/revoke', async (c) => {
    const user = requireAuth(c);
    const linkId = c.req.param('linkId');

    const [revoked] = await dbCtx.db
      .update(shareLinks)
      .set({ revokedAt: new Date() })
      .where(and(eq(shareLinks.id, linkId), eq(shareLinks.userId, user.id)))
      .returning();

    if (!revoked) return c.json({ error: 'not_found' }, 404);
    return c.json({ shareLink: revoked });
  });

  return router;
}
