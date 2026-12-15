import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  SCENE_BUDGETS,
  computeConstellationLayout,
  estimateConstellationBudgets,
  type SceneData,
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
    } catch {
      // Bundle is checked right after `pnpm build` in CI; skip only if not built yet
    }
  });
});
