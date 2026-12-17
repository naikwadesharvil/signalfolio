import type { CareerProfileDoc, PortfolioDoc } from '@signalfolio/schema';
import { escapeHtml, sanitizeUrl } from './security.js';
import { CINEMATIC_ACCENT_PAIRS, resolveCinematicConfig } from './cinematic-helpers.js';

export function buildJsonLd(
  profile: CareerProfileDoc,
  portfolio: PortfolioDoc,
  canonicalUrl: string,
): Record<string, unknown> {
  const sameAs = [
    sanitizeUrl(profile.basics.website),
    ...profile.basics.links.map((l) => sanitizeUrl(l.url)),
  ].filter((u): u is string => Boolean(u));

  const mainEntity: Record<string, unknown> = {
    '@type': 'Person',
    name: profile.basics.name,
  };
  if (profile.basics.headline) mainEntity.jobTitle = profile.basics.headline;
  if (profile.basics.summary) mainEntity.description = profile.basics.summary;
  if (profile.basics.email) mainEntity.email = `mailto:${profile.basics.email}`;
  if (sameAs.length > 0) mainEntity.sameAs = sameAs;
  if (profile.skills.length > 0) mainEntity.knowsAbout = profile.skills.map((s) => s.name);
  if (profile.basics.location) {
    mainEntity.homeLocation = { '@type': 'Place', name: profile.basics.location };
  }
  if (profile.education.length > 0) {
    mainEntity.alumniOf = profile.education.map((ed) => ({
      '@type': 'EducationalOrganization',
      name: ed.institution,
    }));
  }

  const out: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: canonicalUrl,
    name: portfolio.seo.title || `${profile.basics.name} — Portfolio`,
    mainEntity,
  };
  const desc = portfolio.seo.description || profile.basics.headline;
  if (desc) out.description = desc;
  if (profile.projects.length > 0) {
    out.hasPart = profile.projects.map((p) => {
      const work: Record<string, unknown> = {
        '@type': 'CreativeWork',
        name: p.name,
      };
      const wDesc = p.description || p.tagline;
      if (wDesc) work.description = wDesc;
      const wUrl = sanitizeUrl(p.url || p.repoUrl);
      if (wUrl) work.url = wUrl;
      return work;
    });
  }
  return out;
}

export function renderOgSvg(profile: CareerProfileDoc, portfolio: PortfolioDoc): string {
  if (portfolio.templateKey === 'cinematic') {
    const cfg = resolveCinematicConfig(portfolio.cinematic);
    const accent = CINEMATIC_ACCENT_PAIRS[cfg.accentPair] ?? CINEMATIC_ACCENT_PAIRS['red-orange'];
    const nameParts = profile.basics.name.trim().split(/\s+/);
    const first = escapeHtml((nameParts[0] || profile.basics.name).toUpperCase());
    const rest = escapeHtml(nameParts.slice(1).join(' ').toUpperCase());
    const headline = escapeHtml(
      (profile.basics.headline || portfolio.seo.description || '').slice(0, 74),
    );
    const metaItems = [
      profile.projects.length > 0 ? `${profile.projects.length} PROJECTS` : '',
      profile.skills.length > 0 ? `${profile.skills.length} SKILLS` : '',
      profile.basics.location ? profile.basics.location.toUpperCase() : '',
    ]
      .filter(Boolean)
      .join(' · ');

    // Subtle procedural dot matrix silhouette on right if user portrait points exist, else kinetic star-dust dots
    const dotGroup: string[] = [];
    if (profile.basics.portrait?.pointsB64 && profile.basics.portrait.pointCount > 0) {
      for (let i = 0; i < 64; i += 1) {
        const col = i % 8;
        const row = Math.floor(i / 8);
        const cx = 860 + col * 32;
        const cy = 120 + row * 46;
        const dist = Math.hypot(col - 3.5, row - 3.3);
        const r = Math.max(1.8, (5.2 - dist * 0.9)).toFixed(1);
        const op = Math.max(0.14, 0.85 - dist * 0.16).toFixed(2);
        dotGroup.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#F4F4F5" fill-opacity="${op}"/>`);
      }
    } else {
      for (let i = 0; i < 24; i += 1) {
        const cx = 780 + ((i * 53) % 340);
        const cy = 110 + ((i * 71) % 390);
        const isAcc = i % 6 === 0;
        dotGroup.push(
          `<circle cx="${cx}" cy="${cy}" r="${isAcc ? 3 : 2}" fill="${isAcc ? accent.accent : '#8C8C95'}" fill-opacity="0.72"/>`,
        );
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="topHalo" cx="50%" cy="0%" r="72%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.1"/>
      <stop offset="100%" stop-color="#050506" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="silver" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="60%" stop-color="#C9CCD6"/>
      <stop offset="100%" stop-color="#6E7280"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="#050506"/>
  <rect width="1200" height="630" fill="url(#topHalo)"/>
  <line x1="0" y1="84" x2="1200" y2="84" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
  <line x1="0" y1="84" x2="460" y2="84" stroke="${accent.struct}" stroke-width="3"/>
  <text x="64" y="54" fill="#8C8C95" font-family="system-ui, sans-serif" font-size="16" letter-spacing="4">${escapeHtml(profile.basics.name.toUpperCase())}</text>
  ${dotGroup.join('')}
  <text x="64" y="310" fill="url(#silver)" font-family="system-ui, sans-serif" font-size="118" font-weight="800" letter-spacing="-3">${first}</text>
  ${rest ? `<text x="68" y="366" fill="#F4F4F5" font-family="system-ui, sans-serif" font-size="34" font-weight="600" letter-spacing="4">${rest}</text>` : ''}
  ${headline ? `<text x="68" y="428" fill="#8C8C95" font-family="system-ui, sans-serif" font-size="24">${headline}</text>` : ''}
  ${metaItems ? `<rect x="68" y="492" width="460" height="44" fill="#0C0C0E" stroke="rgba(255,255,255,0.12)"/><text x="88" y="520" fill="${accent.accent}" font-family="ui-monospace, monospace" font-size="16" letter-spacing="2">${escapeHtml(metaItems)}</text>` : ''}
</svg>`;
  }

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
