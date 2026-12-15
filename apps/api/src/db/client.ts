import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import * as schema from './schema.js';

export type DbInstance = ReturnType<typeof drizzle<typeof schema>>;

export interface DatabaseContext {
  client: PGlite;
  db: DbInstance;
  close: () => Promise<void>;
}

const BASELINE_SQL = `
  CREATE TABLE IF NOT EXISTS system_meta (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key TEXT NOT NULL UNIQUE,
    value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

export async function createDatabase(dataDir?: string): Promise<DatabaseContext> {
  if (dataDir && dataDir !== ':memory:') {
    fs.mkdirSync(path.resolve(dataDir), { recursive: true });
  }
  const client = dataDir === ':memory:' ? new PGlite() : new PGlite(dataDir);
  await client.waitReady;
  await client.exec(BASELINE_SQL);
  const db = drizzle(client, { schema });
  return {
    client,
    db,
    close: async () => {
      await client.close();
    },
  };
}
