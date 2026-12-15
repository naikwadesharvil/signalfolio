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

describe('Phase B2 Job-Tailored Views & Tailored PDF', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('creates a job-tailored view, serves reordered Recruiter share link, and exports tailored PDF', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-b2-'));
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

    const createRes = await app.request(`/api/portfolios/${portId}/tailored-views`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        jobTitle: 'Staff Postgres Security Engineer',
        company: 'Boreal DB',
        jobDescription:
          'We need an engineer skilled in PostgreSQL Row-Level Security, multi-tenant isolation, Drizzle ORM, and Vitest.',
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      sharePath: string;
      pdfPath: string;
      selection: { projectIds: string[] };
    };
    expect(created.selection.projectIds[0]).toBe('proj-pgsentinel');

    // Open tailored Recruiter link
    const linkRes = await app.request(created.sharePath);
    expect(linkRes.status).toBe(200);
    const linkHtml = await linkRes.text();
    expect(linkHtml).toContain('Tailored view · Staff Postgres Security Engineer · Boreal DB');
    // PgSentinel appears before TraceLite in visible <main> reordered HTML
    const mainHtml = linkHtml.slice(linkHtml.indexOf('<main'));
    expect(mainHtml.indexOf('PgSentinel')).toBeLessThan(mainHtml.indexOf('TraceLite'));

    // Download tailored ATS PDF
    const pdfRes = await app.request(created.pdfPath, { headers: { cookie } });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toBe('application/pdf');

    await dbCtx.close();
  });
});
