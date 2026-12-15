import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { eq } from 'drizzle-orm';
import type { DatabaseContext } from './db/client.js';
import { systemMeta } from './db/schema.js';
import type { StorageAdapter } from './storage/adapter.js';
import { SCHEMA_VERSION } from '@signalfolio/schema';

export interface AppDeps {
  dbCtx: DatabaseContext;
  storage: StorageAdapter;
}

export function createApp({ dbCtx, storage }: AppDeps): Hono {
  const app = new Hono();

  app.use(
    '/api/*',
    cors({
      origin: (origin) => origin || 'http://localhost:5173',
      credentials: true,
    }),
  );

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

  return app;
}
