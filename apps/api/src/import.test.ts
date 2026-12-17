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

describe('Phase A3 & End-to-End Resume Import Pipeline', () => {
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

    const badForm = new FormData();
    badForm.append('file', new File(['not a real pdf'], 'fake.pdf', { type: 'application/pdf' }));
    const badRes = await app.request('/api/import/resume', {
      method: 'POST',
      headers: { cookie },
      body: badForm,
    });
    expect(badRes.status).toBe(400);
    const badJson = (await badRes.json()) as { error: string; nextStep?: string };
    expect(badJson.error).toBe('magic_byte_mismatch');
    expect(badJson.nextStep).toBeTruthy();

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

  it('parses resume without saving until confirmed, purges raw upload immediately after parse, and isolates users', async () => {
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

    // Privacy default: raw upload deleted immediately after parsing
    const storedAfterParse = await storage.list('imports/');
    expect(storedAfterParse.length).toBe(0);

    // CareerProfile has NOT changed before confirmation
    const beforeProf = await app.request('/api/career-profile', { headers: { cookie: cookieA } });
    const beforeJson = (await beforeProf.json()) as {
      careerProfile: { doc: { basics: { name: string } } };
    };
    expect(beforeJson.careerProfile.doc.basics.name).toBe('Devon Brooks');

    // Cross-user isolation: User B cannot confirm or inspect User A's upload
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

  it('supports async staged import, refresh-safe active lookup, cancel, paste-text, and role-based auto-build', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-a3-wizard-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const reg = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'designer-wizard@example.invalid',
        password: 'Password123!',
        name: 'Zoe Wizard',
        intakeRole: 'designer',
      }),
    });
    const cookie = extractCookie(reg);

    // 1. Async resume upload returns 202 and completes to stage="review"
    const designerText = await fs.readFile(
      path.resolve(process.cwd(), 'fixtures/resumes/03-product-designer.txt'),
      'utf-8',
    );
    const asyncForm = new FormData();
    asyncForm.append('file', new File([designerText], 'mateo.txt', { type: 'text/plain' }));
    const asyncRes = await app.request('/api/import/resume?async=true', {
      method: 'POST',
      headers: { cookie },
      body: asyncForm,
    });
    expect(asyncRes.status).toBe(202);
    const asyncStart = (await asyncRes.json()) as { documentId: string };

    // Poll until stage becomes "review" (survives simulated page refresh via GET /api/import/active)
    let stage = 'reading';
    let parsedDoc: Record<string, unknown> | null = null;
    for (let i = 0; i < 40; i += 1) {
      const statusRes = await app.request(`/api/import/${asyncStart.documentId}/status`, {
        headers: { cookie },
      });
      const statusJson = (await statusRes.json()) as {
        stage: string;
        parseResult?: { doc: Record<string, unknown> };
      };
      stage = statusJson.stage;
      if (stage === 'review' && statusJson.parseResult) {
        parsedDoc = statusJson.parseResult.doc;
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(stage).toBe('review');
    expect(parsedDoc).not.toBeNull();

    const activeRes = await app.request('/api/import/active', { headers: { cookie } });
    const activeJson = (await activeRes.json()) as {
      activeJob: { documentId: string; stage: string } | null;
    };
    expect(activeJson.activeJob?.documentId).toBe(asyncStart.documentId);
    expect(activeJson.activeJob?.stage).toBe('review');

    // 2. Confirm-and-build selects "cinematic" flagship default and adds provenance claims
    const buildRes = await app.request(`/api/import/${asyncStart.documentId}/confirm-and-build`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ doc: parsedDoc }),
    });
    expect(buildRes.status).toBe(200);
    const buildJson = (await buildRes.json()) as {
      portfolio: { id: string; draftDoc: { templateKey: string; claims: Array<{ status: string }> } };
      autoBuild: { detectedRole: string; templateKey: string };
    };
    expect(buildJson.autoBuild.detectedRole).toBe('designer');
    expect(buildJson.autoBuild.templateKey).toBe('cinematic');
    expect(buildJson.portfolio.draftDoc.templateKey).toBe('cinematic');
    expect(buildJson.portfolio.draftDoc.claims.length).toBeGreaterThan(0);

    // 3. Paste-text fallback & Cancel flow
    const pasteRes = await app.request('/api/import/text', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        text: await fs.readFile(path.resolve(process.cwd(), 'fixtures/resumes/02-student-cs.txt'), 'utf-8'),
      }),
    });
    expect(pasteRes.status).toBe(200);
    const pasteJson = (await pasteRes.json()) as { documentId: string };

    const cancelRes = await app.request(`/api/import/${pasteJson.documentId}/cancel`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(cancelRes.status).toBe(200);

    const activeAfterCancel = await app.request('/api/import/active', { headers: { cookie } });
    const activeAfterJson = (await activeAfterCancel.json()) as { activeJob: unknown };
    expect(activeAfterJson.activeJob).toBeNull();

    await dbCtx.close();
  });
});
