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

describe('Phase A6 Draft vs Immutable Snapshot & Rollback', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('keeps published snapshot immutable during draft edits, publishes v2, and rolls back to v1', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a6-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const demoRes = await app.request('/api/auth/demo', { method: 'POST' });
    const cookie = extractCookie(demoRes);

    const listRes = await app.request('/api/portfolios', { headers: { cookie } });
    const listJson = (await listRes.json()) as {
      portfolios: Array<{
        id: string;
        subdomain: string;
        draftDoc: { title: string; seo: { title: string; description: string } };
      }>;
    };
    const demoPort = listJson.portfolios[0]!;
    const origTitle = demoPort.draftDoc.title;

    // 1. Draft edit
    const putRes = await app.request(`/api/portfolios/${demoPort.id}`, {
      method: 'PUT',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        draftDoc: {
          ...demoPort.draftDoc,
          title: 'Draft-Only Title',
          seo: { ...demoPort.draftDoc.seo, title: 'Draft-Only Title' },
        },
      }),
    });
    expect(putRes.status).toBe(200);
    const putJson = (await putRes.json()) as { portfolio: { status: string } };
    expect(putJson.portfolio.status).toBe('has_changes');

    // Live published page still serves v1 title!
    const liveBefore = await app.request(`/p/${demoPort.subdomain}`);
    const liveBeforeHtml = await liveBefore.text();
    expect(liveBeforeHtml).not.toContain('Draft-Only Title');

    // 2. Publish v2
    const pubRes = await app.request(`/api/portfolios/${demoPort.id}/publish`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as { snapshot: { version: number } };
    expect(pubJson.snapshot.version).toBe(2);

    // Live page now reflects v2
    const liveAfter = await app.request(`/p/${demoPort.subdomain}`);
    expect(await liveAfter.text()).toContain('Draft-Only Title');

    // 3. List snapshots & rollback to v1
    const snapsRes = await app.request(`/api/portfolios/${demoPort.id}/snapshots`, {
      headers: { cookie },
    });
    const snapsJson = (await snapsRes.json()) as {
      snapshots: Array<{ id: string; version: number }>;
    };
    const v1 = snapsJson.snapshots.find((s) => s.version === 1)!;

    const rbRes = await app.request(`/api/portfolios/${demoPort.id}/rollback/${v1.id}`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(rbRes.status).toBe(200);
    const rbJson = (await rbRes.json()) as { portfolio: { draftDoc: { title: string } } };
    expect(rbJson.portfolio.draftDoc.title).toBe(origTitle);

    await dbCtx.close();
  });
});
