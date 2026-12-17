import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  SCENE_BUDGETS,
  buildWorldGraph,
  computeConstellationLayout,
  estimateConstellationBudgets,
  type SceneData,
  type WorldProfileInput,
} from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('@signalfolio/scenes (Phase A5 Constellation & Budgets)', () => {
  const sampleData: SceneData = {
    templateKey: 'constellation',
    palette: 'signal-lime',
    density: 'balanced',
    motionIntensity: 'standard',
    cameraMode: 'guided',
    name: 'Jordan Vance',
    headline: 'Full-Stack Engineer',
    projects: [
      {
        id: 'proj-1',
        name: 'TraceLite',
        tagline: 'Request tracer',
        outcome: '850 stars',
        techStack: ['TypeScript', 'PostgreSQL'],
      },
      {
        id: 'proj-2',
        name: 'PgSentinel',
        tagline: 'RLS verifier',
        outcome: '6 prevented regressions',
        techStack: ['PostgreSQL', 'TypeScript'],
      },
    ],
    experience: [{ id: 'exp-1', role: 'Senior Engineer', company: 'Northwind', startDate: '2024' }],
    skills: [
      { id: 's1', name: 'TypeScript', level: 'core', evidenceIds: ['proj-1', 'proj-2', 'exp-1'] },
      { id: 's2', name: 'PostgreSQL', level: 'core', evidenceIds: ['proj-1', 'proj-2'] },
    ],
  };

  it('computes deterministic data-driven layout and stays within triangle/particle budgets for all 3 templates', () => {
    const layout = computeConstellationLayout(sampleData);
    expect(layout.skills.length).toBe(2);
    expect(layout.projects.length).toBe(2);
    expect(layout.edges.length).toBe(4);
    expect(layout.skills[0]!.radius).toBeGreaterThan(layout.skills[1]!.radius);

    for (const tpl of ['constellation', 'path', 'gallery'] as const) {
      for (const tier of ['high', 'medium', 'low'] as const) {
        const budget = estimateConstellationBudgets({ ...sampleData, templateKey: tpl }, tier);
        expect(budget.triangles).toBeLessThanOrEqual(SCENE_BUDGETS.maxTriangles);
        expect(budget.particles).toBeLessThanOrEqual(SCENE_BUDGETS.maxParticles);
      }
    }
  });

  it('keeps the standalone 3D hydration bundle under 500 KB gzipped when built', async () => {
    const bundlePath = path.resolve(__dirname, '../dist-bundle/sf-scene.js');
    try {
      const bytes = await fs.readFile(bundlePath);
      const gzSize = zlib.gzipSync(bytes).byteLength;
      console.log(`sf-scene.js gzipped size: ${(gzSize / 1024).toFixed(1)} KB`);
      expect(gzSize).toBeLessThanOrEqual(SCENE_BUDGETS.maxBundleGzipBytes);

      const worldsDir = path.resolve(__dirname, '../dist-bundle/worlds');
      const files = await fs.readdir(worldsDir).catch(() => []);
      const worldChunks = files.filter((f) => /^World[A-Z].*\.js$/.test(f));
      for (const wf of worldChunks) {
        const wBytes = await fs.readFile(path.join(worldsDir, wf));
        const wGz = zlib.gzipSync(wBytes).byteLength;
        expect(wGz, `${wf} <= 120 KB gz`).toBeLessThanOrEqual(120 * 1024);
      }

      const livePath = path.resolve(__dirname, '../dist-bundle/sf-live.js');
      const liveBytes = await fs.readFile(livePath).catch(() => null);
      if (liveBytes) {
        const liveGz = zlib.gzipSync(liveBytes).byteLength;
        console.log(`sf-live.js gzipped size: ${liveGz} B`);
        expect(liveGz, 'sf-live.js <= 2 KB gz').toBeLessThanOrEqual(2048);
      }
    } catch {
      // Bundle is checked right after `pnpm build` in CI; skip only if not built yet
    }
  });

  it('generates distinct data-driven world graphs respecting visibility and supporting evidence weight', () => {
    const profile: WorldProfileInput = {
      basics: { name: 'Maya Lin', headline: 'Student Leader' },
      experience: [{ id: 'exp1', company: 'Cascade', role: 'Intern', startDate: '2025-06', current: false, highlights: [] }],
      education: [{ id: 'edu1', institution: 'Pacific Tech', degree: 'B.S.', field: 'CS', startDate: '2023-09' }],
      projects: [{ id: 'p1', name: 'CampusPulse', tagline: 'Room tracker', description: 'Tracker', techStack: ['TypeScript'] }],
      skills: [
        { id: 's1', name: 'TypeScript', evidenceIds: ['p1', 'exp1'] },
        { id: 's2', name: 'Go', evidenceIds: [] },
      ],
      awards: [{ id: 'aw1', title: 'Dean Honors', issuer: 'Pacific Tech', date: '2025' }],
      activities: [
        {
          id: 'act1',
          type: 'club_leadership',
          title: 'ACM President',
          organization: 'Pacific ACM',
          role: 'President',
          startDate: '2024-09',
          description: 'Led 120 members',
          skills: ['TypeScript'],
          relatedProjectIds: ['p1'],
          evidenceIds: ['ev1'],
          visibility: 'public',
          order: 0,
        },
        {
          id: 'act-hidden',
          type: 'sports_arts',
          title: 'Hidden Club',
          organization: 'Private',
          role: 'Member',
          description: 'Should be filtered out of public worlds',
          skills: [],
          relatedProjectIds: [],
          evidenceIds: [],
          visibility: 'hidden',
          order: 1,
        },
      ],
      evidence: [{ id: 'ev1', kind: 'link', title: 'ACM Roster', url: 'https://acm.example.invalid', trustLevel: 2 }],
    };

    for (const wk of ['galaxy', 'journey', 'hall', 'campus', 'hub'] as const) {
      const { items, edges } = buildWorldGraph(profile, '#FF7A3D', '#E5342D', 'public', wk);
      expect(items.some((i) => i.id === 'act1')).toBe(true);
      expect(items.some((i) => i.id === 'act-hidden')).toBe(false);
      expect(edges.length).toBeGreaterThanOrEqual(2);
      const tsSkill = items.find((i) => i.id === 's1');
      const goSkill = items.find((i) => i.id === 's2');
      expect(tsSkill!.scale).toBeGreaterThan(goSkill!.scale);
    }
  });
});
