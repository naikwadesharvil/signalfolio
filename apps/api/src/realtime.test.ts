import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from './db/client.js';
import { ensureSeeded } from './db/seed.js';
import { LocalStorageAdapter } from './storage/adapter.js';
import { createApp } from './app.js';
import { realtimeBus } from './realtime/bus.js';
import { activeStreamConnectionCount } from './realtime/routes.js';

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  if (!raw) throw new Error('Missing set-cookie header');
  return raw.split(';')[0]!;
}

async function readSseUntil(
  res: Response,
  matcher: (accumulated: string) => boolean,
  timeoutMs = 2500,
): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) throw new Error('Missing readable SSE body');
  const decoder = new TextDecoder();
  let text = '';
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const chunkPromise = reader.read();
    const timerPromise = new Promise<{ done: true; value: undefined }>((resolve) =>
      setTimeout(() => resolve({ done: true, value: undefined }), Math.max(50, deadline - Date.now())),
    );
    const { done, value } = await Promise.race([chunkPromise, timerPromise]);
    if (value) text += decoder.decode(value, { stream: true });
    if (matcher(text) || done) break;
  }
  await reader.cancel().catch(() => {});
  return text;
}

describe('Phase D4 Realtime SSE Gateway & Optimistic Revision Sync', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    realtimeBus.clearForTests();
    for (const close of closers.splice(0)) {
      await close().catch(() => {});
    }
  });

  async function setupApp() {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-rt-'));
    const dbCtx = await createDatabase(':memory:');
    closers.push(async () => {
      await dbCtx.close();
      await fs.rm(dir, { recursive: true, force: true });
    });
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(path.join(dir, 'storage'));
    const app = createApp({ dbCtx, storage });

    const regA = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'usera@example.invalid',
        password: 'Password1234!',
        name: 'User Alpha',
      }),
    });
    const cookieA = extractCookie(regA);
    const userA = ((await regA.json()) as { user: { id: string } }).user;

    const regB = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'userb@example.invalid',
        password: 'Password1234!',
        name: 'User Beta',
      }),
    });
    const cookieB = extractCookie(regB);
    const userB = ((await regB.json()) as { user: { id: string } }).user;

    return { app, userA, cookieA, userB, cookieB };
  }

  it('enforces strict per-channel auth, Last-Event-ID replay, ordered delivery, and zero listener leaks', async () => {
    const { app, userA, cookieA, userB } = await setupApp();
    realtimeBus.clearForTests();

    // Unauthenticated rejected
    const anonRes = await app.request(`/api/realtime/stream?channels=user:${userA.id}`);
    expect(anonRes.status).toBe(401);

    // Cross-user rejected with 403
    const crossRes = await app.request(`/api/realtime/stream?channels=user:${userB.id}`, {
      headers: { cookie: cookieA },
    });
    expect(crossRes.status).toBe(403);

    // Publish event 1 & 2 before connect -> verify Last-Event-ID replay picks up event 2 cleanly
    const ev1 = realtimeBus.publish(`user:${userA.id}`, 'profile.changed', { step: 1 });
    realtimeBus.publish(`user:${userA.id}`, 'profile.changed', { step: 2 });

    const abortController = new AbortController();
    const sseRes = await app.request(
      `/api/realtime/stream?channels=user:${userA.id}&lastEventId=${ev1.id}`,
      {
        headers: { cookie: cookieA },
        signal: abortController.signal,
      },
    );
    expect(sseRes.status).toBe(200);

    // Publish live event 3 after initial connection settles
    setTimeout(() => {
      realtimeBus.publish(`user:${userA.id}`, 'evidence.checked', { step: 3 });
    }, 60);

    const text = await readSseUntil(
      sseRes,
      (buf) => buf.includes('"step":2') && buf.includes('"step":3'),
    );
    abortController.abort();

    expect(text).toContain('"step":2');
    expect(text).toContain('"step":3');
    expect(text.indexOf('"step":2')).toBeLessThan(text.indexOf('"step":3'));

    // Give Hono abort handler a microtask tick to clean up listeners
    await new Promise((r) => setTimeout(r, 40));
    expect(realtimeBus.activeListenerCount(`user:${userA.id}`)).toBe(0);
    expect(activeStreamConnectionCount(`user:${userA.id}`)).toBe(0);
  });

  it('disconnects active streams cleanly upon sign-out', async () => {
    const { app, userA, cookieA } = await setupApp();
    realtimeBus.clearForTests();

    const sseRes = await app.request(`/api/realtime/stream?channels=user:${userA.id}`, {
      headers: { cookie: cookieA },
    });
    expect(sseRes.status).toBe(200);
    await new Promise((r) => setTimeout(r, 40));
    expect(activeStreamConnectionCount(`user:${userA.id}`)).toBe(1);

    const out = await app.request('/api/auth/logout', {
      method: 'POST',
      headers: { cookie: cookieA },
    });
    expect(out.status).toBe(200);
    await new Promise((r) => setTimeout(r, 40));
    expect(activeStreamConnectionCount(`user:${userA.id}`)).toBe(0);
  });

  it('supports optimistic If-Match concurrency with disjoint section merge and 409 conflict rejection', async () => {
    const { app, cookieA } = await setupApp();

    const initialRes = await app.request('/api/career-profile', {
      headers: { cookie: cookieA },
    });
    const initialJson = (await initialRes.json()) as {
      careerProfile: { revision: number; doc: Record<string, unknown> };
    };
    const rev1 = initialJson.careerProfile.revision;
    const baseDoc = structuredClone(initialJson.careerProfile.doc) as {
      basics: { headline: string; summary: string };
      activities: unknown[];
    };

    // Tab 1 updates basics
    const docTab1 = structuredClone(baseDoc);
    docTab1.basics.headline = 'Distributed Systems Lead';
    const res1 = await app.request('/api/career-profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: cookieA, 'If-Match': String(rev1) },
      body: JSON.stringify({ doc: docTab1, baseRevision: rev1, source: 'tab-1' }),
    });
    expect(res1.status).toBe(200);
    const rev2 = ((await res1.json()) as { careerProfile: { revision: number } }).careerProfile.revision;
    expect(rev2).toBe(rev1 + 1);

    // Tab 2 still thinks baseRevision === rev1, edits DISJOINT section `activities` -> auto-merges cleanly!
    const docTab2 = structuredClone(baseDoc);
    docTab2.activities = [
      {
        id: 'act-merge-1',
        type: 'hackathon',
        title: 'Local Systems Jam',
        organisation: 'DevGuild',
        role: 'Winner',
        description: 'Built deterministic test runner.',
        skills: ['TypeScript'],
        relatedProjectIds: [],
        evidence: [],
        visibility: 'public',
        order: 0,
      },
    ];
    const res2 = await app.request('/api/career-profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: cookieA, 'If-Match': String(rev1) },
      body: JSON.stringify({
        doc: docTab2,
        baseRevision: rev1,
        changedSections: ['activities'],
        source: 'tab-2',
      }),
    });
    expect(res2.status).toBe(200);
    const mergedJson = (await res2.json()) as {
      merged: boolean;
      careerProfile: {
        revision: number;
        doc: { basics: { headline: string }; activities: Array<{ id: string }> };
      };
    };
    expect(mergedJson.merged).toBe(true);
    expect(mergedJson.careerProfile.doc.basics.headline).toBe('Distributed Systems Lead');
    expect(mergedJson.careerProfile.doc.activities[0]?.id).toBe('act-merge-1');

    // Tab 3 tries overlapping edit to `basics` with stale baseRevision === rev1 -> rejected with 409 Conflict!
    const docTab3 = structuredClone(baseDoc);
    docTab3.basics.headline = 'Conflicting Headline';
    const res3 = await app.request('/api/career-profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: cookieA, 'If-Match': String(rev1) },
      body: JSON.stringify({
        doc: docTab3,
        baseRevision: rev1,
        changedSections: ['basics'],
        source: 'tab-3',
      }),
    });
    expect(res3.status).toBe(409);
    const conflictJson = (await res3.json()) as {
      error: string;
      conflictingSections: string[];
    };
    expect(conflictJson.error).toBe('revision_conflict');
    expect(conflictJson.conflictingSections).toContain('basics');
  });
});
