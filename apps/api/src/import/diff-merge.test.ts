import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmptyCareerProfile, makeProvenance } from '@signalfolio/schema';
import { computeProfileMergeDiff, applyProfileMergeDecisions } from './diff-merge.js';
import { createDatabase } from '../db/client.js';
import { ensureSeeded } from '../db/seed.js';
import { LocalStorageAdapter } from '../storage/adapter.js';
import { createApp } from '../app.js';

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  if (!raw) throw new Error('Missing set-cookie header');
  return raw.split(';')[0]!;
}

describe('Phase D5 Resume Re-Import Diff & Selective Merge', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    for (const close of closers.splice(0)) {
      await close().catch(() => {});
    }
  });

  it('keeps manual items safe by default and selectively merges accepted additions/updates', () => {
    const existing = createEmptyCareerProfile('Sam Rivera', 'sam@example.invalid');
    existing.basics.headline = 'Manual Systems Lead';
    existing.projects = [
      {
        id: 'proj-hand',
        name: 'Handcrafted Kernel Lab',
        role: 'Author',
        tagline: 'Custom memory allocator',
        description: 'Manual project entry kept safe.',
        techStack: ['Rust'],
        highlights: [],
        media: [],
        featured: false,
        outcome: '40% lower latency',
        url: '',
        repoUrl: '',
        provenance: makeProvenance('typed'),
      },
    ];

    const incoming = createEmptyCareerProfile('Sam Rivera', 'sam@example.invalid');
    incoming.basics.headline = 'Software Engineer';
    incoming.projects = [
      {
        id: 'proj-new',
        name: 'StreamMesh',
        role: 'Core Engineer',
        tagline: 'SSE broker',
        description: 'Event fanout system',
        techStack: ['TypeScript'],
        highlights: [],
        media: [],
        featured: false,
        outcome: '10k msgs/s',
        url: '',
        repoUrl: '',
        provenance: makeProvenance('imported'),
      },
    ];
    incoming.activities = [
      {
        id: 'act-new',
        type: 'hackathon',
        title: 'AI Safety Hack',
        organization: 'Tech Guild',
        role: 'Winner',
        description: 'First place project',
        skills: ['TypeScript'],
        relatedProjectIds: [],
        evidenceIds: [],
        visibility: 'public',
        order: 0,
        provenance: makeProvenance('imported'),
      },
    ];

    const diff = computeProfileMergeDiff(existing, incoming);
    expect(diff.summary.new).toBeGreaterThanOrEqual(2);
    expect(diff.summary.removed).toBeGreaterThanOrEqual(1);
    const removedOp = diff.ops.find((o) => o.changeType === 'removed');
    expect(removedOp?.defaultAccept).toBe(false);

    // Apply with default decisions -> keeps existing projects & headline, adds new project & activity!
    const merged = applyProfileMergeDecisions(existing, incoming, {});
    expect(merged.basics.headline).toBe('Manual Systems Lead');
    expect(merged.projects.map((p) => p.name)).toContain('Handcrafted Kernel Lab');
    expect(merged.projects.map((p) => p.name)).toContain('StreamMesh');
    expect(merged.activities?.map((a) => a.title)).toContain('AI Safety Hack');
  });

  it('merges via HTTP API and updates CareerProfile revision without silent overwrites', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-merge-'));
    const dbCtx = await createDatabase(':memory:');
    closers.push(async () => {
      await dbCtx.close();
      await fs.rm(dir, { recursive: true, force: true });
    });
    await ensureSeeded(dbCtx);
    const app = createApp({ dbCtx, storage: new LocalStorageAdapter(path.join(dir, 'storage')) });

    const reg = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'merge@example.invalid',
        password: 'Password1234!',
        name: 'Merge Tester',
      }),
    });
    const cookie = extractCookie(reg);

    // Add manual activity
    const initialCp = (await (
      await app.request('/api/career-profile', { headers: { cookie } })
    ).json()) as { careerProfile: { doc: ReturnType<typeof createEmptyCareerProfile> } };
    const seeded = structuredClone(initialCp.careerProfile.doc);
    seeded.activities = [
      {
        id: 'act-manual',
        type: 'club_leadership',
        title: 'Robotics Club President',
        organization: 'State Tech',
        role: 'President',
        description: 'Mentored 40 freshmen',
        skills: ['Leadership'],
        relatedProjectIds: [],
        evidenceIds: [],
        visibility: 'public',
        order: 0,
        provenance: makeProvenance('typed'),
      },
    ];
    await app.request('/api/career-profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ doc: seeded }),
    });

    // Import new text resume
    const importRes = await app.request('/api/import/text', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        text: `Merge Tester\nmerge@example.invalid\n\nEXPERIENCE\nBackend Engineer — CloudLabs (2024 – Present)\n- Built Go microservices handling 20k RPS.\n\nSKILLS\nGo, TypeScript, Docker`,
      }),
    });
    const { documentId } = (await importRes.json()) as { documentId: string };

    const diffRes = await app.request(`/api/import/${documentId}/diff`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({}),
    });
    expect(diffRes.status).toBe(200);
    const diffJson = (await diffRes.json()) as { ops: Array<{ opId: string; changeType: string }> };
    expect(diffJson.ops.some((o) => o.changeType === 'new')).toBe(true);
    expect(diffJson.ops.some((o) => o.changeType === 'removed')).toBe(true);

    const mergeRes = await app.request(`/api/import/${documentId}/merge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ decisions: {} }),
    });
    expect(mergeRes.status).toBe(200);
    const mergedJson = (await mergeRes.json()) as {
      careerProfile: { doc: { activities: Array<{ title: string }>; experience: Array<{ role: string }> } };
    };
    expect(mergedJson.careerProfile.doc.activities.map((a) => a.title)).toContain(
      'Robotics Club President',
    );
    expect(mergedJson.careerProfile.doc.experience.length).toBeGreaterThanOrEqual(1);
  });
});
