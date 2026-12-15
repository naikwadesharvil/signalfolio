import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import * as schema from './schema.js';
import { MIGRATION_SQL } from './migrations.js';

export type DbInstance = ReturnType<typeof drizzle<typeof schema>>;

export interface DatabaseContext {
  client: PGlite;
  db: DbInstance;
  close: () => Promise<void>;
}

export async function createDatabase(dataDir?: string): Promise<DatabaseContext> {
  if (dataDir && dataDir !== ':memory:') {
    fs.mkdirSync(path.resolve(dataDir), { recursive: true });
  }
  const client = dataDir === ':memory:' ? new PGlite() : new PGlite(dataDir);
  await client.waitReady;
  await client.exec(MIGRATION_SQL);
  const db = drizzle(client, { schema });
  return {
    client,
    db,
    close: async () => {
      await client.close();
    },
  };
}
