import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from './db/client.js';
import { ensureSeeded } from './db/seed.js';
import { LocalStorageAdapter } from './storage/adapter.js';
import { createApp } from './app.js';
import { checkPublicUrlReachable, isBlockedIp, validateSafePublicUrl } from './lib/ssrf.js';
import { sanitizeAndValidateEvidenceUpload } from './lib/exif-strip.js';

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  if (!raw) throw new Error('Missing set-cookie header');
  return raw.split(';')[0]!;
}

describe('Phase D2 Evidence Vault, SSRF Guards & Trust Levels', () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('blocks private/link-local IPs, metadata hosts, and redirects to private IPs', async () => {
    expect(isBlockedIp('127.0.0.1')).toBe(true);
    expect(isBlockedIp('10.0.4.2')).toBe(true);
    expect(isBlockedIp('172.16.0.1')).toBe(true);
    expect(isBlockedIp('192.168.1.10')).toBe(true);
    expect(isBlockedIp('169.254.169.254')).toBe(true);
    expect(isBlockedIp('::1')).toBe(true);
    expect(isBlockedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isBlockedIp('93.184.216.34')).toBe(false);

    const localCheck = await validateSafePublicUrl('http://localhost:3001/secret');
    expect(localCheck.safe).toBe(false);

    const imdsCheck = await validateSafePublicUrl('http://169.254.169.254/latest/meta-data/');
    expect(imdsCheck.safe).toBe(false);

    const rebindCheck = await validateSafePublicUrl('https://evil.example/', {
      lookup: async () => [{ address: '10.0.0.5', family: 4 }],
    });
    expect(rebindCheck.safe).toBe(false);

    const redirectAttempt = await checkPublicUrlReachable('https://public.example/', {
      lookup: async () => [{ address: '93.184.216.34', family: 4 }],
      fetchFn: async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://127.0.0.1:8080/internal' },
        }),
    });
    expect(redirectAttempt.ok).toBe(false);
    expect(redirectAttempt.error?.toLowerCase()).toContain('blocked');
  });

  it('strips EXIF APP1 from JPEG and rejects executable JS inside PDFs', () => {
    // Minimal JPEG SOI + APP1 (EXIF "GPS") + EOI
    const jpegWithExif = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      0xff, 0xd9,
    ]);
    const cleanJpeg = sanitizeAndValidateEvidenceUpload(jpegWithExif, 'image/jpeg', 'Cert photo');
    expect(cleanJpeg.ok).toBe(true);
    if (cleanJpeg.ok) {
      expect(cleanJpeg.file.cleanBytes.byteLength).toBe(4); // SOI + EOI only
    }

    const maliciousPdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</JavaScript (alert(1))>>endobj');
    const badPdf = sanitizeAndValidateEvidenceUpload(maliciousPdf, 'application/pdf', 'Bad PDF');
    expect(badPdf.ok).toBe(false);

    const safePdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type /Catalog>>endobj');
    const okPdf = sanitizeAndValidateEvidenceUpload(safePdf, 'application/pdf', 'Safe Cert');
    expect(okPdf.ok).toBe(true);
  });

  it('supports upload (1), link check (2), GitHub source-confirm (3), endorsement (4), and isolation', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-d2-ev-'));
    tmpDirs.push(tmpDir);
    const dbCtx = await createDatabase(':memory:');
    await ensureSeeded(dbCtx);
    const storage = new LocalStorageAdapter(tmpDir);
    const app = createApp({ dbCtx, storage });

    const regA = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'usera-d2@example.invalid',
        password: 'Password123!',
        name: 'User Alpha',
      }),
    });
    expect(regA.status).toBe(201);
    const cookieA = extractCookie(regA);

    const regB = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'userb-d2@example.invalid',
        password: 'Password123!',
        name: 'User Beta',
      }),
    });
    const cookieB = extractCookie(regB);

    // 1. Upload safe PDF -> Trust Level 1
    const safePdfBytes = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type /Catalog>>endobj');
    const form = new FormData();
    form.append('title', 'Hackathon Certificate');
    form.append('file', new File([safePdfBytes], 'cert.pdf', { type: 'application/pdf' }));
    const upRes = await app.request('/api/evidence/upload', {
      method: 'POST',
      headers: { cookie: cookieA },
      body: form,
    });
    expect(upRes.status).toBe(201);
    const upData = (await upRes.json()) as {
      evidence: { id: string; trustLevel: number; kind: string; assetId: string };
      assetId: string;
    };
    expect(upData.evidence.trustLevel).toBe(1);

    // Serving PDF uses attachment + sandbox CSP; User B blocked
    const assetForbidden = await app.request(`/api/evidence/asset/${upData.assetId}`, {
      headers: { cookie: cookieB },
    });
    expect(assetForbidden.status).toBe(403);
    const assetOwn = await app.request(`/api/evidence/asset/${upData.assetId}`, {
      headers: { cookie: cookieA },
    });
    expect(assetOwn.status).toBe(200);
    expect(assetOwn.headers.get('content-disposition')).toContain('attachment');
    expect(assetOwn.headers.get('content-security-policy')).toContain('sandbox');

    // 2. Save link + GitHub repo evidence into Career Profile, then check
    const profRes = await app.request('/api/career-profile', { headers: { cookie: cookieA } });
    const profJson = (await profRes.json()) as { careerProfile: { doc: Record<string, unknown> } };
    const doc = profJson.careerProfile.doc as {
      basics: { links: Array<Record<string, unknown>> };
      evidence: Array<Record<string, unknown>>;
    };
    doc.basics.links = [
      {
        id: 'gh-main',
        label: 'GitHub',
        url: 'https://github.com/usera-synth',
        kind: 'github',
        provenance: [],
      },
    ];
    doc.evidence.push(
      {
        id: 'ev-link-ok',
        kind: 'link',
        title: 'Devpost Submission',
        url: 'https://devpost.example.invalid/project-1',
        trustLevel: 0,
        checkStatus: 'unchecked',
      },
      {
        id: 'ev-gh-repo',
        kind: 'link',
        title: 'GitHub Source Repo',
        url: 'https://github.com/usera-synth/awesome-tool',
        trustLevel: 0,
        checkStatus: 'unchecked',
      },
      {
        id: 'ev-link-broken',
        kind: 'link',
        title: 'Broken Demo',
        url: 'https://demo.example.invalid/broken-page',
        trustLevel: 0,
        checkStatus: 'unchecked',
      },
    );

    const saveRes = await app.request('/api/career-profile', {
      method: 'PUT',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ doc, source: 'edit' }),
    });
    expect(saveRes.status).toBe(200);

    // Check ok synthetic link -> Trust 2
    const chk2 = await app.request('/api/evidence/ev-link-ok/check', {
      method: 'POST',
      headers: { cookie: cookieA },
    });
    expect(chk2.status).toBe(200);
    const chk2Body = (await chk2.json()) as { evidence: { trustLevel: number; checkStatus: string } };
    expect(chk2Body.evidence.trustLevel).toBe(2);
    expect(chk2Body.evidence.checkStatus).toBe('ok');

    // Check broken link -> marked broken
    const chkBroken = await app.request('/api/evidence/ev-link-broken/check', {
      method: 'POST',
      headers: { cookie: cookieA },
    });
    const chkBrokenBody = (await chkBroken.json()) as { evidence: { checkStatus: string; trustLevel: number } };
    expect(chkBrokenBody.evidence.checkStatus).toBe('broken');
    expect(chkBrokenBody.evidence.trustLevel).toBe(0);

    // Check GitHub repo matching synthetic handle -> Trust 3 (Source-confirmed)
    const chkGh = await app.request('/api/evidence/ev-gh-repo/check', {
      method: 'POST',
      headers: { cookie: cookieA },
    });
    expect(chkGh.status).toBe(200);
    const chkGhBody = (await chkGh.json()) as { evidence: { trustLevel: number; checkStatus: string } };
    expect(chkGhBody.evidence.trustLevel).toBe(3);
    expect(chkGhBody.evidence.checkStatus).toBe('ok');

    // 3. One-time endorsement link -> Trust 4, rejects replay with 409
    const endLinkRes = await app.request('/api/evidence/ev-link-ok/endorse-link', {
      method: 'POST',
      headers: { cookie: cookieA },
    });
    expect(endLinkRes.status).toBe(201);
    const endLinkData = (await endLinkRes.json()) as { endorsePath: string };
    const token = endLinkData.endorsePath.split('/endorse/')[1]!;

    const subRes = await app.request(`/api/public/endorse/${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        endorserName: 'Prof. Rivera',
        relation: 'Faculty Advisor',
        note: 'Confirmed team contribution.',
      }),
    });
    expect(subRes.status).toBe(200);
    const subBody = (await subRes.json()) as { trustLabel: string };
    expect(subBody.trustLabel).toContain('identity not verified');

    const replayRes = await app.request(`/api/public/endorse/${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endorserName: 'Replay Attempt' }),
    });
    expect(replayRes.status).toBe(409);

    // Verify User A's profile evidence now shows Trust 4
    const updatedProf = await app.request('/api/career-profile', { headers: { cookie: cookieA } });
    const updatedJson = (await updatedProf.json()) as {
      careerProfile: { doc: { evidence: Array<{ id: string; trustLevel: number }> } };
    };
    const endorsedEv = updatedJson.careerProfile.doc.evidence.find((e) => e.id === 'ev-link-ok');
    expect(endorsedEv?.trustLevel).toBe(4);
  });
});
