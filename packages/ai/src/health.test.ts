import { describe, expect, it } from 'vitest';
import { createDefaultPortfolioDoc, createEmptyCareerProfile } from '@signalfolio/schema';
import { applyHealthFix, evaluatePortfolioHealth } from './health.js';

describe('evaluatePortfolioHealth & applyHealthFix', () => {
  it('flags missing email, malformed URLs, weak verbs, missing alt text, and short SEO metadata, then fixes deterministically', () => {
    const profile = createEmptyCareerProfile('Alex Rivera');
    profile.basics.email = '';
    profile.basics.website = 'alexrivera.dev';
    profile.experience = [
      {
        id: 'exp-1',
        company: 'Northstar Systems',
        role: 'Senior Engineer',
        startDate: '2023-01',
        current: true,
        highlights: [
          {
            id: 'h-1',
            text: 'worked on checkout pipeline reducing latency by 38%',
            provenance: [],
          },
        ],
        provenance: [],
      },
    ];
    profile.projects = [
      {
        id: 'proj-1',
        name: 'PulseTrace',
        tagline: 'OpenTelemetry flamegraph viewer',
        description: 'Built flamegraph collector.',
        url: 'pulsetrace.io',
        techStack: ['Rust', 'WebGL'],
        highlights: [
          {
            id: 'ph-1',
            text: 'helped build trace ingestion server for 12k spans/s',
            provenance: [],
          },
        ],
        media: [{ id: 'm-1', url: '/img/trace.png', alt: '' }],
        featured: true,
        provenance: [],
      },
    ];

    const portfolio = createDefaultPortfolioDoc('Alex', 'constellation');
    portfolio.seo = { title: 'Alex', description: 'Short' };

    const initial = evaluatePortfolioHealth(profile, portfolio, {
      estimatedHtmlBytes: 11200,
      fallbackEmail: 'alex@example.local',
    });

    expect(initial.score).toBeLessThan(85);
    expect(initial.checks.find((c) => c.id === 'contact-method')?.status).toBe('warn');
    expect(initial.checks.find((c) => c.id === 'valid-links')?.status).toBe('fail');
    expect(initial.checks.find((c) => c.id === 'media-alt-text')?.status).toBe('fail');
    expect(initial.checks.find((c) => c.id === 'strong-verbs')?.status).toBe('warn');
    expect(initial.checks.find((c) => c.id === 'seo-metadata')?.status).toBe('fail');

    let curProfile = profile;
    let curPortfolio = portfolio;
    for (const id of [
      'contact-method',
      'valid-links',
      'media-alt-text',
      'strong-verbs',
      'seo-metadata',
    ] as const) {
      const res = applyHealthFix(curProfile, curPortfolio, id, {
        fallbackEmail: 'alex@example.local',
      });
      curProfile = res.profile;
      curPortfolio = res.portfolio;
    }

    const after = evaluatePortfolioHealth(curProfile, curPortfolio, {
      estimatedHtmlBytes: 11200,
      fallbackEmail: 'alex@example.local',
    });

    expect(after.score).toBe(100);
    expect(after.grade).toBe('Strong');
    expect(curProfile.basics.website).toBe('https://alexrivera.dev');
    expect(curProfile.projects[0]?.url).toBe('https://pulsetrace.io');
    expect(curProfile.projects[0]?.media[0]?.alt).toContain('PulseTrace');
    expect(curProfile.experience[0]?.highlights[0]?.text).toBe(
      'Engineered checkout pipeline reducing latency by 38%',
    );
    expect(curProfile.projects[0]?.highlights[0]?.text).toBe(
      'Partnered to build trace ingestion server for 12k spans/s',
    );
  });
});
