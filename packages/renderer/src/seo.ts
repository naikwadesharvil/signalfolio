import type { CareerProfileDoc, PortfolioDoc } from '@signalfolio/schema';
import { escapeHtml, sanitizeUrl } from './security.js';

export function buildJsonLd(
  profile: CareerProfileDoc,
  portfolio: PortfolioDoc,
  canonicalUrl: string,
): Record<string, unknown> {
  const sameAs = profile.basics.links
    .map((l) => sanitizeUrl(l.url))
    .filter((u): u is string => Boolean(u));

  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: canonicalUrl,
    name: portfolio.seo.title || `${profile.basics.name} — Portfolio`,
    description: portfolio.seo.description || profile.basics.headline,
    mainEntity: {
      '@type': 'Person',
      name: profile.basics.name,
      jobTitle: profile.basics.headline || undefined,
      description: profile.basics.summary || undefined,
      sameAs,
      knowsAbout: profile.skills.map((s) => s.name),
    },
    hasPart: profile.projects.map((p) => ({
      '@type': 'CreativeWork',
      name: p.name,
      description: p.description || p.tagline,
      url: sanitizeUrl(p.url || p.repoUrl) ?? undefined,
    })),
  };
}

export function renderOgSvg(profile: CareerProfileDoc, portfolio: PortfolioDoc): string {
  const name = escapeHtml(profile.basics.name);
  const headline = escapeHtml(
    (profile.basics.headline || portfolio.seo.description || 'Interactive 3D Portfolio').slice(0, 78),
  );
  const stats = `${profile.projects.length} projects · ${profile.skills.length} skills · ${portfolio.templateKey}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="glow" cx="78%" cy="32%" r="55%">
      <stop offset="0%" stop-color="#C6F24E" stop-opacity="0.22"/>
      <stop offset="60%" stop-color="#7C9CFF" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#07080B" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="#07080B"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect x="44" y="44" width="1112" height="542" rx="24" fill="#0E1117" stroke="rgba(255,255,255,0.12)" stroke-width="1.5"/>
  <circle cx="96" cy="100" r="8" fill="#C6F24E"/>
  <text x="120" y="106" fill="#8A93A6" font-family="ui-monospace, monospace" font-size="18" letter-spacing="3">SIGNALFOLIO · OBSIDIAN &amp; SIGNAL</text>
  <text x="90" y="280" fill="#E8EAF0" font-family="system-ui, -apple-system, sans-serif" font-size="68" font-weight="700">${name}</text>
  <text x="90" y="346" fill="#8A93A6" font-family="system-ui, -apple-system, sans-serif" font-size="30">${headline}</text>
  <rect x="90" y="454" width="420" height="48" rx="10" fill="#151A23" stroke="rgba(255,255,255,0.12)"/>
  <text x="112" y="485" fill="#C6F24E" font-family="ui-monospace, monospace" font-size="20">${escapeHtml(stats)}</text>
</svg>`;
}

export function renderSitemapXml(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  const today = new Date().toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeHtml(clean)}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${escapeHtml(clean)}/?mode=recruiter</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>
</urlset>`;
}

export function renderRobotsTxt(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  return `User-agent: *
Allow: /

Sitemap: ${clean}/sitemap.xml
`;
}
