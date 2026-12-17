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

describe('Phase D7 Live Review Links & Feedback Threads', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    for (const close of closers.splice(0)) {
      await close().catch(() => {});
    }
  });

  it('supports view/comment review tokens, strips HTML/URLs, blocks impersonation, resolves threads, and isolates owners', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-d7-'));
    const dbCtx = await createDatabase(':memory:');
    closers.push(async () => {
      await dbCtx.close();
      await fs.rm(tmpDir, { recursive: true, force: true });
    });
    await ensureSeeded(dbCtx);
    const app = createApp({ dbCtx, storage: new LocalStorageAdapter(path.join(tmpDir, 'storage')) });

    // Register User A & User B
    const regA = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'owner@example.invalid',
        password: 'Password1234!',
        name: 'Elena Vance',
      }),
    });
    const cookieA = extractCookie(regA);

    const regB = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'other@example.invalid',
        password: 'Password1234!',
        name: 'Other User',
      }),
    });
    const cookieB = extractCookie(regB);

    const portsA = (await (await app.request('/api/portfolios', { headers: { cookie: cookieA } })).json()) as {
      portfolios: Array<{ id: string }>;
    };
    const portId = portsA.portfolios[0]!.id;

    // Isolation check: User B cannot read or create review links on User A's portfolio
    const isoRes = await app.request(`/api/portfolios/${portId}/review-links`, {
      headers: { cookie: cookieB },
    });
    expect(isoRes.status).toBe(404);

    // Owner creates comment link and view-only link
    const commentLinkRes = await app.request(`/api/portfolios/${portId}/review-links`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ label: 'Senior Mentor', role: 'comment', expiresDays: 7 }),
    });
    expect(commentLinkRes.status).toBe(201);
    const { token: commentToken, reviewLink: createdCommentLink } = (await commentLinkRes.json()) as {
      token: string;
      reviewLink: { id: string };
    };

    const viewLinkRes = await app.request(`/api/portfolios/${portId}/review-links`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ label: 'Hiring Manager', role: 'view', expiresDays: 7 }),
    });
    const { token: viewToken } = (await viewLinkRes.json()) as { token: string };

    // Anonymous reviewer fetches portfolio — owner email must be stripped
    const revGet = await app.request(`/api/review/${commentToken}`);
    expect(revGet.status).toBe(200);
    const revData = (await revGet.json()) as { profile: { basics: { email: string } } };
    expect(revData.profile.basics.email).toBe('');

    // View-only token cannot post comments (403)
    const viewOnlyPost = await app.request(`/api/review/${viewToken}/comments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        authorName: 'Hiring Manager',
        targetType: 'section',
        targetId: 'projects',
        body: 'Looks solid overall.',
      }),
    });
    expect(viewOnlyPost.status).toBe(403);

    // Owner impersonation blocked (400)
    const impRes = await app.request(`/api/review/${commentToken}/comments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        authorName: 'Elena Vance',
        targetType: 'section',
        targetId: 'overview',
        body: 'Trying to spoof owner name',
      }),
    });
    expect(impRes.status).toBe(400);

    // Honeypot bot rejection
    const botRes = await app.request(`/api/review/${commentToken}/comments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        authorName: 'Bot',
        body: 'Buy stuff',
        honeypot: 'http://spam.invalid',
      }),
    });
    expect(botRes.status).toBe(400);

    // Valid reviewer comment strips HTML and links
    const postRes = await app.request(`/api/review/${commentToken}/comments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        authorName: 'Marcus <script>alert(1)</script>',
        targetType: 'item',
        targetId: 'proj-1',
        targetLabel: 'EdgeFrame',
        body: 'Clarify benchmarks on https://evil.example <b>please</b>.',
      }),
    });
    expect(postRes.status).toBe(201);
    const { comment } = (await postRes.json()) as {
      comment: { id: string; authorName: string; body: string; resolved: boolean };
    };
    expect(comment.authorName).not.toContain('<script>');
    expect(comment.body).not.toContain('<b>');
    expect(comment.body).not.toContain('https://evil.example');

    // Owner sees unreadCount = 1, resolves thread, runs summary
    const ownerList1 = (await (
      await app.request(`/api/portfolios/${portId}/review-links`, { headers: { cookie: cookieA } })
    ).json()) as { unreadCount: number };
    expect(ownerList1.unreadCount).toBe(1);

    const sumRes = await app.request(`/api/portfolios/${portId}/review-summary`, {
      method: 'POST',
      headers: { cookie: cookieA },
    });
    expect(sumRes.status).toBe(200);
    const sumJson = (await sumRes.json()) as { summary: string; actions: unknown[] };
    expect(sumJson.actions.length).toBe(1);

    const resResolve = await app.request(`/api/review-comments/${comment.id}/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ resolved: true }),
    });
    expect(resResolve.status).toBe(200);

    // Revoking link blocks subsequent access with 410
    await app.request(`/api/review-links/${createdCommentLink.id}/revoke`, {
      method: 'POST',
      headers: { cookie: cookieA },
    });
    const revokedGet = await app.request(`/api/review/${commentToken}`);
    expect(revokedGet.status).toBe(410);
  });
});
