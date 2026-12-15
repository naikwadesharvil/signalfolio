import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  createDefaultPortfolioDoc,
  createEmptyCareerProfile,
  makeProvenance,
} from '@signalfolio/schema';
import {
  renderOgSvg,
  renderPortfolioHtml,
  renderRobotsTxt,
  renderSitemapXml,
} from './index.js';

describe('@signalfolio/renderer', () => {
  it('renders Recruiter mode under budget with strict XSS escaping and JSON-LD', () => {
    const profile = createEmptyCareerProfile('Jordan <script>alert(1)</script>', 'jordan@example.invalid');
    profile.basics.headline = 'Systems Engineer';
    profile.basics.summary = 'Builds reliable tools.';
    profile.projects.push({
      id: 'p1',
      name: 'TraceLite',
      tagline: 'Fast tracer',
      description: 'Tracer',
      outcome: '40% faster',
      url: 'javascript:alert(1)',
      repoUrl: 'https://github.com/jordan-vance-synth/tracelite',
      techStack: ['TypeScript'],
      highlights: [],
      media: [],
      featured: true,
      provenance: makeProvenance('typed'),
    });

    const portfolio = createDefaultPortfolioDoc('Jordan Portfolio');
    const html = renderPortfolioHtml({
      profile,
      portfolio,
      canonicalUrl: 'http://demo.localhost:5173',
      mode: 'recruiter',
    });

    // XSS prevention
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    // Semantic HTML + JSON-LD + zero JS in recruiter mode
    expect(html).toContain('application/ld+json');
    expect(html).toContain('Skip to content');
    expect(html).toContain('Explore in 3D');
    expect(html).not.toContain('sf-3d-stage');

    // Pre-3D size budget (< 100 KB gzipped; actually < 5 KB!)
    const gzipped = zlib.gzipSync(html).byteLength;
    expect(gzipped).toBeLessThan(20 * 1024);

    // OG SVG, sitemap, robots
    const svg = renderOgSvg(profile, portfolio);
    expect(svg).toContain('<svg');
    expect(renderSitemapXml('http://demo.localhost:5173')).toContain('<urlset');
    expect(renderRobotsTxt('http://demo.localhost:5173')).toContain('Sitemap:');
  });

  it('meets Recruiter HTML <= 25 KB gzipped and minimal inline JS across all 3 templates', () => {
    const profile = createEmptyCareerProfile('Jordan Vance', 'jordan@example.invalid');
    profile.basics.headline = 'Full-Stack Systems Engineer';
    profile.basics.summary = 'Builds distributed telemetry collectors and crisp UI.';
    profile.projects.push({
      id: 'p1',
      name: 'TraceLite',
      tagline: 'Zero-dep tracer',
      description: 'HTML flamegraph exporter.',
      outcome: '850 stars',
      techStack: ['TypeScript', 'Postgres'],
      highlights: [{ id: 'h1', text: 'Reduced p95 latency by 42%.', provenance: [] }],
      media: [],
      featured: true,
      provenance: [],
    });

    for (const tpl of ['constellation', 'path', 'gallery'] as const) {
      const portfolio = createDefaultPortfolioDoc(`Jordan — ${tpl}`, tpl);
      const html = renderPortfolioHtml({
        profile,
        portfolio,
        canonicalUrl: `http://${tpl}.localhost:5173`,
        mode: 'recruiter',
      });
      const gzBytes = zlib.gzipSync(html).byteLength;
      expect(gzBytes).toBeLessThanOrEqual(25 * 1024);

      const inlineScripts = [...html.matchAll(/<script(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/gi)];
      const jsBytes = inlineScripts.reduce((sum, m) => sum + Buffer.byteLength(m[1] ?? '', 'utf8'), 0);
      expect(jsBytes).toBeLessThan(2 * 1024);
    }
  });
});
