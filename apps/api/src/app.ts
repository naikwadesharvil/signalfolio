import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { eq } from 'drizzle-orm';
import type { DatabaseContext } from './db/client.js';
import { systemMeta } from './db/schema.js';
import type { StorageAdapter } from './storage/adapter.js';
import { SCHEMA_VERSION } from '@signalfolio/schema';
import {
  AdminRequiredError,
  AuthRequiredError,
  SuspendedUserError,
  createSessionMiddleware,
  type AppEnv,
} from './auth/middleware.js';
import { createAuthRoutes } from './auth/routes.js';
import { createProtectedRoutes } from './routes/protected.js';
import { createImportRoutes } from './import/routes.js';
import { createPublicPortfolioRoutes } from './routes/public-portfolio.js';
import { createAiRoutes } from './ai/routes.js';
import { createShareLinkRoutes } from './routes/share-links.js';
import { createAccountRoutes } from './routes/account.js';
import { createTailoredViewRoutes } from './routes/tailored-views.js';
import { createAnalyticsRoutes } from './routes/analytics.js';
import { createBillingDomainsRoutes } from './routes/billing-domains.js';
import { createAdminRoutes } from './routes/admin.js';
import { createPublicReportRoutes } from './routes/public-reports.js';
import { createEvidenceRoutes } from './routes/evidence.js';
import { createRealtimeRoutes } from './realtime/routes.js';
import { createReviewRoutes } from './routes/review.js';

export interface AppDeps {
  dbCtx: DatabaseContext;
  storage: StorageAdapter;
}

export function createApp({ dbCtx, storage }: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.onError((err, c) => {
    if (err instanceof AuthRequiredError) {
      return c.json({ error: 'unauthorized', message: err.message }, 401);
    }
    if (err instanceof SuspendedUserError) {
      return c.json({ error: 'account_suspended', message: err.message }, 403);
    }
    if (err instanceof AdminRequiredError) {
      return c.json({ error: 'forbidden', message: err.message }, 403);
    }
    console.error('Unhandled API error:', err);
    return c.json({ error: 'internal_error' }, 500);
  });

  app.use(
    '/api/*',
    cors({
      origin: (origin) => origin || 'http://localhost:5173',
      credentials: true,
    }),
  );

  app.use('/api/*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'SAMEORIGIN');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  });

  app.use('/api/*', createSessionMiddleware(dbCtx));

  app.get('/api/health', async (c) => {
    const rows = await dbCtx.db
      .select()
      .from(systemMeta)
      .where(eq(systemMeta.key, 'seed_version'));

    await storage.put('health/ping.txt', 'ok', { contentType: 'text/plain' });
    const pingExists = await storage.exists('health/ping.txt');

    return c.json({
      ok: true,
      service: 'signalfolio-api',
      schemaVersion: SCHEMA_VERSION,
      db: {
        engine: 'pglite',
        seedVersion: rows[0]?.value ?? 'unseeded',
      },
      storage: {
        adapter: 'local-fs',
        writable: pingExists,
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.route('/api/auth', createAuthRoutes(dbCtx));
  app.route('/api/import', createImportRoutes(dbCtx, storage));
  app.route('/api/ai', createAiRoutes(dbCtx));
  app.route('/api/analytics', createAnalyticsRoutes(dbCtx));
  app.route('/api/account', createAccountRoutes(dbCtx, storage));
  app.route('/api/admin', createAdminRoutes(dbCtx));
  app.route('/api/realtime', createRealtimeRoutes(dbCtx));
  app.route('/api/public', createPublicReportRoutes(dbCtx));
  app.route('/', createEvidenceRoutes(dbCtx, storage));
  app.route('/', createReviewRoutes(dbCtx));
  app.route('/api', createShareLinkRoutes(dbCtx));
  app.route('/api', createTailoredViewRoutes(dbCtx));
  app.route('/api', createBillingDomainsRoutes(dbCtx));
  app.route('/api', createProtectedRoutes(dbCtx, storage));
  app.route('/', createPublicPortfolioRoutes(dbCtx, storage));

  return app;
}
