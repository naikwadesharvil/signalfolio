import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createDatabase } from './db/client.js';
import { ensureSeeded } from './db/seed.js';
import { LocalStorageAdapter } from './storage/adapter.js';
import { startEvidenceScheduler } from './lib/evidence-scheduler.js';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../');

const port = Number(process.env.PORT ?? 3001);
const pgliteDir = process.env.PGLITE_DIR ?? path.join(repoRoot, '.data', 'pglite');
const storageDir = process.env.STORAGE_DIR ?? path.join(repoRoot, '.data', 'storage');

async function main() {
  const dbCtx = await createDatabase(pgliteDir);
  await ensureSeeded(dbCtx);

  const storage = new LocalStorageAdapter(storageDir);
  const app = createApp({ dbCtx, storage });

  serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, (info) => {
    console.log(`SignalFolio API listening on http://localhost:${info.port}`);
  });
  startEvidenceScheduler(dbCtx);
}

main().catch((err) => {
  console.error('Failed to start API server:', err);
  process.exit(1);
});
