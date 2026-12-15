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

describe('Phase A7 Evidence-Bound AI, Quotas, and Claims Publish Gate', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('logs AI runs with cost metadata and blocks publish for unsupported claims until confirmed', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a7-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const demoRes = await app.request('/api/auth/demo', { method: 'POST' });
    const cookie = extractCookie(demoRes);

    // 1. Run AI bullet improver
    const impRes = await app.request('/api/ai/improve', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        text: 'worked on API latency reducing p95 by 35%',
        sourceContext: 'Northwind Telemetry',
      }),
    });
    expect(impRes.status).toBe(200);
    const impJson = (await impRes.json()) as {
      runId: string;
      result: { after: string; status: string };
    };
    expect(impJson.result.status).toBe('supported');

    // Mark accepted
    const accRes = await app.request('/api/ai/accept', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ runId: impJson.runId }),
    });
    expect(accRes.status).toBe(200);

    // Check status & logged run
    const statusRes = await app.request('/api/ai/status', { headers: { cookie } });
    const statusJson = (await statusRes.json()) as {
      quota: { used: number };
      recentRuns: Array<{ id: string; accepted: boolean }>;
    };
    expect(statusJson.quota.used).toBe(1);
    expect(statusJson.recentRuns[0]?.accepted).toBe(true);

    // 2. Add an unsupported claim to portfolio draft -> Publish must block (400)
    const listRes = await app.request('/api/portfolios', { headers: { cookie } });
    const listJson = (await listRes.json()) as {
      portfolios: Array<{ id: string; draftDoc: Record<string, unknown> }>;
    };
    const port = listJson.portfolios[0]!;

    await app.request(`/api/portfolios/${port.id}`, {
      method: 'PUT',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        draftDoc: {
          ...port.draftDoc,
          claims: [
            {
              id: 'cl-1',
              section: 'projects',
              fieldPath: 'projects[0].outcome',
              text: 'Scaled to 10M users overnight',
              status: 'unsupported',
            },
          ],
        },
      }),
    });

    const blockedPub = await app.request(`/api/portfolios/${port.id}/publish`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(blockedPub.status).toBe(400);
    const blockedJson = (await blockedPub.json()) as { error: string };
    expect(blockedJson.error).toBe('unsupported_claims');

    // 3. Confirm the claim -> Publish succeeds (200)
    await app.request(`/api/portfolios/${port.id}`, {
      method: 'PUT',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        draftDoc: {
          ...port.draftDoc,
          claims: [
            {
              id: 'cl-1',
              section: 'projects',
              fieldPath: 'projects[0].outcome',
              text: 'Scaled to 10M users overnight',
              status: 'confirmed',
            },
          ],
        },
      }),
    });

    const okPub = await app.request(`/api/portfolios/${port.id}/publish`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(okPub.status).toBe(200);

    await dbCtx.close();
  });

  it('enforces per-user free-tier AI quota (25 calls/month -> 429)', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a7-quota-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const reg = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'quota@example.invalid',
        password: 'Password123!',
        name: 'Quota Tester',
      }),
    });
    const cookie = extractCookie(reg);

    for (let i = 0; i < 25; i += 1) {
      const r = await app.request('/api/ai/improve', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ text: `worked on task ${i}` }),
      });
      expect(r.status).toBe(200);
    }

    const overRes = await app.request('/api/ai/improve', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'worked on task 26' }),
    });
    expect(overRes.status).toBe(429);

    await dbCtx.close();
  });

  it('runs portfolio critic, lists mock/ollama/hosted adapter statuses, and enforces ownership', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-b10-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const app = createApp({ dbCtx, storage: new LocalStorageAdapter(tmpDir) });

    const demoRes = await app.request('/api/auth/demo', { method: 'POST' });
    const cookie = extractCookie(demoRes);

    const statusRes = await app.request('/api/ai/status', { headers: { cookie } });
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as {
      adapters: Array<{ id: string; state: string }>;
    };
    expect(statusJson.adapters.some((a) => a.id === 'mock')).toBe(true);
    expect(statusJson.adapters.some((a) => a.id === 'ollama')).toBe(true);
    expect(statusJson.adapters.some((a) => a.id === 'hosted' && a.state === 'disabled')).toBe(true);

    const listRes = await app.request('/api/portfolios', { headers: { cookie } });
    const listJson = (await listRes.json()) as { portfolios: Array<{ id: string }> };
    const portId = listJson.portfolios[0]!.id;

    const criticRes = await app.request('/api/ai/critic', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ portfolioId: portId }),
    });
    expect(criticRes.status).toBe(200);
    const criticJson = (await criticRes.json()) as {
      critique: { score: number; items: Array<{ kind: string }> };
    };
    expect(criticJson.critique.score).toBeGreaterThan(0);
    expect(criticJson.critique.items.some((i) => i.kind === 'ai-opinion')).toBe(true);

    // Cross-user isolation
    const regB = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'critic-other@example.local',
        password: 'Password123!',
        name: 'Other',
      }),
    });
    const cookieB = extractCookie(regB);
    const crossCritic = await app.request('/api/ai/critic', {
      method: 'POST',
      headers: { cookie: cookieB, 'content-type': 'application/json' },
      body: JSON.stringify({ portfolioId: portId }),
    });
    expect(crossCritic.status).toBe(404);

    await dbCtx.close();
  });
});
