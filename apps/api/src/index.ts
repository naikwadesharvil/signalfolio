import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createDatabase } from './db/client.js';
import { systemMeta } from './db/schema.js';
import { LocalStorageAdapter } from './storage/adapter.js';
import { createApp } from './app.js';
import { eq } from 'drizzle-orm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../');

const port = Number(process.env.PORT ?? 3001);
const pgliteDir = process.env.PGLITE_DIR ?? path.join(repoRoot, '.data', 'pglite');
const storageDir = process.env.STORAGE_DIR ?? path.join(repoRoot, '.data', 'storage');

async function main() {
  const dbCtx = await createDatabase(pgliteDir);
  const existing = await dbCtx.db
    .select()
    .from(systemMeta)
    .where(eq(systemMeta.key, 'seed_version'));
  if (existing.length === 0) {
    await dbCtx.db.insert(systemMeta).values({ key: 'seed_version', value: 'phase-A0' });
  }

  const storage = new LocalStorageAdapter(storageDir);
  const app = createApp({ dbCtx, storage });

  serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, (info) => {
    console.log(`SignalFolio API listening on http://localhost:${info.port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start API server:', err);
  process.exit(1);
});
