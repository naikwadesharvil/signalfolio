import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from './db/client.js';
import { LocalStorageAdapter } from './storage/adapter.js';
import { createApp } from './app.js';

describe('Phase A0 API & Infrastructure', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('boots PGlite + LocalStorageAdapter and serves /api/health', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a0-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      db: { engine: string };
      storage: { writable: boolean };
    };
    expect(body.ok).toBe(true);
    expect(body.db.engine).toBe('pglite');
    expect(body.storage.writable).toBe(true);

    await dbCtx.close();
  });

  it('rejects path traversal in LocalStorageAdapter', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a0-sec-'));
    tmpDirs.push(tmpDir);
    const storage = new LocalStorageAdapter(tmpDir);
    await expect(storage.put('../escape.txt', 'bad')).rejects.toThrow(/Invalid storage key/);
  });
});
