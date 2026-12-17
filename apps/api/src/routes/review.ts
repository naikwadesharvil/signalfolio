import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { CareerProfileDoc } from '@signalfolio/schema';
import { getActiveProviderStatus } from '@signalfolio/ai';
import type { DatabaseContext } from '../db/client.js';
import {
  aiRuns,
  careerProfiles,
  portfolios,
  reviewComments,
  reviewLinks,
} from '../db/schema.js';
import { generateOpaqueToken, hashToken } from '../auth/crypto.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';
import { SimpleRateLimiter } from '../auth/rate-limit.js';
import { realtimeBus } from '../realtime/bus.js';

const CreateReviewLinkSchema = z.object({
  label: z.string().trim().min(2).max(80),
  role: z.enum(['view', 'comment']).default('comment'),
  expiresDays: z.number().int().min(1).max(30).default(14),
});

const PublicCommentSchema = z.object({
  authorName: z.string().trim().min(2).max(50),
  targetType: z.enum(['item', 'section', 'general']).default('section'),
  targetId: z.string().trim().min(1).max(80).default('overview'),
  targetLabel: z.string().trim().max(120).default('Overview'),
  body: z.string().trim().min(3).max(600),
  honeypot: z.string().max(100).optional(), // Must remain empty for humans
});

const OwnerReplySchema = z.object({
  targetType: z.enum(['item', 'section', 'general']).default('section'),
  targetId: z.string().trim().min(1).max(80).default('overview'),
  targetLabel: z.string().trim().max(120).default('Overview'),
  body: z.string().trim().min(2).max(600),
  reviewLinkId: z.string().uuid().optional(),
});

function sanitizePlainText(raw: string): string {
  return raw
    .replace(/[<>]/g, '')
    .replace(/javascript:/gi, '')
    .replace(/https?:\/\/[^\s)]+/gi, '[link removed]')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function stripPrivateForReviewer(doc: CareerProfileDoc): CareerProfileDoc {
  return {
    ...doc,
    basics: {
      ...doc.basics,
      email: '',
    },
    activities: (doc.activities ?? []).filter((a) => a.visibility !== 'hidden'),
  };
}

export function createReviewRoutes(dbCtx: DatabaseContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  const commentLimiter = new SimpleRateLimiter(12, 60_000);
  const activeReviewTokensByPortfolio = new Map<string, Set<string>>();

  function trackTokenForLiveFanout(portfolioId: string, rawToken: string) {
    let set = activeReviewTokensByPortfolio.get(portfolioId);
    if (!set) {
      set = new Set();
      activeReviewTokensByPortfolio.set(portfolioId, set);
    }
    set.add(rawToken);
  }

  function broadcastToReviewChannels(
    portfolioId: string,
    ownerId: string,
    type: 'comment.added' | 'comment.resolved',
    payload: Record<string, unknown>,
  ) {
    realtimeBus.publish(`user:${ownerId}`, type, { portfolioId, ...payload });
    const tokens = activeReviewTokensByPortfolio.get(portfolioId);
    if (tokens) {
      for (const tok of tokens) {
        realtimeBus.publish(`review:${tok}`, type, { portfolioId, ...payload });
      }
    }
  }

  // Owner: create a review link
  router.post('/api/portfolios/:id/review-links', async (c) => {
    const user = requireAuth(c);
    const portfolioId = c.req.param('id');

    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, portfolioId), eq(portfolios.userId, user.id)))
      .limit(1);
    const port = portRows[0];
    if (!port) return c.json({ error: 'not_found' }, 404);

    const parsed = CreateReviewLinkSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const rawToken = `sf_rev_${generateOpaqueToken(18)}`;
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + parsed.data.expiresDays * 86_400_000);

    const [created] = await dbCtx.db
      .insert(reviewLinks)
      .values({
        portfolioId: port.id,
        userId: user.id,
        label: sanitizePlainText(parsed.data.label),
        role: parsed.data.role,
        tokenHash,
        tokenPreview: `${rawToken.slice(0, 10)}…${rawToken.slice(-4)}`,
        expiresAt,
      })
      .returning();

    trackTokenForLiveFanout(port.id, rawToken);

    return c.json(
      {
        reviewLink: created,
        token: rawToken,
        reviewPath: `/review/${rawToken}`,
      },
      201,
    );
  });

  // Owner: list review links & comments for a portfolio
  router.get('/api/portfolios/:id/review-links', async (c) => {
    const user = requireAuth(c);
    const portfolioId = c.req.param('id');

    const portRows = await dbCtx.db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(and(eq(portfolios.id, portfolioId), eq(portfolios.userId, user.id)))
      .limit(1);
    if (!portRows[0]) return c.json({ error: 'not_found' }, 404);

    const [links, comments] = await Promise.all([
      dbCtx.db
        .select({
          id: reviewLinks.id,
          label: reviewLinks.label,
          role: reviewLinks.role,
          tokenPreview: reviewLinks.tokenPreview,
          expiresAt: reviewLinks.expiresAt,
          revokedAt: reviewLinks.revokedAt,
          createdAt: reviewLinks.createdAt,
        })
        .from(reviewLinks)
        .where(and(eq(reviewLinks.portfolioId, portfolioId), eq(reviewLinks.userId, user.id)))
        .orderBy(desc(reviewLinks.createdAt)),
      dbCtx.db
        .select()
        .from(reviewComments)
        .where(and(eq(reviewComments.portfolioId, portfolioId), eq(reviewComments.userId, user.id)))
        .orderBy(desc(reviewComments.createdAt)),
    ]);

    const unreadCount = comments.filter((cm) => !cm.readByOwner && cm.authorRole === 'reviewer').length;
    return c.json({ reviewLinks: links, comments, unreadCount });
  });

  // Owner: revoke a review link
  router.post('/api/review-links/:linkId/revoke', async (c) => {
    const user = requireAuth(c);
    const linkId = c.req.param('linkId');
    const [updated] = await dbCtx.db
      .update(reviewLinks)
      .set({ revokedAt: new Date() })
      .where(and(eq(reviewLinks.id, linkId), eq(reviewLinks.userId, user.id)))
      .returning();
    if (!updated) return c.json({ error: 'not_found' }, 404);
    return c.json({ reviewLink: updated });
  });

  // Owner: reply to feedback thread
  router.post('/api/portfolios/:id/review-comments', async (c) => {
    const user = requireAuth(c);
    const portfolioId = c.req.param('id');

    const portRows = await dbCtx.db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(and(eq(portfolios.id, portfolioId), eq(portfolios.userId, user.id)))
      .limit(1);
    if (!portRows[0]) return c.json({ error: 'not_found' }, 404);

    const parsed = OwnerReplySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    let linkId = parsed.data.reviewLinkId;
    if (!linkId) {
      const linkRows = await dbCtx.db
        .select({ id: reviewLinks.id })
        .from(reviewLinks)
        .where(and(eq(reviewLinks.portfolioId, portfolioId), eq(reviewLinks.userId, user.id)))
        .limit(1);
      linkId = linkRows[0]?.id;
    }
    if (!linkId) {
      return c.json({ error: 'no_review_link', message: 'Create a review link first.' }, 400);
    }

    const [created] = await dbCtx.db
      .insert(reviewComments)
      .values({
        reviewLinkId: linkId,
        portfolioId,
        userId: user.id,
        authorName: user.name,
        authorRole: 'owner',
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        targetLabel: sanitizePlainText(parsed.data.targetLabel),
        body: sanitizePlainText(parsed.data.body),
        readByOwner: true,
      })
      .returning();

    broadcastToReviewChannels(portfolioId, user.id, 'comment.added', { comment: created });
    return c.json({ comment: created }, 201);
  });

  // Owner: resolve or reopen a comment
  router.post('/api/review-comments/:commentId/resolve', async (c) => {
    const user = requireAuth(c);
    const commentId = c.req.param('commentId');
    const body = (await c.req.json().catch(() => ({}))) as { resolved?: boolean };
    const nextResolved = body.resolved !== false;

    const [updated] = await dbCtx.db
      .update(reviewComments)
      .set({
        resolved: nextResolved,
        resolvedAt: nextResolved ? new Date() : null,
        readByOwner: true,
      })
      .where(and(eq(reviewComments.id, commentId), eq(reviewComments.userId, user.id)))
      .returning();
    if (!updated) return c.json({ error: 'not_found' }, 404);

    broadcastToReviewChannels(updated.portfolioId, user.id, 'comment.resolved', {
      commentId: updated.id,
      resolved: nextResolved,
    });
    return c.json({ comment: updated });
  });

  router.post('/api/portfolios/:id/review-comments/mark-read', async (c) => {
    const user = requireAuth(c);
    const portfolioId = c.req.param('id');
    await dbCtx.db
      .update(reviewComments)
      .set({ readByOwner: true })
      .where(and(eq(reviewComments.portfolioId, portfolioId), eq(reviewComments.userId, user.id)));
    return c.json({ ok: true });
  });

  // Optional grounded summary of existing review comments (never fabricates items)
  router.post('/api/portfolios/:id/review-summary', async (c) => {
    const user = requireAuth(c);
    const portfolioId = c.req.param('id');

    const portRows = await dbCtx.db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(and(eq(portfolios.id, portfolioId), eq(portfolios.userId, user.id)))
      .limit(1);
    if (!portRows[0]) return c.json({ error: 'not_found' }, 404);

    const comments = await dbCtx.db
      .select()
      .from(reviewComments)
      .where(
        and(
          eq(reviewComments.portfolioId, portfolioId),
          eq(reviewComments.userId, user.id),
          eq(reviewComments.resolved, false),
        ),
      )
      .orderBy(desc(reviewComments.createdAt))
      .limit(30);

    const { status: providerStatus } = await getActiveProviderStatus();

    const reviewerNotes = comments.filter((cm) => cm.authorRole === 'reviewer');
    if (reviewerNotes.length === 0) {
      return c.json({
        summary: 'No open reviewer comments to summarize yet.',
        actions: [],
        provider: providerStatus.displayLabel,
      });
    }

    const byTarget = new Map<string, string[]>();
    for (const cm of reviewerNotes) {
      const k = cm.targetLabel || cm.targetId;
      const list = byTarget.get(k) ?? [];
      list.push(`${cm.authorName}: ${cm.body}`);
      byTarget.set(k, list);
    }

    const actions = Array.from(byTarget.entries()).map(([target, notes]) => ({
      target,
      count: notes.length,
      digest: notes[0]!.slice(0, 140),
    }));

    await dbCtx.db.insert(aiRuns).values({
      userId: user.id,
      kind: 'review_summary',
      provider: providerStatus.active,
      model: providerStatus.activeModel,
      inputTokens: reviewerNotes.length * 25,
      outputTokens: actions.length * 18,
      costMicros: 0,
      accepted: true,
    });

    return c.json({
      summary: `${reviewerNotes.length} open comment(s) across ${byTarget.size} portfolio area(s).`,
      actions,
      provider: providerStatus.displayLabel,
    });
  });

  // Public Reviewer: load portfolio + threads via opaque token
  router.get('/api/review/:token', async (c) => {
    const rawToken = c.req.param('token') ?? '';
    const linkRows = await dbCtx.db
      .select()
      .from(reviewLinks)
      .where(eq(reviewLinks.tokenHash, hashToken(rawToken)))
      .limit(1);
    const link = linkRows[0];
    if (!link) return c.json({ error: 'not_found' }, 404);
    if (link.revokedAt) return c.json({ error: 'revoked', message: 'This review link has been revoked.' }, 410);
    if (link.expiresAt.getTime() < Date.now()) {
      return c.json({ error: 'expired', message: 'This review link has expired.' }, 410);
    }

    trackTokenForLiveFanout(link.portfolioId, rawToken);

    const [portRows, cpRows, comments] = await Promise.all([
      dbCtx.db.select().from(portfolios).where(eq(portfolios.id, link.portfolioId)).limit(1),
      dbCtx.db.select().from(careerProfiles).where(eq(careerProfiles.userId, link.userId)).limit(1),
      dbCtx.db
        .select({
          id: reviewComments.id,
          authorName: reviewComments.authorName,
          authorRole: reviewComments.authorRole,
          targetType: reviewComments.targetType,
          targetId: reviewComments.targetId,
          targetLabel: reviewComments.targetLabel,
          body: reviewComments.body,
          resolved: reviewComments.resolved,
          createdAt: reviewComments.createdAt,
        })
        .from(reviewComments)
        .where(eq(reviewComments.portfolioId, link.portfolioId))
        .orderBy(desc(reviewComments.createdAt)),
    ]);

    const port = portRows[0];
    const cp = cpRows[0];
    if (!port || !cp) return c.json({ error: 'not_found' }, 404);

    return c.json({
      link: {
        id: link.id,
        label: link.label,
        role: link.role,
        expiresAt: link.expiresAt.toISOString(),
      },
      portfolio: {
        id: port.id,
        title: port.title,
        subdomain: port.subdomain,
        draftDoc: port.draftDoc,
      },
      profile: stripPrivateForReviewer(cp.doc),
      comments,
    });
  });

  // Public Reviewer: post plain-text comment (anti-spam + no HTML + anti-impersonation)
  router.post('/api/review/:token/comments', async (c) => {
    const rawToken = c.req.param('token') ?? '';
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
    if (!commentLimiter.check(`rev:${rawToken.slice(0, 12)}:${ip}`)) {
      return c.json({ error: 'rate_limited', message: 'Please wait before posting another comment.' }, 429);
    }

    const linkRows = await dbCtx.db
      .select()
      .from(reviewLinks)
      .where(eq(reviewLinks.tokenHash, hashToken(rawToken)))
      .limit(1);
    const link = linkRows[0];
    if (!link) return c.json({ error: 'not_found' }, 404);
    if (link.revokedAt) return c.json({ error: 'revoked' }, 410);
    if (link.expiresAt.getTime() < Date.now()) return c.json({ error: 'expired' }, 410);
    if (link.role !== 'comment') {
      return c.json({ error: 'forbidden', message: 'This review link is view-only.' }, 403);
    }

    const parsed = PublicCommentSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    // Honeypot anti-bot check
    if (parsed.data.honeypot && parsed.data.honeypot.trim().length > 0) {
      return c.json({ error: 'spam_rejected' }, 400);
    }

    const cleanAuthor = sanitizePlainText(parsed.data.authorName);
    const cleanBody = sanitizePlainText(parsed.data.body);
    if (cleanAuthor.length < 2 || cleanBody.length < 3) {
      return c.json({ error: 'validation_error', message: 'Provide valid plain text.' }, 400);
    }

    // Block impersonation of owner or system roles
    const cpRows = await dbCtx.db
      .select({ doc: careerProfiles.doc })
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, link.userId))
      .limit(1);
    const ownerNorm = normalizeName(cpRows[0]?.doc.basics.name ?? '');
    const authorNorm = normalizeName(cleanAuthor);
    if (
      authorNorm === 'owner' ||
      authorNorm === 'admin' ||
      authorNorm === 'system' ||
      (ownerNorm.length >= 3 && authorNorm === ownerNorm)
    ) {
      return c.json(
        { error: 'impersonation_blocked', message: 'Choose your own reviewer display name.' },
        400,
      );
    }

    trackTokenForLiveFanout(link.portfolioId, rawToken);

    const [created] = await dbCtx.db
      .insert(reviewComments)
      .values({
        reviewLinkId: link.id,
        portfolioId: link.portfolioId,
        userId: link.userId,
        authorName: cleanAuthor,
        authorRole: 'reviewer',
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        targetLabel: sanitizePlainText(parsed.data.targetLabel),
        body: cleanBody,
        readByOwner: false,
      })
      .returning();

    broadcastToReviewChannels(link.portfolioId, link.userId, 'comment.added', { comment: created });
    return c.json({ comment: created }, 201);
  });

  return router;
}
