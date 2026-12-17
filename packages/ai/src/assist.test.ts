import { describe, expect, it } from 'vitest';
import {
  MockAiProvider,
  critiquePortfolio,
  draftActivityFromThreeQuestions,
  draftFromGapAnswers,
  draftRepoCaseStudy,
  extractClaimsFromProfile,
  improveBullet,
  parseQuickCaptureActivity,
  verifyClaimGrounding,
} from './index.js';
import {
  createDefaultPortfolioDoc,
  createEmptyCareerProfile,
  makeProvenance,
} from '@signalfolio/schema';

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

  it('enforces evidence rule on invented dates, awards, rankings, and percentages in activities', async () => {
    const grounding = verifyClaimGrounding(
      'Won 1st place Gold prize in Jan 2026 with 95% accuracy.',
      'Organized weekend coding meetup with peers.',
    );
    expect(grounding.supported).toBe(false);
    expect(grounding.ungroundedTokens.join(' ').toLowerCase()).toContain('95%');
    expect(grounding.ungroundedTokens.join(' ').toLowerCase()).toContain('1st');
    expect(grounding.ungroundedTokens.join(' ').toLowerCase()).toContain('jan 2026');

    const provider = new MockAiProvider();
    const drafted = await draftActivityFromThreeQuestions(
      {
        type: 'club_leadership',
        title: 'ACM Chapter President',
        organization: 'Pacific Tech',
        answers: {
          goal: 'Run weekly systems talks for 120 students',
          role: 'Chapter President',
          outcome: 'Hosted 8 workshops in 2025',
        },
        knownSkills: ['TypeScript', 'Systems'],
      },
      provider,
    );
    expect(drafted.status).toBe('supported');
    expect(drafted.impact).toContain('8');

    const captured = await parseQuickCaptureActivity(
      {
        rawText:
          'Subject: Congratulations! AWS Certified Cloud Practitioner awarded by Amazon Web Services in May 2025.\nhttps://credly.example.invalid/badges/123',
      },
      provider,
    );
    expect(captured.activity.type).toBe('certification');
    expect(captured.suggestedEvidence?.url).toBe('https://credly.example.invalid/badges/123');
    expect(captured.status).toBe('supported');

    const profile = createEmptyCareerProfile('Jordan', 'jordan@example.invalid');
    profile.activities.push({
      id: 'act-hallucinated',
      type: 'hackathon',
      title: 'Local Hackathon',
      organization: 'City Lab',
      role: 'Builder',
      description: 'Built prototype app.',
      impact: 'Won 1st place out of 500 teams in 2026',
      skills: [],
      relatedProjectIds: [],
      evidenceIds: [],
      visibility: 'public',
      order: 0,
      provenance: makeProvenance('ai-suggested', { span: 'Built prototype app.' }),
    });
    const claims = extractClaimsFromProfile(profile);
    expect(claims.some((c) => c.section === 'activities' && c.status === 'unsupported')).toBe(true);
  });
});
