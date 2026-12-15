import { describe, expect, it } from 'vitest';
import { createEmptyCareerProfile, makeProvenance } from '@signalfolio/schema';
import { MockAiProvider, tailorProfileForJob } from './index.js';

describe('@signalfolio/ai (Phase B2 Job-Tailored Reordering)', () => {
  it('reorders existing projects strictly from JD overlap without inventing content', async () => {
    const profile = createEmptyCareerProfile('Jordan Vance', 'jordan@example.invalid');
    profile.projects.push(
      {
        id: 'proj-ui',
        name: 'PixelGrid',
        tagline: 'CSS grid builder',
        description: 'Frontend layout tool',
        techStack: ['CSS', 'HTML'],
        highlights: [],
        media: [],
        featured: true,
        provenance: makeProvenance('typed'),
      },
      {
        id: 'proj-rls',
        name: 'PgSentinel',
        tagline: 'PostgreSQL Row-Level Security verifier',
        description: 'Automated multi-tenant Postgres security harness',
        outcome: 'Prevented 6 regressions',
        techStack: ['PostgreSQL', 'Drizzle ORM', 'TypeScript'],
        highlights: [],
        media: [],
        featured: true,
        provenance: makeProvenance('typed'),
      },
    );

    const result = await tailorProfileForJob(
      profile,
      'Database Security Engineer',
      'Boreal DB',
      'Seeking an engineer experienced in PostgreSQL, Row-Level Security, multi-tenant Postgres, and TypeScript.',
      new MockAiProvider(),
    );

    // Strictly existing IDs only
    expect(result.projectIds).toEqual(['proj-rls', 'proj-ui']);
    expect(result.projectDiff[0]?.id).toBe('proj-rls');
    expect(result.projectDiff[0]?.beforeRank).toBe(2);
    expect(result.projectDiff[0]?.afterRank).toBe(1);
    expect(result.matchedKeywords).toContain('postgresql');
  });
});
