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
  if (!raw) throw new Error('Missing set-cookie header');
  const first = raw.split(';')[0];
  if (!first) throw new Error('Invalid set-cookie header');
  return first;
}

describe('Phase A1 Auth, Seed, and Multi-Tenant Isolation', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('registers two users and blocks cross-user portfolio access', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a1-iso-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    // Unauthenticated access blocked
    const unauthRes = await app.request('/api/portfolios');
    expect(unauthRes.status).toBe(401);

    // Register User A
    const regA = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'user-a@example.invalid',
        password: 'Password123!',
        name: 'User Alpha',
        intakeRole: 'developer',
      }),
    });
    expect(regA.status).toBe(201);
    const cookieA = extractCookie(regA);

    // Register User B
    const regB = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'user-b@example.invalid',
        password: 'Password123!',
        name: 'User Beta',
        intakeRole: 'designer',
      }),
    });
    expect(regB.status).toBe(201);
    const cookieB = extractCookie(regB);

    // User B lists their portfolios
    const listB = await app.request('/api/portfolios', {
      headers: { cookie: cookieB },
    });
    expect(listB.status).toBe(200);
    const bData = (await listB.json()) as { portfolios: Array<{ id: string; title: string }> };
    expect(bData.portfolios.length).toBe(1);
    const bPortfolioId = bData.portfolios[0]!.id;

    // User A tries to read User B's portfolio -> 404
    const crossRead = await app.request(`/api/portfolios/${bPortfolioId}`, {
      headers: { cookie: cookieA },
    });
    expect(crossRead.status).toBe(404);

    // User A tries to overwrite User B's portfolio -> 404
    const crossWrite = await app.request(`/api/portfolios/${bPortfolioId}`, {
      method: 'PUT',
      headers: {
        cookie: cookieA,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Hijacked',
        templateKey: 'constellation',
      }),
    });
    expect(crossWrite.status).toBe(404);

    // User A tries to delete User B's portfolio -> 404
    const crossDelete = await app.request(`/api/portfolios/${bPortfolioId}`, {
      method: 'DELETE',
      headers: { cookie: cookieA },
    });
    expect(crossDelete.status).toBe(404);

    // User B still owns and can read their portfolio
    const verifyB = await app.request(`/api/portfolios/${bPortfolioId}`, {
      headers: { cookie: cookieB },
    });
    expect(verifyB.status).toBe(200);

    await dbCtx.close();
  });

  it('supports one-click Demo login and graceful unconfigured GitHub OAuth', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a1-demo-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const demoRes = await app.request('/api/auth/demo', { method: 'POST' });
    expect(demoRes.status).toBe(200);
    const demoCookie = extractCookie(demoRes);
    const demoJson = (await demoRes.json()) as { user: { email: string; isDemo: boolean } };
    expect(demoJson.user.email).toBe('demo@signalfolio.local');
    expect(demoJson.user.isDemo).toBe(true);

    const profileRes = await app.request('/api/career-profile', {
      headers: { cookie: demoCookie },
    });
    expect(profileRes.status).toBe(200);
    const profJson = (await profileRes.json()) as {
      careerProfile: { doc: { basics: { name: string } } };
    };
    expect(profJson.careerProfile.doc.basics.name).toBe('Jordan Vance');

    const ghRes = await app.request('/api/auth/github');
    expect(ghRes.status).toBe(501);

    await dbCtx.close();
  });
});
