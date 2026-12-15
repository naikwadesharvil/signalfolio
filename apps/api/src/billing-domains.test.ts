import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { createDatabase } from './db/client.js';
import { ensureSeeded } from './db/seed.js';
import { LocalStorageAdapter } from './storage/adapter.js';

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  if (!raw) throw new Error('Missing set-cookie');
  return raw.split(';')[0]!;
}

describe('Phase B11 Local Stubs — Pro Plan Gating, Billing, & Custom Domains', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('enforces Free tier limits, unlocks Pro via fake checkout stub, and runs simulated DNS checks without claiming verified', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-b11-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const app = createApp({ dbCtx, storage: new LocalStorageAdapter(tmpDir) });

    async function registerUser(email: string, name: string) {
      const res = await app.request('/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password: 'Password123!', name }),
      });
      return extractCookie(res);
    }

    const cookieA = await registerUser('free-user@example.local', 'Free User');
    const cookieB = await registerUser('other-user@example.local', 'Other User');

    // Free user starts with 1 portfolio; creating Gallery template is gated (403)
    const galleryBlocked = await app.request('/api/portfolios', {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Blocked Gallery',
        subdomain: 'blocked-gallery',
        templateKey: 'gallery',
      }),
    });
    expect(galleryBlocked.status).toBe(403);

    // Custom domain stub gated on Free plan (403)
    const ovRes = await app.request('/api/overview', { headers: { cookie: cookieA } });
    const ov = (await ovRes.json()) as { portfolios: Array<{ id: string }> };
    const portId = ov.portfolios[0]!.id;

    const domainBlocked = await app.request('/api/domains', {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ portfolioId: portId, hostname: 'free.example.invalid' }),
    });
    expect(domainBlocked.status).toBe(403);

    // Simulate payment failure -> 402
    const failedPay = await app.request('/api/billing/checkout-stub', {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ targetPlan: 'pro', simulateFailure: true }),
    });
    expect(failedPay.status).toBe(402);

    // Simulate successful Pro upgrade via fake checkout stub
    const upgraded = await app.request('/api/billing/checkout-stub', {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ targetPlan: 'pro' }),
    });
    expect(upgraded.status).toBe(200);
    const upJson = (await upgraded.json()) as { isStub: boolean; plan: string };
    expect(upJson.isStub).toBe(true);
    expect(upJson.plan).toBe('pro');

    // Pro unlocks Gallery template
    const galleryOk = await app.request('/api/portfolios', {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Pro Gallery',
        subdomain: 'pro-gallery-demo',
        templateKey: 'gallery',
      }),
    });
    expect(galleryOk.status).toBe(201);

    // Pro unlocks Custom Domain stub & simulated DNS check
    const domCreate = await app.request('/api/domains', {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ portfolioId: portId, hostname: 'pro.example.invalid' }),
    });
    expect(domCreate.status).toBe(201);
    const domJson = (await domCreate.json()) as { domain: { id: string; status: string } };
    expect(domJson.domain.status).toBe('pending');

    const checkRes = await app.request(`/api/domains/${domJson.domain.id}/check-stub`, {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ simulateTxtPresent: true }),
    });
    expect(checkRes.status).toBe(200);
    const checkJson = (await checkRes.json()) as {
      isStub: boolean;
      domain: { status: string };
      message: string;
    };
    expect(checkJson.isStub).toBe(true);
    expect(checkJson.domain.status).toBe('stub_passed');
    expect(checkJson.domain.status).not.toBe('verified');

    // Cross-user isolation
    const crossCheck = await app.request(`/api/domains/${domJson.domain.id}/check-stub`, {
      method: 'POST',
      headers: { cookie: cookieB, 'content-type': 'application/json' },
      body: JSON.stringify({ simulateTxtPresent: true }),
    });
    expect(crossCheck.status).toBe(404);
  });
});
