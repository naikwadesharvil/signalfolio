import { describe, expect, it } from 'vitest';
import {
  MockAiProvider,
  critiquePortfolio,
  draftFromGapAnswers,
  draftRepoCaseStudy,
  improveBullet,
  verifyClaimGrounding,
} from './index.js';
import { createDefaultPortfolioDoc, createEmptyCareerProfile } from '@signalfolio/schema';

describe('@signalfolio/ai (Phase A7 Evidence-Bound Assist)', () => {
  it('strengthens weak verbs without inventing unsupported numbers', async () => {
    const provider = new MockAiProvider();
    const res = await improveBullet(
      'worked on telemetry ingestion reducing latency by 40%',
      'Northwind Telemetry backend service',
      provider,
    );
    expect(res.after.toLowerCase()).toContain('engineered');
    expect(res.after).toContain('40%');
    expect(res.status).toBe('supported');
    expect(res.sourceSpan).toContain('worked on telemetry');
  });

  it('flags invented numbers as unsupported', () => {
    const check = verifyClaimGrounding(
      'Boosted revenue by 350% across 99 regions',
      'Built customer onboarding workflow',
    );
    expect(check.supported).toBe(false);
    expect(check.ungroundedNumbers).toContain('350%');
    expect(check.ungroundedNumbers).toContain('99');
  });

  it('drafts gap-filler copy and repo case study strictly from user evidence', async () => {
    const provider = new MockAiProvider();
    const qa = await draftFromGapAnswers(
      'TraceLite',
      {
        goal: 'Make request flamegraphs inspectable in 18 KB HTML.',
        role: 'Designed zero-dependency TypeScript tracer.',
        outcome: '850 GitHub stars.',
      },
      provider,
    );
    expect(qa.status).toBe('supported');
    expect(qa.outcome).toContain('850');

    const cs = await draftRepoCaseStudy(
      {
        name: 'TraceLite',
        description: 'Zero-dependency request tracer',
        techStack: ['TypeScript', 'SQLite'],
        highlights: ['Exports flamegraphs under 18 KB'],
        repoUrl: 'https://github.com/jordan-vance-synth/tracelite',
      },
      provider,
    );
    expect(cs.highlights.every((h) => h.status === 'supported')).toBe(true);
  });

  it('produces deterministic lints plus clearly labelled AI opinion in portfolio critic', async () => {
    const provider = new MockAiProvider();
    const profile = createEmptyCareerProfile('Jordan Vance', 'jordan@example.invalid');
    profile.basics.headline = 'Distributed Systems Engineer';
    profile.projects.push({
      id: 'p1',
      name: 'TraceLite',
      tagline: 'Lightweight flamegraphs',
      description: 'Exports HTML traces.',
      outcome: '850 GitHub stars',
      techStack: ['TypeScript'],
      highlights: [],
      media: [],
      featured: true,
      provenance: [],
    });
    const portfolio = createDefaultPortfolioDoc('Jordan Vance', 'constellation');
    const critique = await critiquePortfolio(profile, portfolio, provider);
    expect(critique.score).toBeGreaterThan(0);
    expect(critique.aiSummary).toContain('Jordan Vance');
    expect(critique.items.some((i) => i.kind === 'ai-opinion')).toBe(true);
    expect(critique.items.some((i) => i.kind === 'deterministic')).toBe(true);
  });
});
