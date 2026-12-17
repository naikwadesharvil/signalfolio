import {
  ACTIVITY_TYPE_LABELS,
  EVIDENCE_TRUST_LABELS,
  type CareerProfileDoc,
  type DeliveryMode,
  type PalettePreset,
  type PortfolioDoc,
} from '@signalfolio/schema';
import { escapeHtml, safeJsonForScript, sanitizeUrl } from './security.js';
import { buildJsonLd } from './seo.js';
import { renderCinematicHtml } from './render-cinematic.js';

export interface RenderPortfolioOptions {
  profile: CareerProfileDoc;
  portfolio: PortfolioDoc;
  canonicalUrl: string;
  mode?: DeliveryMode;
  ogImageUrl?: string;
  sceneScriptUrl?: string;
  cinematicScriptUrl?: string;
  gameScriptUrl?: string;
  worldScriptUrl?: string;
  liveScriptUrl?: string;
  livePortfolioId?: string;
  liveSubdomain?: string;
  fontBaseUrl?: string;
  analyticsEndpoint?: string;
  shareToken?: string;
  tailoredLabel?: string;
  sectionOrderOverride?: string[];
  highlightedProjectIds?: string[];
  highlightedActivityIds?: string[];
  reportEndpoint?: string;
  reportSubdomain?: string;
}

const PALETTE_ACCENTS: Record<PalettePreset, { accent: string; secondary: string }> = {
  'signal-lime': { accent: '#C6F24E', secondary: '#7C9CFF' },
  'electric-cool': { accent: '#7C9CFF', secondary: '#4FE3A1' },
  'amber-forge': { accent: '#FFB454', secondary: '#C6F24E' },
  'crimson-pulse': { accent: '#FF6B6B', secondary: '#7C9CFF' },
};

export function renderPortfolioHtml(opts: RenderPortfolioOptions): string {
  const { profile, portfolio, canonicalUrl } = opts;
  const activeMode: DeliveryMode = opts.mode ?? portfolio.defaultMode ?? 'recruiter';
  if (activeMode === 'immersive' && portfolio.templateKey === 'cinematic') {
    return renderCinematicHtml(opts);
  }
  const palette = PALETTE_ACCENTS[portfolio.palette] ?? PALETTE_ACCENTS['signal-lime'];

  const seoTitle = escapeHtml(portfolio.seo.title || `${profile.basics.name} — Portfolio`);
  const seoDesc = escapeHtml(
    portfolio.seo.description || profile.basics.headline || profile.basics.summary.slice(0, 155),
  );
  const ogUrl = escapeHtml(opts.ogImageUrl || `${canonicalUrl.replace(/\/+$/, '')}/og.svg`);
  const jsonLd = safeJsonForScript(buildJsonLd(profile, portfolio, canonicalUrl));

  const visibleSections = [...portfolio.sections]
    .filter((s) => s.visible)
    .sort((a, b) => a.order - b.order);

  const orderedProjects = opts.highlightedProjectIds?.length
    ? [
        ...opts.highlightedProjectIds
          .map((id) => profile.projects.find((p) => p.id === id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p)),
        ...profile.projects.filter((p) => !opts.highlightedProjectIds?.includes(p.id)),
      ]
    : profile.projects;

  const isImmersive = activeMode === 'immersive';
  const otherMode: DeliveryMode = isImmersive ? 'recruiter' : 'immersive';
  const toggleHref = `?mode=${otherMode}${opts.shareToken ? `&token=${encodeURIComponent(opts.shareToken)}` : ''}`;

  const baseActivities = (profile.activities ?? [])
    .filter((a) => (isImmersive ? a.visibility === 'public' : a.visibility !== 'hidden'))
    .sort((a, b) => a.order - b.order);

  const orderedActivities = opts.highlightedActivityIds?.length
    ? [
        ...opts.highlightedActivityIds
          .map((id) => baseActivities.find((a) => a.id === id))
          .filter((a): a is NonNullable<typeof a> => Boolean(a)),
        ...baseActivities.filter((a) => !opts.highlightedActivityIds?.includes(a.id)),
      ]
    : baseActivities;

  const evidenceMap = new Map((profile.evidence ?? []).map((ev) => [ev.id, ev]));

  const renderSection = (kind: string, title: string, customIntro?: string): string => {
    const heading = escapeHtml(title);
    const intro = customIntro ? `<p class="intro">${escapeHtml(customIntro)}</p>` : '';

    switch (kind) {
      case 'about':
        if (!profile.basics.summary) return '';
        return `<section id="about" aria-labelledby="h-about">
          <h2 id="h-about">${heading}</h2>
          ${intro}
          <p class="lead">${escapeHtml(profile.basics.summary)}</p>
        </section>`;

      case 'projects':
        if (orderedProjects.length === 0) return '';
        return `<section id="projects" aria-labelledby="h-projects">
          <h2 id="h-projects">${heading}</h2>
          ${intro}
          <div class="grid">
            ${orderedProjects
              .map((p) => {
                const liveUrl = sanitizeUrl(p.url);
                const repoUrl = sanitizeUrl(p.repoUrl);
                return `<article class="card">
                  <div class="card-head">
                    <h3>${escapeHtml(p.name)}</h3>
                    ${p.role ? `<span class="meta">${escapeHtml(p.role)}</span>` : ''}
                  </div>
                  ${p.tagline ? `<p class="tagline">${escapeHtml(p.tagline)}</p>` : ''}
                  ${p.description && p.description !== p.tagline ? `<p class="desc">${escapeHtml(p.description)}</p>` : ''}
                  ${p.outcome ? `<p class="outcome"><strong>Outcome:</strong> ${escapeHtml(p.outcome)}</p>` : ''}
                  ${
                    p.techStack.length > 0
                      ? `<ul class="tags" aria-label="Technologies">${p.techStack
                          .map((t) => `<li>${escapeHtml(t)}</li>`)
                          .join('')}</ul>`
                      : ''
                  }
                  ${
                    liveUrl || repoUrl
                      ? `<div class="links">
                          ${liveUrl ? `<a href="${escapeHtml(liveUrl)}" rel="noopener noreferrer">Live demo ↗</a>` : ''}
                          ${repoUrl ? `<a href="${escapeHtml(repoUrl)}" rel="noopener noreferrer">Source repo ↗</a>` : ''}
                        </div>`
                      : ''
                  }
                </article>`;
              })
              .join('')}
          </div>
        </section>`;

      case 'experience':
        if (profile.experience.length === 0) return '';
        return `<section id="experience" aria-labelledby="h-experience">
          <h2 id="h-experience">${heading}</h2>
          ${intro}
          <div class="timeline">
            ${profile.experience
              .map(
                (exp) => `<article class="exp-item">
                  <div class="exp-head">
                    <div>
                      <h3>${escapeHtml(exp.role)}</h3>
                      <div class="company">${escapeHtml(exp.company)}${exp.location ? ` · ${escapeHtml(exp.location)}` : ''}</div>
                    </div>
                    <span class="dates">${escapeHtml(exp.startDate)} – ${exp.current ? 'Present' : escapeHtml(exp.endDate || '')}</span>
                  </div>
                  ${exp.summary ? `<p class="desc">${escapeHtml(exp.summary)}</p>` : ''}
                  ${
                    exp.highlights.length > 0
                      ? `<ul>${exp.highlights.map((h) => `<li>${escapeHtml(h.text)}</li>`).join('')}</ul>`
                      : ''
                  }
                </article>`,
              )
              .join('')}
          </div>
        </section>`;

      case 'skills':
        if (profile.skills.length === 0) return '';
        return `<section id="skills" aria-labelledby="h-skills">
          <h2 id="h-skills">${heading}</h2>
          ${intro}
          <ul class="skills-list">
            ${profile.skills
              .map(
                (s) =>
                  `<li><span class="skill-name">${escapeHtml(s.name)}</span><span class="skill-meta">${s.evidenceIds.length} evidence</span></li>`,
              )
              .join('')}
          </ul>
        </section>`;

      case 'education':
        if (profile.education.length === 0) return '';
        return `<section id="education" aria-labelledby="h-education">
          <h2 id="h-education">${heading}</h2>
          ${intro}
          <div class="timeline">
            ${profile.education
              .map(
                (edu) => `<article class="exp-item">
                  <div class="exp-head">
                    <div>
                      <h3>${escapeHtml(edu.degree)}${edu.field ? ` in ${escapeHtml(edu.field)}` : ''}</h3>
                      <div class="company">${escapeHtml(edu.institution)}${edu.gpa ? ` · GPA ${escapeHtml(edu.gpa)}` : ''}</div>
                    </div>
                    ${edu.startDate || edu.endDate ? `<span class="dates">${escapeHtml(edu.startDate || '')}${edu.endDate ? ` – ${escapeHtml(edu.endDate)}` : ''}</span>` : ''}
                  </div>
                </article>`,
              )
              .join('')}
          </div>
        </section>`;

      case 'awards':
        if (profile.awards.length === 0) return '';
        return `<section id="awards" aria-labelledby="h-awards">
          <h2 id="h-awards">${heading}</h2>
          <ul>
            ${profile.awards
              .map(
                (a) =>
                  `<li><strong>${escapeHtml(a.title)}</strong>${a.issuer ? ` — ${escapeHtml(a.issuer)}` : ''}${a.date ? ` (${escapeHtml(a.date)})` : ''}</li>`,
              )
              .join('')}
          </ul>
        </section>`;

      case 'activities':
        if (orderedActivities.length === 0) return '';
        return `<section id="activities" aria-labelledby="h-activities">
          <h2 id="h-activities">${heading}</h2>
          ${intro}
          <div class="timeline">
            ${orderedActivities
              .map((act) => {
                const evItems = act.evidenceIds
                  .map((eid) => evidenceMap.get(eid))
                  .filter((ev): ev is NonNullable<typeof ev> => Boolean(ev));
                const highestEv = evItems.sort((a, b) => b.trustLevel - a.trustLevel)[0];
                const trustLabel = highestEv
                  ? highestEv.trustLevel === 4 && highestEv.endorsement
                    ? `Endorsed by ${highestEv.endorsement.endorserName} (identity not verified)`
                    : EVIDENCE_TRUST_LABELS[highestEv.trustLevel]
                  : EVIDENCE_TRUST_LABELS[0];
                const dates = [act.startDate, act.endDate].filter(Boolean).join(' – ');
                return `<article class="exp-item" id="item-${escapeHtml(act.id)}">
                  <div class="exp-head">
                    <div>
                      <h3>${escapeHtml(act.title)}${act.role ? ` · ${escapeHtml(act.role)}` : ''}</h3>
                      <div class="company">${escapeHtml(ACTIVITY_TYPE_LABELS[act.type])}${act.organization ? ` · ${escapeHtml(act.organization)}` : ''} · <span title="Evidence trust indicator">${escapeHtml(trustLabel)}</span></div>
                    </div>
                    ${dates ? `<span class="dates">${escapeHtml(dates)}</span>` : ''}
                  </div>
                  ${act.description ? `<p class="desc">${escapeHtml(act.description)}</p>` : ''}
                  ${act.impact ? `<p class="outcome"><strong>Impact:</strong> ${escapeHtml(act.impact)}</p>` : ''}
                  ${
                    evItems.length > 0
                      ? `<div class="links">${evItems
                          .map((ev) => {
                            const safeEvUrl = sanitizeUrl(ev.url);
                            return safeEvUrl
                              ? `<a href="${escapeHtml(safeEvUrl)}" rel="noopener noreferrer">${escapeHtml(ev.title)} ↗</a>`
                              : `<span>${escapeHtml(ev.title)}</span>`;
                          })
                          .join('')}</div>`
                      : ''
                  }
                </article>`;
              })
              .join('')}
          </div>
        </section>`;

      case 'contact': {
        const email = profile.basics.email;
        const website = sanitizeUrl(profile.basics.website);
        return `<section id="contact" aria-labelledby="h-contact">
          <h2 id="h-contact">${heading}</h2>
          <div class="contact-row">
            ${email ? `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>` : ''}
            ${website ? `<a href="${escapeHtml(website)}" rel="noopener noreferrer">Website ↗</a>` : ''}
            ${profile.basics.links
              .map((l) => {
                const u = sanitizeUrl(l.url);
                return u
                  ? `<a href="${escapeHtml(u)}" rel="noopener noreferrer">${escapeHtml(l.label)} ↗</a>`
                  : '';
              })
              .join('')}
          </div>
        </section>`;
      }

      default:
        return '';
    }
  };

  const scenePayload = isImmersive
    ? safeJsonForScript({
        templateKey: portfolio.templateKey,
        palette: portfolio.palette,
        density: portfolio.density,
        motionIntensity: portfolio.motionIntensity,
        cameraMode: portfolio.cameraMode,
        name: profile.basics.name,
        headline: profile.basics.headline,
        projects: orderedProjects.map((p) => ({
          id: p.id,
          name: p.name,
          tagline: p.tagline,
          outcome: p.outcome,
          techStack: p.techStack,
        })),
        experience: profile.experience.map((e) => ({
          id: e.id,
          role: e.role,
          company: e.company,
          startDate: e.startDate,
        })),
        skills: profile.skills.map((s) => ({
          id: s.id,
          name: s.name,
          level: s.level,
          evidenceIds: s.evidenceIds,
        })),
      })
    : '';

  return `<!doctype html>
<html lang="en" data-mode="${activeMode}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${seoTitle}</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2307080B'/%3E%3Ccircle cx='16' cy='16' r='6' fill='%23C6F24E'/%3E%3C/svg%3E" />
  <meta name="description" content="${seoDesc}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="profile" />
  <meta property="og:title" content="${seoTitle}" />
  <meta property="og:description" content="${seoDesc}" />
  <meta property="og:image" content="${ogUrl}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${seoTitle}" />
  <meta name="twitter:description" content="${seoDesc}" />
  <script type="application/ld+json">${jsonLd}</script>
  <style>
    :root {
      --bg: ${isImmersive ? '#07080B' : '#FAFAF7'};
      --surface: ${isImmersive ? '#0E1117' : '#FFFFFF'};
      --border: ${isImmersive ? 'rgba(255,255,255,0.1)' : '#E3E2DC'};
      --text: ${isImmersive ? '#E8EAF0' : '#14161A'};
      --muted: ${isImmersive ? '#9BA3B4' : '#4E5563'};
      --accent: ${isImmersive ? palette.accent : '#14161A'};
      --accent-ink: ${isImmersive ? '#0B1200' : '#FAFAF7'};
      --signal: ${palette.accent};
      --cool: ${palette.secondary};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    .skip-link {
      position: absolute;
      left: -9999px;
      top: 8px;
      background: var(--accent);
      color: var(--accent-ink);
      padding: 8px 14px;
      border-radius: 6px;
      font-weight: 600;
      z-index: 100;
    }
    .skip-link:focus { left: 16px; }
    a { color: inherit; }
    a:focus-visible, button:focus-visible {
      outline: 2px solid var(--signal);
      outline-offset: 2px;
    }
    .topbar {
      border-bottom: 1px solid var(--border);
      background: var(--surface);
      padding: 12px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: var(--muted);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: var(--signal);
      display: inline-block;
    }
    .mode-switch {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      font-weight: 600;
      text-decoration: none;
      padding: 7px 14px;
      border-radius: 8px;
      background: var(--accent);
      color: var(--accent-ink);
    }
    .container {
      max-width: 860px;
      margin: 0 auto;
      padding: 36px 24px 72px;
    }
    .hero {
      padding-bottom: 24px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 28px;
    }
    h1 {
      margin: 0;
      font-size: clamp(28px, 4vw, 42px);
      letter-spacing: -0.02em;
      line-height: 1.15;
    }
    .headline {
      margin: 8px 0 0;
      font-size: 16px;
      color: var(--muted);
    }
    .meta-line {
      margin-top: 10px;
      font-size: 13px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: var(--muted);
    }
    .tailored-pill {
      display: inline-block;
      margin-bottom: 12px;
      font-size: 11px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      padding: 3px 10px;
      border-radius: 999px;
      border: 1px solid var(--border);
      color: var(--muted);
    }
    section { margin-bottom: 32px; }
    h2 {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: var(--muted);
      margin: 0 0 14px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 6px;
    }
    h3 { margin: 0; font-size: 16px; }
    .lead { font-size: 15px; margin: 0; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 14px;
    }
    .card, .exp-item {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px;
    }
    .timeline { display: grid; gap: 12px; }
    .exp-head, .card-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }
    .company, .dates, .meta { font-size: 13px; color: var(--muted); }
    .tagline { margin: 6px 0 0; font-size: 14px; color: var(--muted); }
    .desc { margin: 8px 0 0; font-size: 14px; }
    .outcome { margin: 8px 0 0; font-size: 13px; }
    .tags, .skills-list {
      list-style: none;
      padding: 0;
      margin: 10px 0 0;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .tags li, .skills-list li {
      font-size: 12px;
      padding: 3px 9px;
      border-radius: 6px;
      border: 1px solid var(--border);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .skill-meta { color: var(--muted); margin-left: 6px; font-size: 11px; }
    .links, .contact-row {
      margin-top: 10px;
      display: flex;
      gap: 14px;
      flex-wrap: wrap;
      font-size: 13px;
    }
    .links a, .contact-row a { text-decoration: underline; text-underline-offset: 3px; }
    ul { padding-left: 18px; margin: 8px 0 0; font-size: 14px; }
    ${
      isImmersive
        ? `#sf-3d-stage {
      width: 100%;
      height: 440px;
      border-radius: 16px;
      border: 1px solid var(--border);
      background: radial-gradient(circle at 60% 35%, rgba(198,242,78,0.12), #07080B 70%);
      margin-bottom: 28px;
      position: relative;
      overflow: hidden;
    }
    .stage-fallback {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 24px;
      color: var(--muted);
      font-size: 13px;
    }`
        : ''
    }
    footer {
      border-top: 1px solid var(--border);
      padding-top: 18px;
      margin-top: 36px;
      font-size: 12px;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    @media (max-width: 768px) {
      .links a, .contact-row a, footer a, footer button, .mode-switch {
        min-height: 44px;
        display: inline-flex;
        align-items: center;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      * { animation: none !important; transition: none !important; }
    }
    @media print {
      .topbar, .skip-link { display: none !important; }
      body { background: #FFFFFF; color: #14161A; }
      .container { max-width: 100%; padding: 0; }
      .card, .exp-item { break-inside: avoid; border-color: #D4D4D8; }
    }
  </style>
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to content</a>
  <header class="topbar">
    <span class="brand">
      <span class="dot" aria-hidden="true"></span>
      <span>${isImmersive ? `3D IMMERSIVE · ${escapeHtml(portfolio.templateKey.toUpperCase())}` : 'RECRUITER MODE · FAST 2D'}</span>
    </span>
    <a class="mode-switch" href="${escapeHtml(toggleHref)}">
      ${isImmersive ? 'Switch to Recruiter Mode (2D)' : 'Explore in 3D →'}
    </a>
  </header>

  <main id="main-content" class="container">
    ${
      isImmersive
        ? `<div id="sf-3d-stage" data-template="${escapeHtml(portfolio.templateKey)}" aria-label="Interactive 3D portfolio scene">
            <div class="stage-fallback">
              <strong style="color: var(--signal); font-family: ui-monospace, monospace;">${escapeHtml(portfolio.templateKey.toUpperCase())} SCENE</strong>
              <p>Semantic DOM mirror below remains 100% accessible to keyboard and screen readers.</p>
            </div>
          </div>
          <script id="sf-scene-data" type="application/json">${scenePayload}</script>`
        : ''
    }

    <div class="hero">
      ${opts.tailoredLabel ? `<div class="tailored-pill">Tailored view · ${escapeHtml(opts.tailoredLabel)}</div>` : ''}
      <h1>${escapeHtml(profile.basics.name)}</h1>
      ${profile.basics.headline ? `<p class="headline">${escapeHtml(profile.basics.headline)}</p>` : ''}
      <div class="meta-line">
        ${[profile.basics.location, profile.basics.email].filter((v): v is string => Boolean(v)).map(escapeHtml).join(' · ')}
      </div>
    </div>

    ${visibleSections.map((s) => renderSection(s.kind, s.title, s.customIntro)).join('\n')}

    <footer>
      <span>${escapeHtml(profile.basics.name)} · Career Profile Snapshot</span>
      <span style="display:inline-flex;align-items:center;gap:14px;">
        ${portfolio.showMadeWithBadge ? '<span>Built with SignalFolio</span>' : ''}
        ${
          opts.reportEndpoint && opts.reportSubdomain
            ? '<button id="sf-report-trigger" type="button" style="background:none;border:0;padding:0;color:var(--muted);font:inherit;text-decoration:underline;cursor:pointer;">Report this portfolio</button>'
            : ''
        }
      </span>
    </footer>
  </main>

  ${
    opts.reportEndpoint && opts.reportSubdomain
      ? `<dialog id="sf-report-dialog" aria-labelledby="sf-report-title" style="max-width:420px;width:calc(100% - 32px);border:1px solid var(--border);border-radius:14px;background:var(--surface);color:var(--text);padding:20px;box-shadow:0 20px 60px rgba(0,0,0,0.45);">
          <form id="sf-report-form" method="dialog" style="display:grid;gap:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
              <h2 id="sf-report-title" style="margin:0;font-size:16px;">Report this portfolio</h2>
              <button id="sf-report-close" type="button" aria-label="Close report dialog" style="background:none;border:1px solid var(--border);color:var(--text);border-radius:8px;padding:4px 9px;cursor:pointer;">Close</button>
            </div>
            <p style="margin:0;font-size:13px;color:var(--muted);">Flag abuse or policy issues for SignalFolio moderators.</p>
            <label style="display:grid;gap:6px;font-size:13px;">
              <span>Reason</span>
              <select id="sf-report-reason" required style="padding:8px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;">
                <option value="spam">Spam or scam</option>
                <option value="impersonation">Impersonation</option>
                <option value="offensive">Offensive or harmful content</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label style="display:grid;gap:6px;font-size:13px;">
              <span>Details (optional)</span>
              <textarea id="sf-report-details" rows="3" maxlength="800" placeholder="Add brief context for moderators..." style="padding:8px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;resize:vertical;"></textarea>
            </label>
            <p id="sf-report-status" role="status" style="margin:0;font-size:12px;color:var(--signal);display:none;"></p>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button id="sf-report-cancel" type="button" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);background:transparent;color:var(--text);cursor:pointer;">Cancel</button>
              <button id="sf-report-submit" type="submit" style="padding:8px 14px;border-radius:8px;border:0;background:var(--signal);color:var(--bg);font-weight:600;cursor:pointer;">Submit report</button>
            </div>
          </form>
        </dialog>
        <script defer>
          (function(){
            var btn = document.getElementById('sf-report-trigger');
            var dlg = document.getElementById('sf-report-dialog');
            var form = document.getElementById('sf-report-form');
            var closeBtn = document.getElementById('sf-report-close');
            var cancelBtn = document.getElementById('sf-report-cancel');
            var statusEl = document.getElementById('sf-report-status');
            var submitBtn = document.getElementById('sf-report-submit');
            if (!btn || !dlg || !form) return;
            var closeDlg = function(){ if (dlg.open) dlg.close(); };
            btn.addEventListener('click', function(){
              statusEl.style.display = 'none';
              statusEl.textContent = '';
              submitBtn.disabled = false;
              if (typeof dlg.showModal === 'function') dlg.showModal();
              else dlg.setAttribute('open', 'open');
            });
            closeBtn.addEventListener('click', closeDlg);
            cancelBtn.addEventListener('click', closeDlg);
            form.addEventListener('submit', function(e){
              e.preventDefault();
              submitBtn.disabled = true;
              fetch(${JSON.stringify(opts.reportEndpoint)}, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  subdomain: ${JSON.stringify(opts.reportSubdomain)},
                  reason: document.getElementById('sf-report-reason').value,
                  details: document.getElementById('sf-report-details').value
                })
              }).then(function(r){
                if (!r.ok) throw new Error('Request failed');
                statusEl.textContent = 'Report submitted to moderators. Thank you.';
                statusEl.style.display = 'block';
                setTimeout(closeDlg, 900);
              }).catch(function(){
                statusEl.textContent = 'Unable to submit report right now.';
                statusEl.style.display = 'block';
                submitBtn.disabled = false;
              });
            });
          })();
        </script>`
      : ''
  }

  ${
    isImmersive && opts.sceneScriptUrl
      ? `<script type="module" src="${escapeHtml(opts.sceneScriptUrl)}" defer></script>`
      : ''
  }
  ${
    opts.analyticsEndpoint
      ? `<script defer>
          (function(){
            try {
              var ep = ${JSON.stringify(opts.analyticsEndpoint)};
              var send = function(extra){
                var payload = JSON.stringify(Object.assign({ mode: ${JSON.stringify(activeMode)}, token: ${JSON.stringify(opts.shareToken ?? null)}, referrer: document.referrer || 'direct' }, extra || {}));
                if (navigator.sendBeacon) { navigator.sendBeacon(ep, payload); }
                else { fetch(ep, { method: 'POST', body: payload, keepalive: true }); }
              };
              send();
              if ('IntersectionObserver' in window) {
                var seen = {};
                var obs = new IntersectionObserver(function(entries){
                  entries.forEach(function(e){
                    if (e.isIntersecting && e.target.id && !seen[e.target.id]) {
                      seen[e.target.id] = 1;
                      send({ section: e.target.id });
                    }
                  });
                }, { threshold: 0.4 });
                document.querySelectorAll('main section[id]').forEach(function(el){ obs.observe(el); });
              }
            } catch (e) {}
          })();
        </script>`
      : ''
  }
  ${
    opts.liveScriptUrl && opts.liveSubdomain && opts.livePortfolioId
      ? `<script id="sf-live-config" type="application/json">${safeJsonForScript({
          subdomain: opts.liveSubdomain,
          portfolioId: opts.livePortfolioId,
          analyticsEndpoint: opts.analyticsEndpoint,
          showBadge: Boolean(portfolio.showLiveViewersBadge),
        })}</script>
  <script type="module" src="${escapeHtml(opts.liveScriptUrl)}" defer></script>`
      : ''
  }
</body>
</html>`;
}
