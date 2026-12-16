import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import { portfolioReports, portfolios } from '../db/schema.js';
import type { AppEnv } from '../auth/middleware.js';
import { SimpleRateLimiter } from '../auth/rate-limit.js';

const SubmitReportSchema = z.object({
  subdomain: z.string().min(1).max(80),
  reason: z.enum(['spam', 'impersonation', 'offensive', 'other']),
  details: z.string().max(1000).optional().default(''),
});

export function createPublicReportRoutes(dbCtx: DatabaseContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  const limiter = new SimpleRateLimiter(20, 10 * 60 * 1000);

  router.post('/reports', async (c) => {
    const ip = c.req.header('x-forwarded-for') ?? 'local';
    const body = await c.req.json().catch(() => null);
    const parsed = SubmitReportSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const sub = parsed.data.subdomain.trim().toLowerCase();
    if (!limiter.check(`report:${ip}:${sub}`)) {
      return c.json(
        { error: 'rate_limited', message: 'Too many reports submitted. Please wait a few minutes.' },
        429,
      );
    }

    const portRows = await dbCtx.db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(eq(portfolios.subdomain, sub))
      .limit(1);
    const port = portRows[0];
    if (!port) {
      return c.json({ error: 'not_found', message: 'Portfolio not found.' }, 404);
    }

    const reporter = c.get('user');
    const [created] = await dbCtx.db
      .insert(portfolioReports)
      .values({
        portfolioId: port.id,
        reporterUserId: reporter?.id ?? null,
        reason: parsed.data.reason,
        details: parsed.data.details.trim(),
        status: 'open',
      })
      .returning({
        id: portfolioReports.id,
        status: portfolioReports.status,
        createdAt: portfolioReports.createdAt,
      });

    return c.json({ ok: true, report: created }, 201);
  });

  return router;
}
