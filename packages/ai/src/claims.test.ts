import { describe, expect, it } from 'vitest';
import { createEmptyCareerProfile, makeProvenance } from '@signalfolio/schema';
import { extractClaimsFromProfile } from './claims.js';

describe('@signalfolio/ai (Phase B4 Claims Extraction)', () => {
  it('marks grounded AI-accepted highlights supported and ungrounded AI suggestions unsupported', () => {
    const profile = createEmptyCareerProfile('Jordan Vance', 'jordan@example.invalid');
    profile.experience.push({
      id: 'e1',
      company: 'Northwind',
      role: 'Engineer',
      startDate: '2024',
      current: true,
      highlights: [
        {
          id: 'h-ok',
          text: 'Engineered ingestion service cutting p95 latency by 40%.',
          provenance: makeProvenance('ai-accepted', {
            ref: 'ai-improve',
            span: 'worked on ingestion service cutting p95 latency by 40%',
          }),
        },
        {
          id: 'h-bad',
          text: 'Scaled cluster to 999 nodes globally.',
          provenance: makeProvenance('ai-suggested', {
            ref: 'ai-draft',
            span: 'Maintained cluster',
          }),
        },
      ],
      provenance: makeProvenance('typed'),
    });

    const claims = extractClaimsFromProfile(profile);
    expect(claims.length).toBe(2);
    expect(claims.find((c) => c.id.includes('h-ok'))?.status).toBe('supported');
    expect(claims.find((c) => c.id.includes('h-bad'))?.status).toBe('unsupported');
  });
});
