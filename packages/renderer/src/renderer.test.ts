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

  it('renders Cinematic flagship template with tokens, self-hosted fonts, strict empty omission, and Recruiter fallback', () => {
    const profile = createEmptyCareerProfile('Elena Rostova', 'elena@example.invalid');
    profile.basics.headline = 'Principal Systems Architect';
    profile.basics.summary = 'Scaled telemetry pipelines to 18M events/sec across 42 clusters.';
    profile.projects.push({
      id: 'proj-1',
      name: 'VortexCore',
      tagline: 'Lock-free ring buffer telemetry engine',
      description: 'Written in Rust.',
      outcome: '40% lower tail latency',
      techStack: ['Rust', 'WebGL2'],
      highlights: [],
      media: [],
      featured: true,
      provenance: [],
    });

    const portfolio = createDefaultPortfolioDoc('Elena Rostova');
    expect(portfolio.templateKey).toBe('cinematic');

    const html = renderPortfolioHtml({
      profile,
      portfolio,
      canonicalUrl: 'http://elena.localhost:5173',
      mode: 'immersive',
      cinematicScriptUrl: '/sf-scene/sf-cinematic.js',
    });

    expect(html).toContain('data-template="cinematic"');
    expect(html).toContain('#050506');
    expect(html).toContain('/sf-fonts/syne-latin-800-normal.woff2');
    expect(html).toContain('VortexCore');
    expect(html).toContain('Featured');
    // Awards & Experience are empty -> omitted completely from HTML
    expect(html).not.toContain('id="awards"');
    expect(html).not.toContain('id="experience"');
    // Pre-JS gzip size stays well under 100 KB budget
    const gzBytes = zlib.gzipSync(html).byteLength;
    expect(gzBytes).toBeLessThan(40 * 1024);

    // Without email, Send email / Copy email are omitted cleanly
    const noEmailProf = createEmptyCareerProfile('Alex Minimal', '');
    noEmailProf.basics.website = 'https://alex.example.invalid';
    noEmailProf.awards.push({
      id: 'aw1',
      title: 'Best Systems Paper',
      issuer: 'Systems Conf',
      date: '2026',
      provenance: [],
    });
    const noEmailHtml = renderPortfolioHtml({
      profile: noEmailProf,
      portfolio,
      canonicalUrl: 'http://alex.localhost:5173',
      mode: 'immersive',
    });
    expect(noEmailHtml).toContain('id="awards"');
    expect(noEmailHtml).toContain('Best Systems Paper');
    expect(noEmailHtml).toContain('id="contact"');
    expect(noEmailHtml).not.toContain('Send email');
    expect(noEmailHtml).not.toContain('Copy email');
    // JSON-LD omits empty headline/experience/links cleanly
    expect(noEmailHtml).not.toContain('"jobTitle"');
    expect(noEmailHtml).not.toContain('"worksFor"');

    // Cinematic OG SVG matches #050506 dark canvas with user hero name
    const cinOg = renderOgSvg(profile, portfolio);
    expect(cinOg).toContain('#050506');
    expect(cinOg).toContain('ELENA ROSTOVA');
  });
});
