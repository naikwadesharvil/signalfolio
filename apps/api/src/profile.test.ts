import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { JsonResumeSchema } from '@signalfolio/schema';
import { createDatabase } from './db/client.js';
import { ensureSeeded } from './db/seed.js';
import { LocalStorageAdapter } from './storage/adapter.js';
import { createApp } from './app.js';

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  if (!raw) throw new Error('Missing set-cookie');
  return raw.split(';')[0]!;
}

describe('Phase A2 Career Profile, Revisions, and JSON Export', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('updates CareerProfile, records revisions, restores, and exports valid JSON Resume', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a2-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const demoRes = await app.request('/api/auth/demo', { method: 'POST' });
    const cookie = extractCookie(demoRes);

    const getRes = await app.request('/api/career-profile', { headers: { cookie } });
    expect(getRes.status).toBe(200);
    const initial = (await getRes.json()) as {
      careerProfile: { doc: { basics: { headline: string } } };
      revisions: Array<{ id: string }>;
    };
    const origHeadline = initial.careerProfile.doc.basics.headline;
    const origRevId = initial.revisions[0]!.id;

    // Update headline
    const updatedDoc = {
      ...initial.careerProfile.doc,
      basics: {
        ...initial.careerProfile.doc.basics,
        headline: 'Principal Systems Architect',
      },
    };
    const putRes = await app.request('/api/career-profile', {
      method: 'PUT',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ doc: updatedDoc, source: 'edit' }),
    });
    expect(putRes.status).toBe(200);
    const afterPut = (await putRes.json()) as {
      careerProfile: { doc: { basics: { headline: string } } };
    };
    expect(afterPut.careerProfile.doc.basics.headline).toBe('Principal Systems Architect');

    // Restore original revision
    const restoreRes = await app.request(`/api/career-profile/revisions/${origRevId}/restore`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(restoreRes.status).toBe(200);
    const restored = (await restoreRes.json()) as {
      careerProfile: { doc: { basics: { headline: string } } };
    };
    expect(restored.careerProfile.doc.basics.headline).toBe(origHeadline);

    // Export valid JSON Resume
    const exportRes = await app.request('/api/career-profile/export/json', { headers: { cookie } });
    expect(exportRes.status).toBe(200);
    const exportedJson = await exportRes.json();
    const parsedJr = JsonResumeSchema.parse(exportedJson);
    expect(parsedJr.basics.name).toBe('Jordan Vance');

    await dbCtx.close();
  });
});
