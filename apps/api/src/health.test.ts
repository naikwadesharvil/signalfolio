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

describe('Portfolio Health API (Phase B5)', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('evaluates health, applies deterministic 1-click fixes, and enforces ownership', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-b5-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const app = createApp({ dbCtx, storage: new LocalStorageAdapter(tmpDir) });

    async function registerAndCookie(email: string, name: string) {
      const res = await app.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'Password123!', name }),
      });
      return extractCookie(res);
    }

    const cookieA = await registerAndCookie('alice-health@example.local', 'Alice');
    const cookieB = await registerAndCookie('bob-health@example.local', 'Bob');

    const overviewRes = await app.request('/api/overview', {
      headers: { cookie: cookieA },
    });
    const overview = (await overviewRes.json()) as {
      portfolios: Array<{ id: string }>;
    };
    const portfolioId = overview.portfolios[0]!.id;

    // Cross-user isolation check
    const crossGet = await app.request(`/api/portfolios/${portfolioId}/health`, {
      headers: { cookie: cookieB },
    });
    expect(crossGet.status).toBe(404);

    const crossFix = await app.request(`/api/portfolios/${portfolioId}/health/fix`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cookieB },
      body: JSON.stringify({ fixId: 'seo-metadata' }),
    });
    expect(crossFix.status).toBe(404);

    // Put weak bullet + short SEO into user A's profile
    const cpGet = await app.request('/api/career-profile', { headers: { cookie: cookieA } });
    const cpJson = (await cpGet.json()) as { careerProfile: { doc: Record<string, unknown> } };
    const doc = cpJson.careerProfile.doc as {
      basics: Record<string, unknown>;
      experience: Array<Record<string, unknown>>;
    };
    doc.basics.headline = 'Distributed Systems Engineer';
    doc.basics.summary =
      'Built high-throughput telemetry collectors and zero-downtime deployment pipelines.';
    doc.experience = [
      {
        id: 'exp-1',
        company: 'SignalWorks',
        role: 'Backend Engineer',
        startDate: '2023-02',
        current: true,
        highlights: [
          { id: 'h-1', text: 'worked on ingestion service cutting p99 by 40%', provenance: [] },
        ],
        provenance: [],
      },
    ];
    await app.request('/api/career-profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ doc, source: 'edit' }),
    });

    const beforeRes = await app.request(`/api/portfolios/${portfolioId}/health`, {
      headers: { cookie: cookieA },
    });
    expect(beforeRes.status).toBe(200);
    const before = (await beforeRes.json()) as {
      health: { score: number; checks: Array<{ id: string; status: string }> };
    };
    expect(before.health.checks.find((c) => c.id === 'strong-verbs')?.status).toBe('warn');

    const fixVerbRes = await app.request(`/api/portfolios/${portfolioId}/health/fix`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ fixId: 'strong-verbs' }),
    });
    expect(fixVerbRes.status).toBe(200);
    const fixedVerb = (await fixVerbRes.json()) as {
      health: { score: number; checks: Array<{ id: string; status: string }> };
    };
    expect(fixedVerb.health.checks.find((c) => c.id === 'strong-verbs')?.status).toBe('pass');
    expect(fixedVerb.health.score).toBeGreaterThan(before.health.score);

    const fixSeoRes = await app.request(`/api/portfolios/${portfolioId}/health/fix`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ fixId: 'seo-metadata' }),
    });
    expect(fixSeoRes.status).toBe(200);
    const fixedSeo = (await fixSeoRes.json()) as {
      health: { score: number; checks: Array<{ id: string; status: string }> };
    };
    expect(fixedSeo.health.checks.find((c) => c.id === 'seo-metadata')?.status).toBe('pass');
  });
});
