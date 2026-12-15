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

describe('Monthly Career Journal API (Phase B6)', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('saves journal entries and promotes them into experience or project with journal provenance', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-b6-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const app = createApp({ dbCtx, storage: new LocalStorageAdapter(tmpDir) });

    const demoRes = await app.request('/api/auth/demo', { method: 'POST' });
    const cookie = extractCookie(demoRes);

    const getRes = await app.request('/api/career-profile/journal', {
      headers: { cookie },
    });
    expect(getRes.status).toBe(200);
    const getData = (await getRes.json()) as { currentPrompt: string; entries: unknown[] };
    expect(getData.currentPrompt.length).toBeGreaterThan(10);

    const postRes = await app.request('/api/career-profile/journal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({
        entry: 'Cut WebGL shader compilation time by 52% via instanced geometry batching.',
        date: '2026-12',
      }),
    });
    expect(postRes.status).toBe(201);
    const postData = (await postRes.json()) as {
      entry: { id: string; promotedToProfile: boolean };
    };
    expect(postData.entry.promotedToProfile).toBe(false);

    // Promote to Experience
    const promoteExpRes = await app.request(
      `/api/career-profile/journal/${postData.entry.id}/promote`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ targetType: 'experience' }),
      },
    );
    expect(promoteExpRes.status).toBe(200);
    const promoted = (await promoteExpRes.json()) as {
      entries: Array<{ id: string; promotedToProfile: boolean }>;
      careerProfile: {
        doc: {
          experience: Array<{
            highlights: Array<{ text: string; provenance: Array<{ source: string }> }>;
          }>;
        };
      };
    };
    expect(promoted.entries.find((e) => e.id === postData.entry.id)?.promotedToProfile).toBe(true);
    const topHighlight = promoted.careerProfile.doc.experience[0]!.highlights[0]!;
    expect(topHighlight.text).toContain('52%');
    expect(topHighlight.provenance[0]?.source).toBe('journal');

    // Cross-user isolation: another user cannot promote Demo user's journal entry
    const regB = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'other-jrn@example.local',
        password: 'Password123!',
        name: 'Other',
      }),
    });
    const cookieB = extractCookie(regB);
    const crossPromote = await app.request(
      `/api/career-profile/journal/${postData.entry.id}/promote`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: cookieB },
        body: JSON.stringify({ targetType: 'project' }),
      },
    );
    expect(crossPromote.status).toBe(404);
  });
});
