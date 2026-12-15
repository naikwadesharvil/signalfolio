import { describe, expect, it } from 'vitest';
import {
  MockAiProvider,
  draftFromGapAnswers,
  draftRepoCaseStudy,
  improveBullet,
  verifyClaimGrounding,
} from './index.js';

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
});
