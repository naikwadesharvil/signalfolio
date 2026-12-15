import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmptyCareerProfile } from '@signalfolio/schema';
import { exportResumePdfBuffer } from '@signalfolio/exporters';
import { createDatabase } from './db/client.js';
import { ensureSeeded } from './db/seed.js';
import { LocalStorageAdapter } from './storage/adapter.js';
import { createApp } from './app.js';

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  if (!raw) throw new Error('Missing set-cookie');
  return raw.split(';')[0]!;
}

describe('Phase A10 Hardening, Compliance & Concurrency', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('exports complete account archive and invalidates sessions on account deletion', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a10-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const reg = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'gdpr-user@example.invalid',
        password: 'Password123!',
        name: 'Clara Moreau',
      }),
    });
    const cookie = extractCookie(reg);

    // Check security headers
    const healthRes = await app.request('/api/health');
    expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(healthRes.headers.get('x-frame-options')).toBe('SAMEORIGIN');

    // Full export
    const expRes = await app.request('/api/account/export', { headers: { cookie } });
    expect(expRes.status).toBe(200);
    const expJson = (await expRes.json()) as {
      account: { email: string };
      jsonResume: { basics: { name: string } };
    };
    expect(expJson.account.email).toBe('gdpr-user@example.invalid');
    expect(expJson.jsonResume.basics.name).toBe('Clara Moreau');

    // Delete account
    const delRes = await app.request('/api/account', {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(delRes.status).toBe(200);

    // Session invalidated
    const afterRes = await app.request('/api/career-profile', { headers: { cookie } });
    expect(afterRes.status).toBe(401);

    await dbCtx.close();
  });

  it('handles concurrent publish and serialized PDF export safely', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a10-load-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const demoRes = await app.request('/api/auth/demo', { method: 'POST' });
    const cookie = extractCookie(demoRes);
    const listRes = await app.request('/api/portfolios', { headers: { cookie } });
    const listJson = (await listRes.json()) as { portfolios: Array<{ id: string }> };
    const portId = listJson.portfolios[0]!.id;

    const p1 = createEmptyCareerProfile('Concurrent One', 'one@example.invalid');
    const p2 = createEmptyCareerProfile('Concurrent Two', 'two@example.invalid');

    const [pubA, pubB, pdfA, pdfB] = await Promise.all([
      app.request(`/api/portfolios/${portId}/publish`, { method: 'POST', headers: { cookie } }),
      app.request(`/api/portfolios/${portId}/publish`, { method: 'POST', headers: { cookie } }),
      exportResumePdfBuffer(p1),
      exportResumePdfBuffer(p2),
    ]);

    expect(pubA.status).toBe(200);
    expect(pubB.status).toBe(200);
    expect(pdfA.byteLength).toBeGreaterThan(1000);
    expect(pdfB.byteLength).toBeGreaterThan(1000);

    await dbCtx.close();
  });
});
