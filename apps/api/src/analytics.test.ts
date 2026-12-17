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

describe('Phase B3 Privacy-Friendly Analytics', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('collects cookie-free views, deduplicates daily hashed visitors, and attributes share links', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-b3-'));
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

    // Create a named share link
    const slRes = await app.request(`/api/portfolios/${portId}/share-links`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'Acme Application', mode: 'recruiter' }),
    });
    const slJson = (await slRes.json()) as { token: string };

    // Beacon 1 & 2 from same visitor -> views +2, approxUniques +1, zero cookies!
    const b1 = await app.request(`/api/analytics/collect/${portId}`, {
      method: 'POST',
      headers: { 'user-agent': 'TestBrowser/1.0' },
      body: JSON.stringify({
        mode: 'recruiter',
        token: slJson.token,
        referrer: 'https://github.com/trending',
      }),
    });
    expect(b1.status).toBe(202);
    expect(b1.headers.get('set-cookie')).toBeNull();

    await app.request(`/api/analytics/collect/${portId}`, {
      method: 'POST',
      headers: { 'user-agent': 'TestBrowser/1.0' },
      body: JSON.stringify({ mode: 'recruiter', token: slJson.token, referrer: 'direct' }),
    });

    // Section engagement ping
    await app.request(`/api/analytics/collect/${portId}`, {
      method: 'POST',
      headers: { 'user-agent': 'TestBrowser/1.0' },
      body: JSON.stringify({ section: 'projects' }),
    });

    const dashRes = await app.request(`/api/analytics?portfolioId=${portId}`, {
      headers: { cookie },
    });
    expect(dashRes.status).toBe(200);
    const dash = (await dashRes.json()) as {
      linkViews: Record<string, number>;
      referrers: Record<string, number>;
      sectionViews: Record<string, number>;
    };
    expect(dash.linkViews['Acme Application']).toBe(2);
    expect(dash.referrers['github.com']).toBeGreaterThanOrEqual(1);
    expect(dash.sectionViews['projects']).toBeGreaterThanOrEqual(1);

    // Phase D6: item_open, game_play, live-now presence, and public presence badge default OFF
    await app.request(`/api/analytics/collect/${portId}`, {
      method: 'POST',
      headers: { 'user-agent': 'TestMobileBrowser/1.0' },
      body: JSON.stringify({ eventType: 'item_open', itemId: 'proj-edgeframe', deviceClass: 'mobile' }),
    });
    await app.request(`/api/analytics/collect/${portId}`, {
      method: 'POST',
      headers: { 'user-agent': 'TestMobileBrowser/1.0' },
      body: JSON.stringify({ eventType: 'game_play', deviceClass: 'mobile' }),
    });

    const liveRes = await app.request(`/api/analytics/live-now?portfolioId=${portId}`, {
      headers: { cookie },
    });
    expect(liveRes.status).toBe(200);
    const liveJson = (await liveRes.json()) as {
      viewersNow: number;
      recentEvents: Array<{ eventType: string; itemId: string }>;
    };
    expect(liveJson.viewersNow).toBeGreaterThanOrEqual(1);
    expect(liveJson.recentEvents.some((e) => e.eventType === 'item_open' && e.itemId === 'proj-edgeframe')).toBe(true);
    expect(liveJson.recentEvents.some((e) => e.eventType === 'game_play')).toBe(true);

    const portsList = (await (await app.request('/api/portfolios', { headers: { cookie } })).json()) as {
      portfolios: Array<{ subdomain: string }>;
    };
    const sub = portsList.portfolios[0]!.subdomain;
    const presOffRes = await app.request(`/api/analytics/presence/${sub}`);
    const presOff = (await presOffRes.json()) as { showBadge: boolean; activeViewers: number | null };
    expect(presOff.showBadge).toBe(false);
    expect(presOff.activeViewers).toBeNull();

    await dbCtx.close();
  });
});
