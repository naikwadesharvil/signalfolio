import { describe, expect, it } from 'vitest';
import { createEmptyCareerProfile, makeProvenance } from '@signalfolio/schema';
import {
  buildProfileGrowthTimeline,
  DEFAULT_ROLE_TAXONOMY,
  evaluateCareerIntelligence,
} from './intelligence.js';

describe('Phase D8 Career Intelligence & Growth View', () => {
  it('provides 15 target roles and flags unsupported skills, missing proof, and stale items honestly without fake rankings', () => {
    expect(DEFAULT_ROLE_TAXONOMY.length).toBeGreaterThanOrEqual(15);

    const doc = createEmptyCareerProfile('Alex Test', '');
    doc.experience = [
      {
        id: 'exp-old',
        company: 'OldCorp',
        role: 'Intern',
        startDate: '2018-06',
        endDate: '2019-08',
        current: false,
        summary: 'Old internship',
        highlights: [],
        provenance: makeProvenance('typed'),
      },
    ];
    doc.projects = [
      {
        id: 'p1',
        name: 'TypeScript Cache Engine',
        role: 'Author',
        tagline: 'LRU memory cache',
        description: 'Built TypeScript cache engine',
        techStack: [],
        highlights: [],
        outcome: '',
        url: '',
        repoUrl: '',
        media: [],
        featured: false,
        provenance: makeProvenance('typed'),
      },
    ];
    doc.skills = [
      {
        id: 'sk-ts',
        name: 'TypeScript',
        category: 'Languages',
        level: 'proficient',
        evidenceIds: [],
        provenance: makeProvenance('typed'),
      },
      {
        id: 'sk-orphan',
        name: 'Kubernetes',
        category: 'Infra',
        level: 'proficient',
        evidenceIds: [],
        provenance: makeProvenance('typed'),
      },
    ];

    const report = evaluateCareerIntelligence(doc, 'full-stack-engineer', undefined, 2026);
    expect(report.disclaimer.toLowerCase()).toContain('not a score');
    expect(report.unsupportedSkills.map((s) => s.name)).toContain('Kubernetes');
    expect(report.itemsWithoutEvidenceOrOutcome[0]?.id).toBe('p1');
    expect(report.staleItems[0]?.id).toBe('exp-old');

    const skillFix = report.prioritizedActions.find((a) => a.id === 'act-skill-sk-ts');
    expect(skillFix?.quickFix?.kind).toBe('link-matching-evidence');
  });

  it('builds a chronological growth timeline from Career Profile revisions', () => {
    const rev1 = createEmptyCareerProfile('Alex Test', 'a@b.invalid');
    const rev2 = structuredClone(rev1);
    rev2.activities = [
      {
        id: 'a1',
        type: 'hackathon',
        title: 'BuildFest',
        organization: 'Tech Guild',
        role: 'Builder',
        description: 'Won award',
        skills: ['React'],
        relatedProjectIds: [],
        evidenceIds: [],
        visibility: 'public',
        order: 0,
        provenance: makeProvenance('typed'),
      },
    ];
    const timeline = buildProfileGrowthTimeline([
      { revision: 2, source: 'edit', createdAt: '2026-02-01T00:00:00Z', doc: rev2 },
      { revision: 1, source: 'initial', createdAt: '2026-01-01T00:00:00Z', doc: rev1 },
    ]);
    expect(timeline.length).toBe(2);
    expect(timeline[0]?.revision).toBe(1);
    expect(timeline[1]?.activitiesCount).toBe(1);
  });
});
