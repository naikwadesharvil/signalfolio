import crypto from 'node:crypto';
import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import { auditLog, domains, portfolios, profiles, subscriptions } from '../db/schema.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';

const HostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(4)
  .max(120)
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/, {
    message: 'Enter a valid domain hostname like portfolio.example.invalid',
  });

export function createBillingDomainsRoutes(dbCtx: DatabaseContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get('/billing/status', async (c) => {
    const user = requireAuth(c);
    const subRows = await dbCtx.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, user.id))
      .limit(1);

    const isPro = user.plan === 'pro';
    return c.json({
      isStub: true,
      stubNotice:
        'LOCAL STUB: Simulated payment provider & plan switcher. No real cards, charges, or Stripe calls occur.',
      plan: user.plan,
      subscription: subRows[0] ?? null,
      limits: {
        maxPortfolios: isPro ? null : 2,
        aiMonthlyCalls: isPro ? 250 : 25,
        proTemplates: isPro
          ? ['cinematic', 'constellation', 'path', 'gallery']
          : ['cinematic', 'constellation', 'path'],
        customDomainStubs: isPro,
      },
    });
  });

  router.post('/billing/checkout-stub', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.json().catch(() => null);
    const parsed = z
      .object({
        targetPlan: z.enum(['free', 'pro']),
        simulateFailure: z.boolean().optional(),
      })
      .safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    if (parsed.data.simulateFailure) {
      return c.json(
        {
          error: 'stub_payment_declined',
          message: 'Simulated card decline from local billing stub (no real charge attempted).',
        },
        402,
      );
    }

    await dbCtx.db
      .update(profiles)
      .set({ plan: parsed.data.targetPlan })
      .where(eq(profiles.userId, user.id));

    const existingSub = await dbCtx.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, user.id))
      .limit(1);

    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    let subscription;
    if (existingSub[0]) {
      const [updatedSub] = await dbCtx.db
        .update(subscriptions)
        .set({
          plan: parsed.data.targetPlan,
          status: parsed.data.targetPlan === 'pro' ? 'active_stub' : 'free_tier',
          currentPeriodEnd: periodEnd,
        })
        .where(eq(subscriptions.id, existingSub[0].id))
        .returning();
      subscription = updatedSub;
    } else {
      const [insertedSub] = await dbCtx.db
        .insert(subscriptions)
        .values({
          userId: user.id,
          plan: parsed.data.targetPlan,
          providerCustomerId: `stub_cust_${crypto.randomBytes(6).toString('hex')}`,
          status: parsed.data.targetPlan === 'pro' ? 'active_stub' : 'free_tier',
          currentPeriodEnd: periodEnd,
        })
        .returning();
      subscription = insertedSub;
    }

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'billing.checkout_stub',
      target: parsed.data.targetPlan,
      meta: { isStub: true, plan: parsed.data.targetPlan },
    });

    return c.json({
      isStub: true,
      plan: parsed.data.targetPlan,
      subscription,
      message: `Local billing stub switched plan to ${parsed.data.targetPlan.toUpperCase()}.`,
    });
  });

  router.get('/domains', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(domains)
      .where(eq(domains.userId, user.id))
      .orderBy(desc(domains.createdAt));

    return c.json({
      isStub: true,
      stubNotice:
        'LOCAL STUB: Simulated DNS checker for offline testing. Never performs live DNS resolution or issues real TLS.',
      domains: rows.map((row) => ({
        ...row,
        instructions: {
          cname: { host: row.hostname, value: 'cname.signalfolio.invalid' },
          txt: { host: `_signalfolio.${row.hostname}`, value: row.verificationToken },
        },
      })),
    });
  });

  router.post('/domains', async (c) => {
    const user = requireAuth(c);
    if (user.plan !== 'pro') {
      return c.json(
        {
          error: 'pro_plan_required',
          message: 'Custom domains require Pro plan (use the Billing local stub above to simulate Pro).',
        },
        403,
      );
    }

    const body = await c.req.json().catch(() => null);
    const parsed = z
      .object({
        portfolioId: z.string().uuid(),
        hostname: HostnameSchema,
      })
      .safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const portRows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, parsed.data.portfolioId), eq(portfolios.userId, user.id)))
      .limit(1);
    if (!portRows[0]) {
      return c.json({ error: 'not_found' }, 404);
    }

    const existingHost = await dbCtx.db
      .select()
      .from(domains)
      .where(eq(domains.hostname, parsed.data.hostname))
      .limit(1);
    if (existingHost.length > 0) {
      return c.json({ error: 'hostname_in_use', message: 'Hostname already registered.' }, 409);
    }

    const token = `sf-stub-txt-${crypto.randomBytes(8).toString('hex')}`;
    const [created] = await dbCtx.db
      .insert(domains)
      .values({
        portfolioId: parsed.data.portfolioId,
        userId: user.id,
        hostname: parsed.data.hostname,
        verificationToken: token,
        status: 'pending',
        tlsStatus: 'pending_stub',
      })
      .returning();

    return c.json(
      {
        isStub: true,
        domain: created,
        instructions: {
          cname: { host: created!.hostname, value: 'cname.signalfolio.invalid' },
          txt: { host: `_signalfolio.${created!.hostname}`, value: token },
        },
      },
      201,
    );
  });

  router.post('/domains/:id/check-stub', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        simulateTxtPresent: z.boolean().default(true),
      })
      .safeParse(body);
    const txtPresent = parsed.success ? parsed.data.simulateTxtPresent : true;

    const existing = await dbCtx.db
      .select()
      .from(domains)
      .where(and(eq(domains.id, id), eq(domains.userId, user.id)))
      .limit(1);
    if (!existing[0]) {
      return c.json({ error: 'not_found' }, 404);
    }

    const nextStatus = txtPresent ? 'stub_passed' : 'pending';
    const nextTls = txtPresent ? 'stub_active' : 'pending_stub';

    const [updated] = await dbCtx.db
      .update(domains)
      .set({ status: nextStatus, tlsStatus: nextTls })
      .where(and(eq(domains.id, id), eq(domains.userId, user.id)))
      .returning();

    return c.json({
      isStub: true,
      domain: updated,
      message: txtPresent
        ? 'Simulated DNS stub check passed (local demo only — live DNS is not queried).'
        : 'Simulated DNS stub check did not detect TXT record yet.',
    });
  });

  router.delete('/domains/:id', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const deleted = await dbCtx.db
      .delete(domains)
      .where(and(eq(domains.id, id), eq(domains.userId, user.id)))
      .returning();
    if (deleted.length === 0) {
      return c.json({ error: 'not_found' }, 404);
    }
    return c.json({ ok: true });
  });

  return router;
}
