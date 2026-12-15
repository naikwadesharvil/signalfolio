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

describe('Phase B7 DOCX & Static-Site ZIP Export Routes', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('downloads DOCX resume and static-site ZIP and enforces portfolio ownership', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-b7-'));
    tmpDirs.push(tmpDir);

    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const app = createApp({ dbCtx, storage: new LocalStorageAdapter(tmpDir) });

    const demoRes = await app.request('/api/auth/demo', { method: 'POST' });
    const cookieA = extractCookie(demoRes);

    // 1. DOCX export
    const docxRes = await app.request('/api/career-profile/export/docx', {
      headers: { cookie: cookieA },
    });
    expect(docxRes.status).toBe(200);
    expect(docxRes.headers.get('content-type')).toContain('wordprocessingml.document');
    const docxBuf = Buffer.from(await docxRes.arrayBuffer());
    expect(String.fromCharCode(docxBuf[0]!, docxBuf[1]!)).toBe('PK');

    // 2. Static-site ZIP export
    const ovRes = await app.request('/api/overview', { headers: { cookie: cookieA } });
    const ov = (await ovRes.json()) as { portfolios: Array<{ id: string }> };
    const portId = ov.portfolios[0]!.id;

    const zipRes = await app.request(`/api/portfolios/${portId}/export/zip`, {
      headers: { cookie: cookieA },
    });
    expect(zipRes.status).toBe(200);
    expect(zipRes.headers.get('content-type')).toContain('application/zip');
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    expect(String.fromCharCode(zipBuf[0]!, zipBuf[1]!)).toBe('PK');

    // 3. Cross-user isolation
    const regB = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'zip-attacker@example.local',
        password: 'Password123!',
        name: 'Attacker',
      }),
    });
    const cookieB = extractCookie(regB);
    const crossZip = await app.request(`/api/portfolios/${portId}/export/zip`, {
      headers: { cookie: cookieB },
    });
    expect(crossZip.status).toBe(404);
  });
});
