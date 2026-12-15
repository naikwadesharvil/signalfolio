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

describe('Phase A3 Resume & GitHub Import Pipeline', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects spoofed PDF magic bytes and handles scanned text fallback', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a3-sec-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const demoRes = await app.request('/api/auth/demo', { method: 'POST' });
    const cookie = extractCookie(demoRes);

    // Spoofed PDF without %PDF- header
    const badForm = new FormData();
    badForm.append('file', new File(['not a real pdf'], 'fake.pdf', { type: 'application/pdf' }));
    const badRes = await app.request('/api/import/resume', {
      method: 'POST',
      headers: { cookie },
      body: badForm,
    });
    expect(badRes.status).toBe(400);

    // Nearly empty txt -> scanned/empty detection
    const emptyForm = new FormData();
    emptyForm.append('file', new File(['   \n  '], 'empty.txt', { type: 'text/plain' }));
    const emptyRes = await app.request('/api/import/resume', {
      method: 'POST',
      headers: { cookie },
      body: emptyForm,
    });
    expect(emptyRes.status).toBe(422);
    const emptyJson = (await emptyRes.json()) as { error: string };
    expect(emptyJson.error).toBe('scanned_pdf');

    await dbCtx.close();
  });

  it('parses resume without saving until confirmed, then confirms & purges raw file', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a3-flow-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const regA = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'importer@example.invalid',
        password: 'Password123!',
        name: 'Devon Brooks',
        intakeRole: 'developer',
      }),
    });
    const cookieA = extractCookie(regA);

    const regB = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'other@example.invalid',
        password: 'Password123!',
        name: 'Other User',
        intakeRole: 'developer',
      }),
    });
    const cookieB = extractCookie(regB);

    const resumeText = await fs.readFile(
      path.resolve(process.cwd(), 'fixtures/resumes/01-fullstack-senior.txt'),
      'utf-8',
    );
    const form = new FormData();
    form.append('file', new File([resumeText], 'jordan.txt', { type: 'text/plain' }));

    const uploadRes = await app.request('/api/import/resume', {
      method: 'POST',
      headers: { cookie: cookieA },
      body: form,
    });
    expect(uploadRes.status).toBe(200);
    const uploaded = (await uploadRes.json()) as {
      documentId: string;
      parseResult: { doc: { basics: { name: string } } };
    };
    expect(uploaded.parseResult.doc.basics.name).toBe('JORDAN VANCE');

    // Verify CareerProfile has NOT changed before confirmation
    const beforeProf = await app.request('/api/career-profile', { headers: { cookie: cookieA } });
    const beforeJson = (await beforeProf.json()) as {
      careerProfile: { doc: { basics: { name: string } } };
    };
    expect(beforeJson.careerProfile.doc.basics.name).toBe('Devon Brooks');

    // Verify raw file exists in storage before confirmation
    const storedBefore = await storage.list('imports/');
    expect(storedBefore.length).toBe(1);

    // Cross-user isolation: User B cannot confirm User A's upload
    const hijackConfirm = await app.request(`/api/import/${uploaded.documentId}/confirm`, {
      method: 'POST',
      headers: { cookie: cookieB, 'content-type': 'application/json' },
      body: JSON.stringify({ doc: uploaded.parseResult.doc }),
    });
    expect(hijackConfirm.status).toBe(404);

    // User A confirms
    const confirmRes = await app.request(`/api/import/${uploaded.documentId}/confirm`, {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ doc: uploaded.parseResult.doc }),
    });
    expect(confirmRes.status).toBe(200);

    // Raw file purged after confirmation
    const storedAfter = await storage.list('imports/');
    expect(storedAfter.length).toBe(0);

    // Profile now updated
    const afterProf = await app.request('/api/career-profile', { headers: { cookie: cookieA } });
    const afterJson = (await afterProf.json()) as {
      careerProfile: { doc: { basics: { name: string } } };
    };
    expect(afterJson.careerProfile.doc.basics.name).toBe('JORDAN VANCE');

    // GitHub mock import
    const ghRes = await app.request('/api/import/github', {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'jordan-vance-synth' }),
    });
    expect(ghRes.status).toBe(200);
    const ghJson = (await ghRes.json()) as { projects: Array<{ name: string }> };
    expect(ghJson.projects.length).toBeGreaterThanOrEqual(2);

    await dbCtx.close();
  });
});
