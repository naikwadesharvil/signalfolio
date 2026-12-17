import { describe, expect, it } from 'vitest';
import {
  CareerProfileDocSchema,
  PortfolioDocSchema,
  createDefaultPortfolioDoc,
  createEmptyCareerProfile,
  diffPortfolioDocs,
  fromJsonResume,
  makeProvenance,
  toJsonResume,
} from './index.js';

describe('@signalfolio/schema', () => {
  it('validates CareerProfileDoc and round-trips through JSON Resume', () => {
    const profile = CareerProfileDocSchema.parse({
      ...createEmptyCareerProfile('Jordan Vance', 'jordan.vance@example.invalid'),
      basics: {
        name: 'Jordan Vance',
        headline: 'Full-Stack Software Engineer',
        summary: 'Builds TypeScript web applications and Postgres developer tools.',
        email: 'jordan.vance@example.invalid',
        location: 'Seattle, WA',
        website: 'https://jordan-vance.example.invalid',
        links: [
          {
            id: 'link-gh',
            label: 'GitHub',
            url: 'https://github.com/jordan-vance-synth',
            kind: 'github',
            provenance: makeProvenance('typed'),
          },
        ],
        provenance: makeProvenance('typed'),
      },
      experience: [
        {
          id: 'exp-1',
          company: 'Northwind Telemetry',
          role: 'Senior Software Engineer',
          startDate: '2024-01',
          current: true,
          highlights: [
            {
              id: 'h-1',
              text: 'Reduced p95 ingestion latency from 420ms to 110ms.',
              provenance: makeProvenance('imported', { span: 'line 11' }),
            },
          ],
          provenance: makeProvenance('imported'),
        },
      ],
      projects: [
        {
          id: 'proj-1',
          name: 'TraceLite',
          tagline: 'Lightweight TypeScript request tracer',
          description: 'Zero-dependency flamegraph export to standalone HTML.',
          role: 'Author',
          outcome: '850 GitHub stars and 12 community contributors',
          repoUrl: 'https://github.com/jordan-vance-synth/tracelite',
          techStack: ['TypeScript', 'SQLite'],
          featured: true,
          provenance: makeProvenance('github'),
        },
      ],
      skills: [
        {
          id: 'skill-1',
          name: 'TypeScript',
          category: 'Languages',
          level: 'core',
          evidenceIds: ['proj-1', 'exp-1'],
          provenance: makeProvenance('imported'),
        },
      ],
    });

    const jsonResume = toJsonResume(profile);
    expect(jsonResume.basics.name).toBe('Jordan Vance');
    expect(jsonResume.work?.[0]?.name).toBe('Northwind Telemetry');
    expect(jsonResume.projects?.[0]?.name).toBe('TraceLite');

    const roundTripped = fromJsonResume(jsonResume);
    expect(roundTripped.basics.name).toBe('Jordan Vance');
    expect(roundTripped.basics.headline).toBe('Full-Stack Software Engineer');
    expect(roundTripped.experience[0]?.company).toBe('Northwind Telemetry');
    expect(roundTripped.experience[0]?.highlights[0]?.text).toContain('420ms to 110ms');
    expect(roundTripped.projects[0]?.name).toBe('TraceLite');
    expect(roundTripped.skills[0]?.name).toBe('TypeScript');
  });

  it('rejects malformed portfolio documents', () => {
    expect(() =>
      PortfolioDocSchema.parse({
        title: '',
        templateKey: 'unknown-template',
      }),
    ).toThrow();

    const valid = createDefaultPortfolioDoc('Jordan Vance Portfolio');
    expect(valid.sections.length).toBeGreaterThanOrEqual(6);
    expect(valid.defaultMode).toBe('recruiter');
  });

  it('computes field-level portfolio diffs across theme, sections, SEO, and claims', () => {
    const base = createDefaultPortfolioDoc('Jordan Vance', 'constellation');
    const next = structuredClone(base);
    next.templateKey = 'gallery';
    next.palette = 'electric-cool';
    next.seo = { title: 'Jordan — Systems', description: 'Latency and telemetry engineering work.' };
    next.sections[1]!.visible = false;
    next.claims.push({
      id: 'c1',
      section: 'projects',
      fieldPath: 'projects[0].outcome',
      text: 'Cut p95 by 40%',
      status: 'supported',
    });

    const diffs = diffPortfolioDocs(base, next);
    expect(diffs.some((d) => d.field === 'templateKey' && d.before === 'constellation' && d.after === 'gallery')).toBe(true);
    expect(diffs.some((d) => d.field === 'palette' && d.after === 'electric-cool')).toBe(true);
    expect(diffs.some((d) => d.field === 'seo.title')).toBe(true);
    expect(diffs.some((d) => d.field.endsWith('.visible') && d.before === 'Visible' && d.after === 'Hidden')).toBe(true);
    expect(diffs.some((d) => d.field === 'claims')).toBe(true);
  });

  it('migrates legacy 1.0.0 profiles to 1.1.0 and round-trips activities & evidence', () => {
    const legacy = {
      schemaVersion: '1.0.0',
      basics: { name: 'Maya Lin', headline: 'CS Student', summary: '', email: '', links: [], provenance: [] },
      experience: [],
      education: [],
      projects: [],
      skills: [],
      awards: [],
      journal: [],
    };
    const migrated = CareerProfileDocSchema.parse(legacy);
    expect(migrated.schemaVersion).toBe('1.1.0');
    expect(migrated.activities).toEqual([]);
    expect(migrated.evidence).toEqual([]);

    migrated.activities.push({
      id: 'act-1',
      type: 'hackathon',
      title: 'TreeHacks Best Systems Hack',
      organization: 'Stanford ACM',
      role: 'Team Lead',
      startDate: '2026-02',
      description: 'Built edge-cached graph visualizer in 36 hours.',
      impact: 'Placed 1st of 140 teams',
      skills: ['TypeScript', 'Three.js'],
      relatedProjectIds: [],
      evidenceIds: ['ev-1'],
      visibility: 'public',
      order: 0,
      provenance: makeProvenance('typed'),
    });
    migrated.evidence.push({
      id: 'ev-1',
      kind: 'link',
      title: 'Devpost Submission',
      url: 'https://devpost.example.invalid/treehacks',
      trustLevel: 2,
      checkStatus: 'ok',
    });

    const jr = toJsonResume(migrated);
    const back = fromJsonResume(jr);
    expect(back.activities).toHaveLength(1);
    expect(back.activities[0]?.title).toBe('TreeHacks Best Systems Hack');
    expect(back.evidence[0]?.trustLevel).toBe(2);
  });
});
