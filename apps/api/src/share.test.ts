import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from './db/client.js';
import { ensureSeeded } from './db/seed.js';
import { LocalStorageAdapter } from './storage/adapter.js';
import { createApp } from './app.js';

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  if (!raw) throw new Error('Missing set-cookie');
  return raw.split(';')[0]!;
}

describe('Phase A8 Share Links, Subdomains, and Pre-Publish Checklist', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('creates hashed share links, enforces password protection, and supports revocation', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a8-'));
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

    // Reserved subdomain rejected
    const reservedRes = await app.request(`/api/portfolios/${portId}/subdomain`, {
      method: 'PUT',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ subdomain: 'admin' }),
    });
    expect(reservedRes.status).toBe(400);

    // Pre-publish checklist
    const preRes = await app.request(`/api/portfolios/${portId}/prepublish`, {
      headers: { cookie },
    });
    expect(preRes.status).toBe(200);
    const preJson = (await preRes.json()) as { readyToPublish: boolean };
    expect(preJson.readyToPublish).toBe(true);

    // Create password-protected share link
    const createRes = await app.request(`/api/portfolios/${portId}/share-links`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        label: 'Northwind Staff Eng',
        mode: 'recruiter',
        password: 'secret-pass',
        expiresInDays: 14,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      shareLink: { id: string; hasPassword: boolean };
      token: string;
      sharePath: string;
    };
    expect(created.shareLink.hasPassword).toBe(true);

    // GET /s/:token asks for password
    const gateRes = await app.request(created.sharePath);
    expect(gateRes.status).toBe(200);
    expect(await gateRes.text()).toContain('Unlock portfolio');

    // Wrong password -> 401
    const wrongForm = new FormData();
    wrongForm.append('password', 'wrong');
    const wrongRes = await app.request(created.sharePath, { method: 'POST', body: wrongForm });
    expect(wrongRes.status).toBe(401);

    // Correct password -> 200 portfolio HTML
    const okForm = new FormData();
    okForm.append('password', 'secret-pass');
    const okRes = await app.request(created.sharePath, { method: 'POST', body: okForm });
    expect(okRes.status).toBe(200);
    expect(await okRes.text()).toContain('Jordan Vance');

    // Revoke link -> 410 Gone
    const revRes = await app.request(`/api/share-links/${created.shareLink.id}/revoke`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(revRes.status).toBe(200);

    const afterRevoke = await app.request(created.sharePath);
    expect(afterRevoke.status).toBe(410);

    await dbCtx.close();
  });
});
