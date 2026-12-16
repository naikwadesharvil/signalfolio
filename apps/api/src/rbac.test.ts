import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDatabase } from './db/client.js';
import { ensureSeeded } from './db/seed.js';
import { profiles } from './db/schema.js';
import { LocalStorageAdapter } from './storage/adapter.js';
import { createApp } from './app.js';
import { ensureAdminAccount } from './admin/create-admin.js';

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  if (!raw) throw new Error('Missing set-cookie header');
  const first = raw.split(';')[0];
  if (!first) throw new Error('Invalid set-cookie header');
  return first;
}

describe('RBAC, Admin Operations, Suspension & Moderation', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects logged-out visitors, normal users, and suspended users from every /api/admin/* endpoint', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-rbac-guard-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    // Register normal user
    const regRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'normal@example.invalid',
        password: 'Password123!',
        name: 'Normal User',
        intakeRole: 'developer',
      }),
    });
    expect(regRes.status).toBe(201);
    const userJson = (await regRes.json()) as { user: { id: string } };
    const normalCookie = extractCookie(regRes);

    // Promote a second account via CLI helper, capture its cookie, then suspend it
    const suspAdmin = await ensureAdminAccount(dbCtx, {
      email: 'susp-admin@signalfolio.local',
      password: 'Password123!',
      name: 'Suspended Admin',
    });
    const loginSuspAdmin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'susp-admin@signalfolio.local', password: 'Password123!' }),
    });
    expect(loginSuspAdmin.status).toBe(200);
    const suspendedAdminCookie = extractCookie(loginSuspAdmin);
    await dbCtx.db
      .update(profiles)
      .set({ status: 'suspended', suspensionReason: 'Test suspension' })
      .where(eq(profiles.userId, suspAdmin.userId));

    const fakeUuid = userJson.user.id;
    const adminEndpoints: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'GET', path: '/api/admin/overview' },
      { method: 'GET', path: '/api/admin/users' },
      { method: 'POST', path: `/api/admin/users/${fakeUuid}/suspend`, body: { reason: 'policy' } },
      { method: 'POST', path: `/api/admin/users/${fakeUuid}/reactivate` },
      { method: 'POST', path: `/api/admin/users/${fakeUuid}/plan`, body: { plan: 'pro' } },
      { method: 'GET', path: '/api/admin/portfolios' },
      { method: 'POST', path: `/api/admin/portfolios/${fakeUuid}/unpublish`, body: { reason: 'spam' } },
      { method: 'GET', path: '/api/admin/reports' },
      { method: 'POST', path: `/api/admin/reports/${fakeUuid}/open-private` },
      { method: 'POST', path: `/api/admin/reports/${fakeUuid}/resolve`, body: { action: 'dismissed' } },
      { method: 'GET', path: '/api/admin/system' },
      { method: 'PUT', path: '/api/admin/system', body: {} },
      { method: 'GET', path: '/api/admin/audit-log' },
    ];

    for (const ep of adminEndpoints) {
      const init = (cookie?: string): RequestInit => ({
        method: ep.method,
        headers: {
          ...(ep.body ? { 'content-type': 'application/json' } : {}),
          ...(cookie ? { cookie } : {}),
        },
        ...(ep.body ? { body: JSON.stringify(ep.body) } : {}),
      });

      const anonRes = await app.request(ep.path, init());
      expect(anonRes.status, `anon ${ep.method} ${ep.path}`).toBe(401);

      const normalRes = await app.request(ep.path, init(normalCookie));
      expect(normalRes.status, `user ${ep.method} ${ep.path}`).toBe(403);

      const suspRes = await app.request(ep.path, init(suspendedAdminCookie));
      expect(suspRes.status, `suspended ${ep.method} ${ep.path}`).toBe(403);
    }
  });

  it('enforces suspend & reactivate flow, unpublish reason, public reports, private inspection audit, and metadata-only users list', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-rbac-flow-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    // 1. Register user and publish a portfolio
    const reg = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'creator@example.invalid',
        password: 'Password123!',
        name: 'Creator User',
        intakeRole: 'developer',
      }),
    });
    expect(reg.status).toBe(201);
    const regJson = (await reg.json()) as { user: { id: string } };
    const userCookie = extractCookie(reg);

    const portsRes = await app.request('/api/portfolios', {
      headers: { cookie: userCookie },
    });
    const portsJson = (await portsRes.json()) as { portfolios: Array<{ id: string; subdomain: string }> };
    const portId = portsJson.portfolios[0]!.id;
    const subdomain = portsJson.portfolios[0]!.subdomain;

    const pubRes = await app.request(`/api/portfolios/${portId}/publish`, {
      method: 'POST',
      headers: { cookie: userCookie },
    });
    expect(pubRes.status).toBe(200);

    // Public portfolio is reachable
    const pubHtmlRes = await app.request(`/p/${subdomain}`);
    expect(pubHtmlRes.status).toBe(200);
    const pubHtml = await pubHtmlRes.text();
    expect(pubHtml).toContain('Report this portfolio');

    // 2. Public visitor submits a report
    const reportSubmit = await app.request('/api/public/reports', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        subdomain,
        reason: 'spam',
        details: 'Synthetic automated spam report test',
      }),
    });
    expect(reportSubmit.status).toBe(201);

    // 3. Seeded admin signs in
    const adminLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@signalfolio.local',
        password: 'AdminPass2026!',
      }),
    });
    expect(adminLogin.status).toBe(200);
    const adminJson = (await adminLogin.json()) as { user: { role: string } };
    expect(adminJson.user.role).toBe('admin');
    const adminCookie = extractCookie(adminLogin);

    // 4. Verify /api/admin/users exposes metadata only (no careerProfile/draftDoc)
    const adminUsersRes = await app.request('/api/admin/users?q=creator', {
      headers: { cookie: adminCookie },
    });
    expect(adminUsersRes.status).toBe(200);
    const adminUsersJson = (await adminUsersRes.json()) as { users: Array<Record<string, unknown>> };
    expect(adminUsersJson.users.length).toBe(1);
    expect(adminUsersJson.users[0]!).not.toHaveProperty('careerProfile');
    expect(adminUsersJson.users[0]!).not.toHaveProperty('draftDoc');

    // 5. Inspect reports -> open private content (audit logged) -> resolve & unpublish
    const reportsRes = await app.request('/api/admin/reports?status=open', {
      headers: { cookie: adminCookie },
    });
    const reportsJson = (await reportsRes.json()) as {
      reports: Array<{ id: string; portfolioId: string; reason: string }>;
    };
    const creatorReport = reportsJson.reports.find((r) => r.portfolioId === portId);
    expect(creatorReport).toBeDefined();

    const openPrivate = await app.request(`/api/admin/reports/${creatorReport!.id}/open-private`, {
      method: 'POST',
      headers: { cookie: adminCookie },
    });
    expect(openPrivate.status).toBe(200);
    const privateJson = (await openPrivate.json()) as { warning: string };
    expect(privateJson.warning).toContain('AUDIT LOGGED');

    const resolveRes = await app.request(`/api/admin/reports/${creatorReport!.id}/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        action: 'actioned',
        unpublish: true,
        note: 'Spam claims violation',
      }),
    });
    expect(resolveRes.status).toBe(200);

    // Portfolio unpublished with reason visible to owner
    expect((await app.request(`/p/${subdomain}`)).status).toBe(404);
    const ownerPortsRes = await app.request('/api/portfolios', {
      headers: { cookie: userCookie },
    });
    const ownerPortsJson = (await ownerPortsRes.json()) as {
      portfolios: Array<{ status: string; unpublishReason: string | null }>;
    };
    expect(ownerPortsJson.portfolios[0]!.status).toBe('draft');
    expect(ownerPortsJson.portfolios[0]!.unpublishReason).toContain('Spam claims violation');

    // User republishes, then gets suspended -> auto-unpublished & AI/login/publish blocked
    const repubRes = await app.request(`/api/portfolios/${portId}/publish`, {
      method: 'POST',
      headers: { cookie: userCookie },
    });
    expect(repubRes.status).toBe(200);

    const suspendRes = await app.request(`/api/admin/users/${regJson.user.id}/suspend`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ reason: 'Repeated policy infringement' }),
    });
    expect(suspendRes.status).toBe(200);

    // Portfolio unpublished
    expect((await app.request(`/p/${subdomain}`)).status).toBe(404);

    // Suspended user blocked from login, AI, and protected routes
    const suspendedLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'creator@example.invalid', password: 'Password123!' }),
    });
    expect(suspendedLogin.status).toBe(403);

    const aiBlocked = await app.request('/api/ai/improve', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: userCookie },
      body: JSON.stringify({ text: 'Built service' }),
    });
    expect(aiBlocked.status).toBe(401); // session revoked by suspend

    // Reactivate restores login without auto-republishing
    const reactivateRes = await app.request(`/api/admin/users/${regJson.user.id}/reactivate`, {
      method: 'POST',
      headers: { cookie: adminCookie },
    });
    expect(reactivateRes.status).toBe(200);
    expect((await app.request(`/p/${subdomain}`)).status).toBe(404);

    const reLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'creator@example.invalid', password: 'Password123!' }),
    });
    expect(reLogin.status).toBe(200);

    // Audit log records every admin action
    const auditRes = await app.request('/api/admin/audit-log', {
      headers: { cookie: adminCookie },
    });
    const auditJson = (await auditRes.json()) as { logs: Array<{ action: string }> };
    const actions = auditJson.logs.map((l) => l.action);
    expect(actions).toContain('admin.report.open_private');
    expect(actions).toContain('admin.report.resolve');
    expect(actions).toContain('admin.user.suspend');
    expect(actions).toContain('admin.user.reactivate');
  });

  it('disables demo login when NODE_ENV=production or ALLOW_DEMO_LOGIN is not true, and supports local auth stubs', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-rbac-env-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const prevNodeEnv = process.env.NODE_ENV;
    const prevAllowDemo = process.env.ALLOW_DEMO_LOGIN;

    try {
      process.env.NODE_ENV = 'production';
      process.env.ALLOW_DEMO_LOGIN = 'true';
      expect((await app.request('/api/auth/demo', { method: 'POST' })).status).toBe(403);

      process.env.NODE_ENV = 'test';
      process.env.ALLOW_DEMO_LOGIN = 'false';
      const meDisabled = (await (await app.request('/api/auth/me')).json()) as {
        capabilities: { demoLoginEnabled: boolean };
      };
      expect(meDisabled.capabilities.demoLoginEnabled).toBe(false);
      expect((await app.request('/api/auth/demo', { method: 'POST' })).status).toBe(403);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.ALLOW_DEMO_LOGIN = prevAllowDemo;
    }

    // Forgot-password & reset-password stub
    const reg = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'stubuser@example.invalid',
        password: 'OldPassword1!',
        name: 'Stub User',
        intakeRole: 'developer',
      }),
    });
    expect(reg.status).toBe(201);

    const forgotRes = await app.request('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'stubuser@example.invalid' }),
    });
    expect(forgotRes.status).toBe(200);
    const forgotJson = (await forgotRes.json()) as { devResetUrl: string };
    const token = new URL(forgotJson.devResetUrl).searchParams.get('reset_token')!;
    expect(token.length).toBeGreaterThan(10);

    const resetRes = await app.request('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, newPassword: 'NewPassword2!' }),
    });
    expect(resetRes.status).toBe(200);

    const newLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'stubuser@example.invalid', password: 'NewPassword2!' }),
    });
    expect(newLogin.status).toBe(200);
  });
});
