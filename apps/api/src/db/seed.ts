import path from 'node:path';
import { eq } from 'drizzle-orm';
import { createDatabase } from './client.js';
import { systemMeta } from './schema.js';

export async function runSeed(pgliteDir?: string): Promise<void> {
  const dir = pgliteDir ?? process.env.PGLITE_DIR ?? path.resolve(process.cwd(), '../../.data/pglite');
  const ctx = await createDatabase(dir);
  try {
    const existing = await ctx.db
      .select()
      .from(systemMeta)
      .where(eq(systemMeta.key, 'seed_version'));
    if (existing.length === 0) {
      await ctx.db.insert(systemMeta).values({
        key: 'seed_version',
        value: 'phase-A0',
      });
    } else {
      await ctx.db
        .update(systemMeta)
        .set({ value: 'phase-A0', updatedAt: new Date() })
        .where(eq(systemMeta.key, 'seed_version'));
    }
    console.log('Seed completed (phase-A0).');
  } finally {
    await ctx.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('seed.ts')) {
  runSeed().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
