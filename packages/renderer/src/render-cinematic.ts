import {
  ACTIVITY_TYPE_LABELS,
  EVIDENCE_TRUST_LABELS,
  type DeliveryMode,
} from '@signalfolio/schema';
import type { RenderPortfolioOptions } from './render-html.js';
import { escapeHtml, safeJsonForScript, sanitizeUrl } from './security.js';
import { buildJsonLd } from './seo.js';
import {
  CINEMATIC_ACCENT_PAIRS,
  CINEMATIC_FONT_PAIRS,
  formatHeadlineWithItalicAccent,
  groupSkillsByCategory,
  highlightSummaryMetrics,
  renderProceduralPlateSvg,
  resolveCinematicConfig,
  sanitizeGamePhrase,
  splitHeroName,
} from './cinematic-helpers.js';

export function renderCinematicHtml(opts: RenderPortfolioOptions): string {
  const { profile, portfolio, canonicalUrl } = opts;
  const cfg = resolveCinematicConfig(portfolio.cinematic);
  const accent = CINEMATIC_ACCENT_PAIRS[cfg.accentPair] ?? CINEMATIC_ACCENT_PAIRS['red-orange'];
  const fontSpec = CINEMATIC_FONT_PAIRS[cfg.fontPair] ?? CINEMATIC_FONT_PAIRS['syne-jakarta'];
  const fontBase = (opts.fontBaseUrl ?? '/sf-fonts').replace(/\/+$/, '');

  const seoTitle = escapeHtml(portfolio.seo.title || `${profile.basics.name} — Portfolio`);
  const seoDesc = escapeHtml(
    portfolio.seo.description || profile.basics.headline || profile.basics.summary.slice(0, 155),
  );
  const ogUrl = escapeHtml(opts.ogImageUrl || `${canonicalUrl.replace(/\/+$/, '')}/og.svg`);
  const jsonLd = safeJsonForScript(buildJsonLd(profile, portfolio, canonicalUrl));

  const otherMode: DeliveryMode = 'recruiter';
  const toggleHref = `?mode=${otherMode}${opts.shareToken ? `&token=${encodeURIComponent(opts.shareToken)}` : ''}`;

  const orderedProjects = opts.highlightedProjectIds?.length
    ? [
        ...opts.highlightedProjectIds
          .map((id) => profile.projects.find((p) => p.id === id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p)),
        ...profile.projects.filter((p) => !opts.highlightedProjectIds?.includes(p.id)),
      ]
    : profile.projects;

  const visibleActivities = (profile.activities ?? [])
    .filter((a) => a.visibility === 'public')
    .sort((a, b) => a.order - b.order);
  const evidenceMap = new Map((profile.evidence ?? []).map((ev) => [ev.id, ev]));

  const visibleSections = [...portfolio.sections]
    .filter((s) => s.visible)
    .sort((a, b) => a.order - b.order);

  const visibleKindSet = new Set(visibleSections.map((s) => s.kind));
  const hasAbout =
    visibleKindSet.has('about') &&
    (Boolean(profile.basics.summary.trim()) || profile.education.length > 0);
  const hasSkills = visibleKindSet.has('skills') && profile.skills.length > 0;
  const hasProjects = visibleKindSet.has('projects') && orderedProjects.length > 0;
  const hasExperience = visibleKindSet.has('experience') && profile.experience.length > 0;
  const hasActivities = visibleKindSet.has('activities') && visibleActivities.length > 0;
  const hasAwards = visibleKindSet.has('awards') && profile.awards.length > 0;
  const worldKey = portfolio.worldKey ?? 'galaxy';
  const hasExploreWorld = worldKey !== 'none';
  const hasEmail = Boolean(profile.basics.email && profile.basics.email.trim());
  const sanitizedWebsite = sanitizeUrl(profile.basics.website);
  const validLinks = profile.basics.links
    .map((l) => ({ label: l.label, kind: l.kind, url: sanitizeUrl(l.url) }))
    .filter((l): l is { label: string; kind: typeof l.kind; url: string } => Boolean(l.url));
  const hasContact =
    visibleKindSet.has('contact') && (hasEmail || Boolean(sanitizedWebsite) || validLinks.length > 0);
  const hasPlay = cfg.enableGame;

  const navLinks: Array<{ href: string; label: string; id: string }> = [
    ...(hasAbout ? [{ id: 'about', href: '#about', label: 'About' }] : []),
    ...(hasSkills ? [{ id: 'skills', href: '#skills', label: 'Expertise' }] : []),
    ...(hasProjects ? [{ id: 'projects', href: '#projects', label: 'Work' }] : []),
    ...(hasExperience ? [{ id: 'experience', href: '#experience', label: 'Experience' }] : []),
    ...(hasActivities ? [{ id: 'activities', href: '#activities', label: 'Activities' }] : []),
    ...(hasAwards ? [{ id: 'awards', href: '#awards', label: 'Recognition' }] : []),
    ...(hasExploreWorld ? [{ id: 'explore', href: '#explore', label: '3D World' }] : []),
    ...(hasPlay ? [{ id: 'play', href: '#play', label: 'Play' }] : []),
    ...(hasContact ? [{ id: 'contact', href: '#contact', label: 'Contact' }] : []),
  ];

  const { firstName, lastName } = splitHeroName(profile.basics.name);
  const portrait = profile.basics.portrait;
  const hasPhoto = Boolean(
    portrait && portrait.pointsB64 && portrait.pointCount > 0 && cfg.heroTreatment === 'photo-particles',
  );
  const gamePhrase = sanitizeGamePhrase(cfg.gamePhrase, firstName || profile.basics.name);

  // Build project modal records for C5 interactive case study overlay
  const projectCaseStudies = orderedProjects.map((p) => {
    const liveUrl = sanitizeUrl(p.url);
    const repoUrl = sanitizeUrl(p.repoUrl);
    return {
      id: p.id,
      name: p.name,
      role: p.role ?? '',
      tagline: p.tagline ?? '',
      description: p.description ?? '',
      outcome: p.outcome ?? '',
      techStack: p.techStack,
      highlights: p.highlights.map((h) => h.text),
      url: liveUrl ?? '',
      repoUrl: repoUrl ?? '',
      imageUrl: p.media[0]?.url ? sanitizeUrl(p.media[0].url) ?? p.media[0].url : '',
      imageAlt: p.media[0]?.alt || `${p.name} visual`,
    };
  });

  const cinematicPayload = safeJsonForScript({
    name: profile.basics.name,
    firstName,
    lastName,
    density: portfolio.density,
    motionIntensity: portfolio.motionIntensity,
    heroTreatment: hasPhoto ? 'photo-particles' : 'name-particles',
    enableLoader: cfg.enableLoader,
    enableMarquee: cfg.enableMarquee,
    enableGame: cfg.enableGame,
    gamePhrase,
    gameScriptUrl: opts.gameScriptUrl ?? '/sf-scene/sf-game.js',
    worldKey,
    worldScriptUrl: opts.worldScriptUrl ?? '/sf-scene/worlds/sf-worlds.js',
    structColor: accent.struct,
    accentColor: accent.accent,
    portrait: hasPhoto && portrait
      ? {
          pointsB64: portrait.pointsB64,
          pointCount: portrait.pointCount,
          width: portrait.width,
          height: portrait.height,
          focusX: portrait.focusX,
          focusY: portrait.focusY,
        }
      : null,
    projects: projectCaseStudies,
  });

  const skillGroups = groupSkillsByCategory(profile.skills);
  const evidenceTitleById = new Map<string, string>();
  profile.projects.forEach((p) => evidenceTitleById.set(p.id, p.name));
  profile.experience.forEach((e) => evidenceTitleById.set(e.id, `${e.role} @ ${e.company}`));

  const ensureDenseSkills = (items: typeof profile.skills) => {
    if (items.length === 0) return items;
    const out = [...items];
    while (out.length < 8) {
      out.push(...items);
    }
    return out.slice(0, Math.max(8, items.length));
  };
  const denseRowA = ensureDenseSkills(profile.skills);
  const marqueeRowA = denseRowA;
  const marqueeRowB =
    denseRowA.length > 1
      ? [...denseRowA.slice(Math.ceil(denseRowA.length / 2)), ...denseRowA.slice(0, Math.ceil(denseRowA.length / 2))]
      : denseRowA;

  const currentYear = new Date().getFullYear();

  return `<!doctype html>
<html lang="en" data-mode="immersive" data-template="cinematic">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${seoTitle}</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23050506'/%3E%3Ccircle cx='16' cy='16' r='5' fill='${encodeURIComponent(accent.accent)}'/%3E%3C/svg%3E" />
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
    ${fontSpec.faceCss(fontBase)}

    :root {
      --c-bg: #050506;
      --c-surface-1: #0C0C0E;
      --c-surface-2: #131316;
      --c-hairline: rgba(255, 255, 255, 0.09);
      --c-hairline-strong: rgba(255, 255, 255, 0.16);
      --c-text: #F4F4F5;
      --c-muted: #8C8C95;
      --c-struct: ${accent.struct};
      --c-accent: ${accent.accent};
      --c-accent-ink: ${accent.accentInk};
      --font-display: ${fontSpec.displayFamily};
      --font-body: ${fontSpec.bodyFamily};
      --font-serif: ${fontSpec.serifFamily};
    }

    *, *::before, *::after { box-sizing: border-box; }
    html {
      background: var(--c-bg);
      color: var(--c-text);
      scroll-behavior: smooth;
    }
    body {
      margin: 0;
      min-height: 100dvh;
      background: var(--c-bg);
      color: var(--c-text);
      font-family: var(--font-body);
      font-size: 16px;
      line-height: 1.65;
      -webkit-font-smoothing: antialiased;
      overflow-x: hidden;
      position: relative;
    }

    /* Soft top-down subtle light halo */
    .sf-top-halo {
      position: fixed;
      inset: 0 0 auto 0;
      height: 70vh;
      pointer-events: none;
      z-index: 0;
      background: radial-gradient(ellipse 65% 44% at 50% 0%, rgba(255, 255, 255, 0.055), transparent 72%);
    }

    /* Pre-baked subtle SVG film-grain tile at 4% opacity */
    .sf-grain {
      position: fixed;
      inset: -12%;
      pointer-events: none;
      z-index: 2;
      opacity: 0.04;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E");
      background-repeat: repeat;
      animation: sf-grain-shift 6s steps(4) infinite;
    }
    @keyframes sf-grain-shift {
      0%, 100% { transform: translate3d(0, 0, 0); }
      25% { transform: translate3d(-1.5%, 1%, 0); }
      50% { transform: translate3d(1%, -1.5%, 0); }
      75% { transform: translate3d(-1%, -1%, 0); }
    }

    .skip-link {
      position: absolute;
      left: -9999px;
      top: 12px;
      background: var(--c-accent);
      color: var(--c-accent-ink);
      padding: 10px 16px;
      border-radius: 4px;
      font-weight: 700;
      font-size: 13px;
      z-index: 200;
    }
    .skip-link:focus { left: 16px; }

    a { color: inherit; }
    a:focus-visible, button:focus-visible {
      outline: 2px solid var(--c-accent);
      outline-offset: 3px;
    }

    /* Silver metallic gradient display words */
    .sf-display-silver {
      font-family: var(--font-display);
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: -0.03em;
      line-height: 0.9;
      background: linear-gradient(180deg, #FFFFFF 0%, #C9CCD6 58%, #6E7280 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      text-shadow: 0 0 42px rgba(255, 255, 255, 0.08);
      margin: 0;
    }
    .sf-hero-word {
      font-size: ${fontSpec.isUltraWideDisplay ? 'clamp(2.35rem, 7.6vw, 8.4rem)' : 'clamp(3.25rem, 12vw, 12.8rem)'};
      letter-spacing: ${fontSpec.isUltraWideDisplay ? '-0.04em' : '-0.03em'};
      max-width: 100%;
    }
    .sf-section-word {
      font-size: ${fontSpec.isUltraWideDisplay ? 'clamp(1.48rem, 6vw, 6.2rem)' : 'clamp(2rem, 8.2vw, 8.2rem)'};
      letter-spacing: ${fontSpec.isUltraWideDisplay ? '-0.04em' : '-0.03em'};
      max-width: 100%;
    }
    .sf-contact-word {
      font-size: ${fontSpec.isUltraWideDisplay ? 'clamp(1.38rem, 3.75vw, 3.5rem)' : 'clamp(1.85rem, 5.1vw, 4.9rem)'};
      letter-spacing: ${fontSpec.isUltraWideDisplay ? '-0.035em' : '-0.03em'};
      line-height: 0.96;
      max-width: 100%;
    }
    .sf-label {
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--c-muted);
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .sf-label::before {
      content: '—';
      color: var(--c-struct);
    }
    .sf-italic-accent {
      font-family: var(--font-serif);
      font-style: italic;
      font-weight: 400;
      color: var(--c-accent);
      text-transform: none;
      letter-spacing: 0;
    }

    /* Fixed header */
    .sf-header {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 60;
      background: rgba(5, 5, 6, 0.92);
      border-bottom: 1px solid var(--c-hairline);
    }
    .sf-header-inner {
      max-width: 1440px;
      margin: 0 auto;
      padding: 0 clamp(18px, 3vw, 48px);
      height: 64px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
    }
    .sf-wordmark {
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 260px;
    }
    .sf-nav-links {
      display: flex;
      align-items: center;
      gap: 24px;
    }
    .sf-nav-links a {
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      text-decoration: none;
      color: var(--c-muted);
      padding: 10px 2px;
      min-height: 44px;
      display: inline-flex;
      align-items: center;
      position: relative;
      transition: color 180ms ease;
    }
    .sf-nav-links a:hover { color: var(--c-text); }
    .sf-nav-links a.is-active {
      color: var(--c-struct);
    }
    .sf-nav-links a.is-active::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      bottom: 8px;
      height: 1px;
      background: var(--c-struct);
    }
    .sf-header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      shrink: 0;
    }
    .sf-recruiter-btn {
      min-height: 44px;
      padding: 0 14px;
      border-radius: 4px;
      border: 1px solid var(--c-hairline-strong);
      background: var(--c-surface-1);
      color: var(--c-text);
      font-size: 11px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      white-space: nowrap;
      transition: border-color 180ms ease;
    }
    .sf-recruiter-btn:hover { border-color: var(--c-accent); }
    .sf-burger {
      display: none;
      min-width: 44px;
      min-height: 44px;
      padding: 0 12px;
      border-radius: 4px;
      border: 1px solid var(--c-hairline-strong);
      background: var(--c-surface-1);
      color: var(--c-text);
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      cursor: pointer;
    }
    .sf-progress-track {
      position: absolute;
      left: 0;
      right: 0;
      bottom: -1px;
      height: 1px;
      pointer-events: none;
    }
    .sf-progress-bar {
      height: 2px;
      width: 100%;
      background: var(--c-struct);
      transform-origin: left center;
      transform: scaleX(0);
    }
    @media (max-width: 1099px) {
      .sf-nav-links { display: none; }
      .sf-header-actions .sf-desktop-recruiter { display: none; }
      .sf-burger { display: inline-flex; align-items: center; justify-content: center; }
    }

    /* Overlay menu below 1100px */
    .sf-overlay-menu[hidden] { display: none; }
    .sf-overlay-menu {
      position: fixed;
      inset: 0;
      z-index: 90;
      background: var(--c-bg);
      padding: 24px clamp(18px, 5vw, 48px) 40px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow-y: auto;
    }
    .sf-overlay-menu-links {
      list-style: none;
      padding: 0;
      margin: 24px 0;
      display: grid;
      gap: 6px;
    }
    .sf-overlay-menu-links a {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 0;
      min-height: 48px;
      border-bottom: 1px solid var(--c-hairline);
      font-family: var(--font-display);
      font-size: clamp(1.75rem, 6vw, 3rem);
      text-transform: uppercase;
      text-decoration: none;
      letter-spacing: -0.02em;
    }
    .sf-overlay-menu-links a:hover { color: var(--c-accent); }

    /* Container & 12-col Grid */
    .sf-main {
      position: relative;
      z-index: 1;
      max-width: 1440px;
      margin: 0 auto;
      padding: 96px clamp(18px, 3vw, 48px) 72px;
    }
    .sf-section {
      padding: clamp(56px, 8vw, 128px) 0;
      border-top: 1px solid var(--c-hairline);
    }
    .sf-section--hero {
      border-top: 0;
      padding-top: clamp(24px, 4vw, 64px);
      padding-bottom: clamp(64px, 9vw, 136px);
      min-height: calc(100dvh - 80px);
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    .sf-grid-12 {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: clamp(16px, 2.4vw, 36px);
      align-items: start;
    }
    .sf-solid-card {
      background: var(--c-surface-1);
      border: 1px solid var(--c-hairline);
      padding: clamp(20px, 3vw, 36px);
    }

    /* Hero composition */
    .sf-hero-grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 24px;
      align-items: end;
      position: relative;
    }
    .sf-hero-visual {
      grid-column: 6 / 13;
      grid-row: 1;
      min-height: clamp(320px, 50vw, 580px);
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px solid var(--c-hairline);
      background: var(--c-surface-1);
      overflow: hidden;
    }
    .sf-hero-visual img.sf-halftone-fallback {
      width: 100%;
      height: 100%;
      max-height: 580px;
      object-fit: cover;
      filter: grayscale(1) contrast(1.25);
      display: block;
    }
    .sf-hero-name-particle-fallback {
      padding: 40px 24px;
      text-align: center;
      font-family: var(--font-display);
      font-size: clamp(2rem, 5vw, 4.5rem);
      font-weight: 800;
      letter-spacing: -0.03em;
      text-transform: uppercase;
      color: var(--c-text);
      opacity: 0.24;
      user-select: none;
    }
    .sf-hero-copy {
      grid-column: 1 / 10;
      grid-row: 1;
      position: relative;
      z-index: 3;
      padding-bottom: 12px;
      pointer-events: auto;
    }
    .sf-hero-lastname {
      font-family: var(--font-body);
      font-size: clamp(1.25rem, 3vw, 2.5rem);
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--c-text);
      margin: 8px 0 0;
    }
    .sf-hero-headline {
      margin: 18px 0 0;
      max-width: 560px;
      font-size: clamp(1.05rem, 1.8vw, 1.35rem);
      font-weight: 600;
      line-height: 1.45;
      color: var(--c-text);
    }
    .sf-hero-actions {
      margin-top: 28px;
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }
    .sf-btn-primary {
      min-height: 46px;
      padding: 0 24px;
      background: var(--c-accent);
      color: var(--c-accent-ink);
      border: 1px solid var(--c-accent);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .sf-btn-secondary {
      min-height: 46px;
      padding: 0 22px;
      background: var(--c-surface-1);
      color: var(--c-text);
      border: 1px solid var(--c-hairline-strong);
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .sf-btn-secondary:hover { border-color: var(--c-accent); }

    @media (max-width: 900px) {
      .sf-hero-grid { display: flex; flex-direction: column; align-items: stretch; gap: 20px; }
      .sf-hero-visual { width: 100%; min-height: 300px; order: 1; }
      .sf-hero-copy { width: 100%; order: 2; padding-bottom: 0; }
      .sf-hero-actions a, .sf-hero-actions button { flex: 1 1 100%; }
    }

    /* About: wide asymmetric editorial band + offset right card */
    .sf-about-left { grid-column: 1 / 13; margin-bottom: 12px; }
    .sf-about-right { grid-column: 5 / 13; display: grid; gap: 20px; }
    .sf-summary-text {
      margin: 0;
      font-size: clamp(1rem, 1.35vw, 1.2rem);
      color: var(--c-text);
      line-height: 1.72;
    }
    .sf-edu-list { display: grid; gap: 12px; }
    .sf-edu-item {
      background: var(--c-surface-2);
      border: 1px solid var(--c-hairline);
      padding: 16px 20px;
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 8px;
    }
    @media (max-width: 900px) {
      .sf-about-left, .sf-about-right { grid-column: 1 / -1; }
    }

    /* Expertise marquee + numbered list */
    .sf-marquee-group {
      margin-top: 32px;
      display: grid;
      gap: 10px;
      overflow: hidden;
    }
    .sf-marquee-row {
      display: flex;
      overflow: hidden;
      border-top: 1px solid var(--c-hairline);
      border-bottom: 1px solid var(--c-hairline);
    }
    .sf-marquee-track {
      display: flex;
      gap: 12px;
      padding: 10px 6px;
      width: max-content;
      animation: sf-marquee-left 34s linear infinite;
    }
    .sf-marquee-row[data-dir="right"] .sf-marquee-track {
      animation-name: sf-marquee-right;
    }
    .sf-marquee-row:hover .sf-marquee-track,
    .sf-marquee-row:focus-within .sf-marquee-track {
      animation-play-state: paused;
    }
    @keyframes sf-marquee-left {
      from { transform: translateX(0); }
      to { transform: translateX(-50%); }
    }
    @keyframes sf-marquee-right {
      from { transform: translateX(-50%); }
      to { transform: translateX(0); }
    }
    .sf-skill-tile {
      position: relative;
      height: 44px;
      padding: 0 18px;
      border: 1px solid var(--c-hairline);
      background: var(--c-surface-1);
      color: var(--c-text);
      overflow: hidden;
      display: inline-flex;
      flex-direction: column;
      justify-content: center;
      flex-shrink: 0;
      min-width: 120px;
      text-align: center;
      cursor: default;
    }
    .sf-skill-tile-line {
      display: block;
      white-space: nowrap;
      font-size: 12px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease;
    }
    .sf-skill-tile-cat {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--c-accent);
      transform: translateY(100%);
      transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .sf-skill-tile:hover .sf-skill-tile-line,
    .sf-skill-tile:focus-visible .sf-skill-tile-line {
      transform: translateY(-120%);
      opacity: 0;
    }
    .sf-skill-tile:hover .sf-skill-tile-cat,
    .sf-skill-tile:focus-visible .sf-skill-tile-cat {
      transform: translateY(0);
    }
    .sf-marquee-wrap--static .sf-marquee-row {
      overflow: visible;
    }
    .sf-marquee-wrap--static .sf-marquee-track {
      animation: none !important;
      flex-wrap: wrap;
      width: auto;
    }

    .sf-skill-accordion {
      margin-top: 36px;
      border-top: 1px solid var(--c-hairline);
    }
    .sf-acc-row {
      border-bottom: 1px solid var(--c-hairline);
      transition: background-color 180ms ease;
    }
    .sf-acc-row:hover { background: var(--c-surface-2); }
    .sf-acc-row:hover .sf-acc-trigger[aria-expanded="false"] .sf-acc-arrow {
      transform: translateX(4px);
    }
    .sf-acc-trigger {
      width: 100%;
      min-height: 60px;
      padding: 16px 8px;
      background: transparent;
      border: 0;
      color: var(--c-text);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      text-align: left;
      cursor: pointer;
      font: inherit;
    }
    .sf-acc-index {
      font-size: 11px;
      letter-spacing: 0.14em;
      color: var(--c-muted);
      min-width: 34px;
    }
    .sf-acc-title {
      flex: 1;
      font-weight: 600;
      font-size: clamp(1rem, 1.5vw, 1.25rem);
    }
    .sf-acc-arrow {
      color: var(--c-struct);
      font-size: 16px;
      transition: transform 200ms ease;
    }
    .sf-acc-trigger[aria-expanded="true"] .sf-acc-arrow {
      transform: rotate(90deg);
    }
    .sf-acc-panel {
      padding: 0 8px 20px 42px;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .sf-acc-panel[hidden] { display: none; }
    .sf-acc-chip {
      font-size: 12px;
      padding: 6px 12px;
      border: 1px solid var(--c-hairline);
      background: var(--c-surface-1);
      color: var(--c-text);
    }

    /* Featured Work (alternating asymmetric plates) */
    .sf-projects-stack {
      margin-top: 40px;
      display: grid;
      gap: clamp(40px, 6vw, 88px);
    }
    .sf-project-row {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: clamp(18px, 3vw, 44px);
      align-items: center;
    }
    .sf-project-plate-col { grid-column: 1 / 8; }
    .sf-project-info-col { grid-column: 8 / 13; display: grid; gap: 14px; }
    .sf-project-row.is-flipped .sf-project-plate-col { grid-column: 6 / 13; grid-row: 1; }
    .sf-project-row.is-flipped .sf-project-info-col { grid-column: 1 / 6; grid-row: 1; }
    .sf-plate-btn {
      width: 100%;
      padding: 0;
      border: 1px solid var(--c-hairline);
      background: var(--c-surface-1);
      display: block;
      position: relative;
      overflow: hidden;
      cursor: pointer;
      text-align: left;
      transition: transform 180ms ease-out, border-color 180ms ease;
      transform-style: preserve-3d;
    }
    .sf-plate-btn:hover { border-color: var(--c-hairline-strong); }
    .sf-plate-btn svg, .sf-plate-btn img {
      width: 100%;
      height: auto;
      aspect-ratio: 640 / 420;
      object-fit: cover;
      display: block;
    }
    .sf-plate-btn img.sf-proj-screenshot {
      filter: grayscale(1) contrast(1.22);
    }
    .sf-proj-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(1.5rem, 2.8vw, 2.6rem);
      text-transform: uppercase;
      letter-spacing: -0.02em;
      line-height: 1.05;
      position: relative;
    }
    .sf-proj-title.is-glitch {
      animation: sf-rgb-glitch 340ms steps(3) 1;
    }
    @keyframes sf-rgb-glitch {
      0% { text-shadow: -2px 0 var(--c-struct), 2px 0 #FFFFFF; transform: translateX(0); }
      33% { text-shadow: 2px 0 var(--c-struct), -2px 0 #FFFFFF; transform: translateX(-2px); }
      66% { text-shadow: -1px 0 var(--c-struct), 1px 0 #FFFFFF; transform: translateX(1px); }
      100% { text-shadow: none; transform: translateX(0); }
    }
    .sf-view-cursor {
      position: fixed;
      top: 0;
      left: 0;
      z-index: 80;
      pointer-events: none;
      padding: 6px 12px;
      background: var(--c-accent);
      color: var(--c-accent-ink);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.14em;
      opacity: 0;
      transform: translate3d(-100px, -100px, 0);
      transition: opacity 120ms ease;
    }
    @media (hover: none), (pointer: coarse) {
      .sf-view-cursor { display: none !important; }
    }
    @media (max-width: 900px) {
      .sf-project-row,
      .sf-project-row.is-flipped { grid-template-columns: 1fr; }
      .sf-project-plate-col,
      .sf-project-info-col,
      .sf-project-row.is-flipped .sf-project-plate-col,
      .sf-project-row.is-flipped .sf-project-info-col {
        grid-column: 1 / -1;
        grid-row: auto;
      }
    }

    /* Experience Timeline */
    .sf-timeline-wrap {
      margin-top: 40px;
      position: relative;
      padding-left: clamp(20px, 3vw, 40px);
      display: grid;
      gap: 28px;
    }
    .sf-timeline-rail {
      position: absolute;
      left: 6px;
      top: 8px;
      bottom: 8px;
      width: 1px;
      background: var(--c-hairline);
    }
    .sf-timeline-line {
      width: 2px;
      height: 100%;
      margin-left: -0.5px;
      background: var(--c-struct);
      transform-origin: top center;
      transform: scaleY(1);
    }
    .sf-timeline-node {
      position: relative;
      padding: 20px 24px;
      background: var(--c-surface-1);
      border: 1px solid var(--c-hairline);
    }
    .sf-timeline-node::before {
      content: '';
      position: absolute;
      left: calc(-1 * clamp(20px, 3vw, 40px) + 2px);
      top: 26px;
      width: 9px;
      height: 9px;
      border-radius: 999px;
      background: var(--c-struct);
    }

    /* Recognition / Awards */
    .sf-awards-list {
      margin-top: 32px;
      border-top: 1px solid var(--c-hairline);
    }
    .sf-award-row {
      padding: 24px 0;
      border-bottom: 1px solid var(--c-hairline);
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 14px;
      align-items: baseline;
    }
    .sf-award-meta { grid-column: 1 / 4; font-size: 12px; color: var(--c-muted); letter-spacing: 0.08em; text-transform: uppercase; }
    .sf-award-body { grid-column: 4 / 13; }
    @media (max-width: 768px) {
      .sf-award-meta, .sf-award-body { grid-column: 1 / -1; }
    }

    /* Play Section */
    .sf-play-box {
      margin-top: 28px;
      background: var(--c-surface-1);
      border: 1px solid var(--c-hairline);
      padding: clamp(16px, 2.5vw, 28px);
      display: grid;
      gap: 16px;
    }
    .sf-game-canvas-wrap {
      position: relative;
      border: 1px solid var(--c-hairline);
      background: var(--c-bg);
      touch-action: pan-y;
      overflow: hidden;
      min-height: 260px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    #sf-game-canvas {
      display: block;
      width: 100%;
      height: auto;
      max-height: 360px;
      touch-action: pan-y;
    }

    /* Contact & Footer */
    .sf-contact-grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 28px;
      align-items: end;
    }
    .sf-contact-left { grid-column: 1 / 8; min-width: 0; }
    .sf-contact-right { grid-column: 8 / 13; min-width: 0; }
    @media (max-width: 900px) {
      .sf-contact-left, .sf-contact-right { grid-column: 1 / -1; }
    }

    .sf-footer {
      border-top: 1px solid var(--c-hairline);
      padding: 28px 0 48px;
      margin-top: 40px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      font-size: 12px;
      color: var(--c-muted);
    }

    /* Loader overlay (contained inside hero stage so hero H1 / LCP never gets blocked) */
    .sf-loader[hidden] { display: none; }
    .sf-loader {
      position: absolute;
      inset: 0;
      z-index: 6;
      background: rgba(5, 5, 6, 0.84);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 16px;
      padding: 20px;
    }
    .sf-loader-dot-line {
      width: 10px;
      height: 2px;
      background: var(--c-accent);
      transition: width 600ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .sf-loader-letters {
      display: flex;
      gap: 0.08em;
      font-family: var(--font-display);
      font-weight: 800;
      font-size: clamp(2.5rem, 8vw, 6rem);
      text-transform: uppercase;
      color: var(--c-text);
    }

    /* Case study dialog */
    dialog.sf-case-dialog {
      max-width: 780px;
      width: calc(100% - 24px);
      max-height: 90dvh;
      overflow-y: auto;
      background: var(--c-surface-1);
      color: var(--c-text);
      border: 1px solid var(--c-hairline-strong);
      padding: clamp(20px, 3vw, 36px);
      margin: auto;
    }
    dialog.sf-case-dialog::backdrop {
      background: rgba(5, 5, 6, 0.86);
    }

    /* Reveal animation helpers (CSS-safe fallback, JS adds data-sf-animated) */
    [data-sf-reveal] {
      will-change: transform, opacity;
    }

    @media (prefers-reduced-motion: reduce) {
      html { scroll-behavior: auto; }
      .sf-grain, .sf-marquee-track, .sf-proj-title {
        animation: none !important;
        transition: none !important;
      }
      .sf-marquee-row { overflow: visible; }
      .sf-marquee-track { flex-wrap: wrap; width: auto; }
      .sf-loader { display: none !important; }
    }
  </style>
</head>
<body id="top">
  <div class="sf-top-halo" aria-hidden="true"></div>
  <div class="sf-grain" aria-hidden="true"></div>
  <div id="sf-view-cursor" class="sf-view-cursor" aria-hidden="true">VIEW</div>
  <a class="skip-link" href="#main-content">Skip to content</a>

  <header class="sf-header">
    <div class="sf-header-inner">
      <a class="sf-wordmark" href="#top">${escapeHtml(profile.basics.name)}</a>
      <nav class="sf-nav-links" aria-label="Portfolio sections">
        ${navLinks.map((n) => `<a href="${n.href}" data-nav-section="${n.id}">${escapeHtml(n.label)}</a>`).join('')}
      </nav>
      <div class="sf-header-actions">
        <a class="sf-recruiter-btn sf-desktop-recruiter" href="${escapeHtml(toggleHref)}">
          <span>Recruiter mode</span>
        </a>
        <button
          type="button"
          id="sf-menu-toggle"
          class="sf-burger"
          aria-expanded="false"
          aria-controls="sf-mobile-nav"
          aria-label="Open navigation menu"
        >
          Menu
        </button>
      </div>
    </div>
    <div class="sf-progress-track" aria-hidden="true">
      <div id="sf-scroll-progress" class="sf-progress-bar"></div>
    </div>
  </header>

  <div id="sf-mobile-nav" class="sf-overlay-menu" hidden role="dialog" aria-modal="true" aria-label="Portfolio navigation">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
      <span class="sf-label">${escapeHtml(profile.basics.name)}</span>
      <button type="button" id="sf-menu-close" class="sf-burger" style="display:inline-flex;" aria-label="Close navigation menu">Close</button>
    </div>
    <ul class="sf-overlay-menu-links">
      ${navLinks.map((n, i) => `<li><a href="${n.href}" data-mobile-link><span>${escapeHtml(n.label)}</span><span style="font-size:12px;color:var(--c-muted);">0${i + 1}</span></a></li>`).join('')}
    </ul>
    <div style="display:flex;flex-wrap:wrap;gap:12px;">
      <a class="sf-recruiter-btn" style="flex:1;justify-content:center;" href="${escapeHtml(toggleHref)}">Switch to Recruiter mode</a>
    </div>
  </div>

  <main id="main-content" class="sf-main">
    ${opts.tailoredLabel ? `<div style="margin-bottom:16px;"><span class="sf-label">Tailored view · ${escapeHtml(opts.tailoredLabel)}</span></div>` : ''}

    <!-- 1. Hero -->
    <section id="hero" class="sf-section sf-section--hero" aria-label="Introduction">
      <div class="sf-hero-grid">
        <div
          id="sf-particle-stage"
          class="sf-hero-visual"
          data-parallax="0.08"
        >
          ${
            hasPhoto && portrait?.halftoneWebp
              ? `<img class="sf-halftone-fallback" src="${escapeHtml(portrait.halftoneWebp)}" alt="${escapeHtml(portrait.alt || `${profile.basics.name} monochrome portrait`)}" />`
              : `<div class="sf-hero-name-particle-fallback" aria-hidden="true">${escapeHtml(firstName)}</div>`
          }
        </div>

        <div class="sf-hero-copy">
          <div style="margin-bottom:10px;">
            <span class="sf-label">${escapeHtml(profile.basics.location || 'Portfolio')}</span>
          </div>
          <h1 class="sf-display-silver sf-hero-word" aria-label="${escapeHtml(profile.basics.name)}" data-sf-reveal="hero">
            <span aria-hidden="true">${escapeHtml(firstName)}</span>
          </h1>
          ${lastName ? `<div class="sf-hero-lastname" data-sf-reveal="text">${escapeHtml(lastName)}</div>` : ''}
          ${
            profile.basics.headline
              ? `<p class="sf-hero-headline" data-sf-reveal="text">${formatHeadlineWithItalicAccent(profile.basics.headline)}</p>`
              : ''
          }
          <div class="sf-hero-actions">
            ${hasProjects ? `<a class="sf-btn-primary" href="#projects">View work</a>` : ''}
            ${hasContact ? `<a class="sf-btn-secondary" href="#contact">Get in touch</a>` : ''}
          </div>
        </div>
      </div>
    </section>

    ${
      hasAbout
        ? `<!-- 3. About -->
    <section id="about" class="sf-section" aria-labelledby="h-about">
      <div class="sf-grid-12">
        <div class="sf-about-left">
          <span class="sf-label">Profile</span>
          <h2 id="h-about" class="sf-display-silver sf-section-word" style="margin-top:8px;" data-sf-reveal="heading">About</h2>
        </div>
        <div class="sf-about-right">
          ${
            profile.basics.summary.trim()
              ? `<div class="sf-solid-card" data-sf-reveal="card">
                  <p class="sf-summary-text">${highlightSummaryMetrics(profile.basics.summary)}</p>
                </div>`
              : ''
          }
          ${
            profile.education.length > 0
              ? `<div class="sf-edu-list">
                  ${profile.education
                    .map(
                      (edu) => `<article class="sf-edu-item">
                        <div>
                          <div style="font-weight:600;font-size:15px;">${escapeHtml(edu.degree)}${edu.field ? ` · ${escapeHtml(edu.field)}` : ''}</div>
                          <div style="color:var(--c-muted);font-size:14px;">${escapeHtml(edu.institution)}${edu.gpa ? ` · GPA ${escapeHtml(edu.gpa)}` : ''}</div>
                        </div>
                        ${
                          edu.startDate || edu.endDate
                            ? `<span style="font-size:12px;color:var(--c-muted);font-variant-numeric:tabular-nums;">${escapeHtml(edu.startDate || '')}${edu.endDate ? ` – ${escapeHtml(edu.endDate)}` : ''}</span>`
                            : ''
                        }
                      </article>`,
                    )
                    .join('')}
                </div>`
              : ''
          }
        </div>
      </div>
    </section>`
        : ''
    }

    ${
      hasSkills
        ? `<!-- 4. Expertise -->
    <section id="skills" class="sf-section" aria-labelledby="h-skills">
      <span class="sf-label">Capabilities</span>
      <h2 id="h-skills" class="sf-display-silver sf-section-word" style="margin-top:8px;" data-sf-reveal="heading">Expertise</h2>

      <div class="sf-marquee-group ${cfg.enableMarquee ? '' : 'sf-marquee-wrap--static'}">
        <div class="sf-marquee-row" data-dir="left">
          <div class="sf-marquee-track">
            ${(cfg.enableMarquee ? [...marqueeRowA, ...marqueeRowA] : marqueeRowA)
              .map(
                (sk) => `<div class="sf-skill-tile" tabindex="0">
                  <span class="sf-skill-tile-line">${escapeHtml(sk.name)}</span>
                  <span class="sf-skill-tile-cat" aria-hidden="true">${escapeHtml(sk.category || sk.level)}</span>
                </div>`,
              )
              .join('')}
          </div>
        </div>
        ${
          marqueeRowB.length > 2 && cfg.enableMarquee
            ? `<div class="sf-marquee-row" data-dir="right">
                <div class="sf-marquee-track">
                  ${[...marqueeRowB, ...marqueeRowB]
                    .map(
                      (sk) => `<div class="sf-skill-tile" tabindex="0">
                        <span class="sf-skill-tile-line">${escapeHtml(sk.name)}</span>
                        <span class="sf-skill-tile-cat" aria-hidden="true">${escapeHtml(sk.category || sk.level)}</span>
                      </div>`,
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }
      </div>

      <div class="sf-skill-accordion">
        ${skillGroups
          .map(
            (grp, idx) => `<div class="sf-acc-row">
              <button
                type="button"
                class="sf-acc-trigger"
                aria-expanded="${idx === 0 ? 'true' : 'false'}"
                aria-controls="sf-acc-panel-${idx}"
                data-acc-trigger
              >
                <span class="sf-acc-index">${String(idx + 1).padStart(2, '0')}</span>
                <span class="sf-acc-title">${escapeHtml(grp.category)}</span>
                <span style="font-size:12px;color:var(--c-muted);">${grp.skills.length}</span>
                <span class="sf-acc-arrow" aria-hidden="true">→</span>
              </button>
              <div id="sf-acc-panel-${idx}" class="sf-acc-panel" ${idx === 0 ? '' : 'hidden'}>
                ${grp.skills
                  .map((s) => {
                    const linkedNames = s.evidenceIds
                      .map((eid) => evidenceTitleById.get(eid))
                      .filter((v): v is string => Boolean(v));
                    const meta =
                      linkedNames.length > 0
                        ? ` · ${linkedNames.slice(0, 2).join(', ')}`
                        : s.evidenceIds.length > 0
                          ? ` · ${s.evidenceIds.length} refs`
                          : '';
                    return `<span class="sf-acc-chip">${escapeHtml(s.name)}<span style="color:var(--c-muted);">${escapeHtml(meta)}</span></span>`;
                  })
                  .join('')}
              </div>
            </div>`,
          )
          .join('')}
      </div>
    </section>`
        : ''
    }

    ${
      hasProjects
        ? `<!-- 5. Featured Work -->
    <section id="projects" class="sf-section" aria-labelledby="h-projects">
      <span class="sf-label">Selected Output</span>
      <h2 id="h-projects" class="sf-display-silver sf-section-word" style="margin-top:8px;" data-sf-reveal="heading">Featured <em class="sf-italic-accent">Work</em></h2>

      <div class="sf-projects-stack">
        ${orderedProjects
          .map((p, idx) => {
            const firstImg = p.media[0]?.url ? sanitizeUrl(p.media[0].url) ?? p.media[0].url : '';
            const liveUrl = sanitizeUrl(p.url);
            const repoUrl = sanitizeUrl(p.repoUrl);
            const flipped = idx % 2 === 1;
            const plateInner = firstImg
              ? `<img class="sf-proj-screenshot" loading="lazy" src="${escapeHtml(firstImg)}" alt="${escapeHtml(p.media[0]?.alt || `${p.name} screenshot`)}" />`
              : renderProceduralPlateSvg(p.name, p.techStack, accent.accent, accent.struct, idx);

            return `<article class="sf-project-row ${flipped ? 'is-flipped' : ''}" data-sf-project-row>
              <div class="sf-project-plate-col" data-parallax="${flipped ? '-0.04' : '0.04'}">
                <button
                  type="button"
                  class="sf-plate-btn"
                  data-project-open="${escapeHtml(p.id)}"
                  aria-label="Inspect case study for ${escapeHtml(p.name)}"
                >
                  ${plateInner}
                </button>
              </div>
              <div class="sf-project-info-col">
                <span class="sf-label">${String(idx + 1).padStart(2, '0')}${p.role ? ` · ${escapeHtml(p.role)}` : ''}</span>
                <h3 class="sf-proj-title" data-project-title>${escapeHtml(p.name)}</h3>
                ${p.tagline ? `<p style="margin:0;color:var(--c-text);font-size:16px;">${escapeHtml(p.tagline)}</p>` : ''}
                ${p.outcome ? `<p style="margin:0;color:var(--c-accent);font-size:14px;font-weight:600;">${escapeHtml(p.outcome)}</p>` : ''}
                ${
                  p.techStack.length > 0
                    ? `<div style="display:flex;flex-wrap:wrap;gap:6px;">${p.techStack
                        .slice(0, 6)
                        .map((t) => `<span class="sf-acc-chip" style="font-size:11px;">${escapeHtml(t)}</span>`)
                        .join('')}</div>`
                    : ''
                }
                <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;padding-top:4px;">
                  <button
                    type="button"
                    class="sf-btn-secondary"
                    style="min-height:44px;padding:0 18px;"
                    data-project-open="${escapeHtml(p.id)}"
                  >
                    Read case study
                  </button>
                  ${liveUrl ? `<a href="${escapeHtml(liveUrl)}" rel="noopener noreferrer" style="font-size:12px;letter-spacing:0.1em;text-transform:uppercase;min-height:44px;display:inline-flex;align-items:center;">Live ↗</a>` : ''}
                  ${repoUrl ? `<a href="${escapeHtml(repoUrl)}" rel="noopener noreferrer" style="font-size:12px;letter-spacing:0.1em;text-transform:uppercase;min-height:44px;display:inline-flex;align-items:center;">Source ↗</a>` : ''}
                </div>
              </div>
            </article>`;
          })
          .join('')}
      </div>
    </section>`
        : ''
    }

    ${
      hasExperience
        ? `<!-- 6. Experience -->
    <section id="experience" class="sf-section" aria-labelledby="h-experience">
      <span class="sf-label">Chronology</span>
      <h2 id="h-experience" class="sf-display-silver sf-section-word" style="margin-top:8px;" data-sf-reveal="heading">Experience</h2>

      <div class="sf-timeline-wrap">
        <div class="sf-timeline-rail" aria-hidden="true">
          <div id="sf-exp-line" class="sf-timeline-line"></div>
        </div>
        ${profile.experience
          .map(
            (exp) => `<article class="sf-timeline-node" data-sf-reveal="card">
              <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px;">
                <div>
                  <h3 style="margin:0;font-size:20px;font-weight:700;">${escapeHtml(exp.role)}</h3>
                  <div style="color:var(--c-muted);font-size:14px;">${escapeHtml(exp.company)}${exp.location ? ` · ${escapeHtml(exp.location)}` : ''}</div>
                </div>
                ${(() => {
                  const endLabel = exp.current ? 'Present' : exp.endDate || '';
                  const dateSpan = [exp.startDate || '', endLabel].filter(Boolean).join(' – ');
                  return dateSpan
                    ? `<span style="font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:var(--c-struct);">${escapeHtml(dateSpan)}</span>`
                    : '';
                })()}
              </div>
              ${exp.summary ? `<p style="margin:12px 0 0;color:var(--c-text);font-size:15px;">${escapeHtml(exp.summary)}</p>` : ''}
              ${
                exp.highlights.length > 0
                  ? `<ul style="margin:12px 0 0;padding-left:18px;color:var(--c-muted);font-size:15px;">${exp.highlights
                      .map((h) => `<li style="margin-bottom:4px;">${highlightSummaryMetrics(h.text)}</li>`)
                      .join('')}</ul>`
                  : ''
              }
            </article>`,
          )
          .join('')}
      </div>
    </section>`
        : ''
    }

    ${
      hasActivities
        ? `<!-- 6b. Leadership, Activities & Achievements -->
    <section id="activities" class="sf-section" aria-labelledby="h-activities">
      <span class="sf-label">Co-Curricular &amp; Impact</span>
      <h2 id="h-activities" class="sf-display-silver sf-section-word" style="margin-top:8px;" data-sf-reveal="heading">Activities</h2>

      <div class="sf-awards-list">
        ${visibleActivities
          .map((act) => {
            const evItems = act.evidenceIds
              .map((eid) => evidenceMap.get(eid))
              .filter((ev): ev is NonNullable<typeof ev> => Boolean(ev));
            const topEv = evItems.sort((a, b) => b.trustLevel - a.trustLevel)[0];
            const trustLabel = topEv
              ? topEv.trustLevel === 4 && topEv.endorsement
                ? `Endorsed by ${topEv.endorsement.endorserName} (identity not verified)`
                : EVIDENCE_TRUST_LABELS[topEv.trustLevel]
              : EVIDENCE_TRUST_LABELS[0];
            const dates = [act.startDate, act.endDate].filter(Boolean).join(' – ');
            return `<article class="sf-award-row" id="item-${escapeHtml(act.id)}">
              <div class="sf-award-meta">
                <span>${escapeHtml(ACTIVITY_TYPE_LABELS[act.type])}</span>
                ${act.organization ? `<br/><span>${escapeHtml(act.organization)}</span>` : ''}
                ${dates ? `<br/><span>${escapeHtml(dates)}</span>` : ''}
                <br/><span style="color:var(--c-accent);">${escapeHtml(trustLabel)}</span>
              </div>
              <div class="sf-award-body">
                <h3 style="margin:0;font-size:clamp(1.2rem, 2.1vw, 1.75rem);font-weight:700;">${escapeHtml(act.title)}${act.role ? ` <span style="font-weight:400;color:var(--c-muted);">· ${escapeHtml(act.role)}</span>` : ''}</h3>
                ${act.description ? `<p style="margin:8px 0 0;color:var(--c-muted);font-size:15px;">${highlightSummaryMetrics(act.description)}</p>` : ''}
                ${act.impact ? `<p style="margin:6px 0 0;color:var(--c-accent);font-size:14px;font-weight:600;">${escapeHtml(act.impact)}</p>` : ''}
                ${
                  evItems.length > 0
                    ? `<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:12px;">${evItems
                        .map((ev) => {
                          const u = sanitizeUrl(ev.url);
                          return u
                            ? `<a href="${escapeHtml(u)}" rel="noopener noreferrer" style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;min-height:44px;display:inline-flex;align-items:center;">${escapeHtml(ev.title)} ↗</a>`
                            : `<span style="font-size:12px;color:var(--c-muted);">${escapeHtml(ev.title)}</span>`;
                        })
                        .join('')}</div>`
                    : ''
                }
              </div>
            </article>`;
          })
          .join('')}
      </div>
    </section>`
        : ''
    }

    ${
      hasAwards
        ? `<!-- 7. Research & Recognition -->
    <section id="awards" class="sf-section" aria-labelledby="h-awards">
      <span class="sf-label">Credentials</span>
      <h2 id="h-awards" class="sf-display-silver sf-section-word" style="margin-top:8px;" data-sf-reveal="heading">Recognition</h2>

      <div class="sf-awards-list">
        ${profile.awards
          .map(
            (a) => `<article class="sf-award-row">
              <div class="sf-award-meta">${escapeHtml(a.issuer || 'Recognition')}${a.date ? `<br/>${escapeHtml(a.date)}` : ''}</div>
              <div class="sf-award-body">
                <h3 style="margin:0;font-size:clamp(1.25rem, 2.2vw, 1.85rem);font-weight:700;">${escapeHtml(a.title)}</h3>
                ${a.summary ? `<p style="margin:8px 0 0;color:var(--c-muted);font-size:15px;">${escapeHtml(a.summary)}</p>` : ''}
              </div>
            </article>`,
          )
          .join('')}
      </div>
    </section>`
        : ''
    }

    ${
      hasExploreWorld
        ? `<!-- 7b. Interactive 3D World -->
    <section id="explore" class="sf-section" aria-labelledby="h-explore">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;">
        <div>
          <span class="sf-label">Interactive Career Space · ${escapeHtml(worldKey.toUpperCase())}</span>
          <h2 id="h-explore" class="sf-display-silver sf-section-word" style="margin-top:8px;">Explore <em class="sf-italic-accent">World</em></h2>
        </div>
        <button type="button" id="sf-launch-world" class="sf-btn-secondary" style="min-height:44px;padding:0 18px;">Load 3D World</button>
      </div>
      <div id="sf-world-stage" style="margin-top:24px;min-height:520px;border:1px solid var(--c-hairline);background:var(--c-surface-1);padding:20px;">
        <p style="margin:0 0 12px;color:var(--c-muted);font-size:13px;">Interactive ${escapeHtml(worldKey)} world loads here. Full accessible career graph remains available below.</p>
        <ul style="margin:0;padding-left:18px;display:grid;gap:6px;font-size:14px;">
          ${orderedProjects.slice(0, 6).map((p) => `<li><strong>${escapeHtml(p.name)}</strong>${p.outcome ? ` — ${escapeHtml(p.outcome)}` : ''}</li>`).join('')}
          ${visibleActivities.slice(0, 6).map((a) => `<li><strong>${escapeHtml(a.title)}</strong> (${escapeHtml(ACTIVITY_TYPE_LABELS[a.type])})</li>`).join('')}
        </ul>
      </div>
      <script id="sf-world-data" type="application/json">${safeJsonForScript({
        worldKey,
        ownerName: profile.basics.name,
        headline: profile.basics.headline,
        primaryColor: accent.accent,
        secondaryColor: accent.struct,
        bgColor: '#050506',
        qualitySetting: 'auto',
        motionIntensity: portfolio.motionIntensity,
        profile,
      })}</script>
    </section>`
        : ''
    }

    ${
      hasPlay
        ? `<!-- 8. Play (Lazy Breakout) -->
    <section id="play" class="sf-section" aria-labelledby="h-play">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;">
        <div>
          <span class="sf-label">Interactive Break</span>
          <h2 id="h-play" class="sf-display-silver sf-section-word" style="margin-top:8px;">Play</h2>
        </div>
        <a href="${hasContact ? '#contact' : '#top'}" style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:var(--c-muted);min-height:44px;display:inline-flex;align-items:center;">Skip game ↓</a>
      </div>

      <div class="sf-play-box">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;font-size:12px;color:var(--c-muted);">
          <span>Phrase matrix: <strong style="color:var(--c-text);">${escapeHtml(gamePhrase)}</strong></span>
          <span id="sf-game-hud" aria-live="polite">Score: 0 · Best: 0</span>
        </div>
        <div id="sf-game-wrap" class="sf-game-canvas-wrap">
          <canvas id="sf-game-canvas" width="760" height="320" aria-label="Brick breaker mini-game"></canvas>
          <div id="sf-game-overlay" style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(5,5,6,0.72);padding:20px;text-align:center;">
            <button type="button" id="sf-game-start" class="sf-btn-primary">Press to play</button>
            <span style="font-size:12px;color:var(--c-muted);">Arrow keys / A-D, mouse, or touch drag</span>
          </div>
        </div>
        <div style="display:none;gap:10px;" id="sf-game-touch-controls">
          <button type="button" id="sf-game-left" class="sf-btn-secondary" style="flex:1;min-height:48px;">◀ Move Left</button>
          <button type="button" id="sf-game-right" class="sf-btn-secondary" style="flex:1;min-height:48px;">Move Right ▶</button>
        </div>
      </div>
    </section>`
        : ''
    }

    ${
      hasContact
        ? `<!-- 9. Contact -->
    <section id="contact" class="sf-section" aria-labelledby="h-contact">
      <div class="sf-contact-grid">
        <div class="sf-contact-left">
          <span class="sf-label">Direct Channel</span>
          <h2 id="h-contact" class="sf-display-silver sf-contact-word" style="margin-top:12px;" data-sf-reveal="heading">
            <span>${escapeHtml(cfg.contactLine1)}</span><br/>
            <em class="sf-italic-accent">${escapeHtml(cfg.contactAccentWord)}</em><br/>
            <span>${escapeHtml(cfg.contactLine2)}</span>
          </h2>
        </div>

        <div class="sf-contact-right">
          <div class="sf-solid-card" style="display:grid;gap:16px;">
            ${
              hasEmail
                ? `<div>
                    <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:var(--c-muted);">Email</div>
                    <div style="font-size:17px;font-weight:600;word-break:break-word;margin-top:4px;">${escapeHtml(profile.basics.email!)}</div>
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
                    <a class="sf-btn-primary" href="mailto:${escapeHtml(profile.basics.email!)}">Send email</a>
                    <button type="button" id="sf-copy-email" class="sf-btn-secondary" data-email="${escapeHtml(profile.basics.email!)}">Copy email</button>
                    <span id="sf-copy-status" class="sr-only" aria-live="polite" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);"></span>
                  </div>`
                : ''
            }
            ${
              sanitizedWebsite || validLinks.length > 0
                ? `<div style="border-top:${hasEmail ? '1px solid var(--c-hairline)' : '0'};padding-top:${hasEmail ? '14px' : '0'};display:flex;flex-wrap:wrap;gap:14px;">
                    ${sanitizedWebsite ? `<a href="${escapeHtml(sanitizedWebsite)}" rel="noopener noreferrer" style="min-height:44px;display:inline-flex;align-items:center;">Website ↗</a>` : ''}
                    ${validLinks.map((l) => `<a href="${escapeHtml(l.url)}" rel="noopener noreferrer" style="min-height:44px;display:inline-flex;align-items:center;">${escapeHtml(l.label)} ↗</a>`).join('')}
                  </div>`
                : ''
            }
          </div>
        </div>
      </div>
    </section>`
        : ''
    }

    <footer class="sf-footer">
      <span>© ${currentYear} ${escapeHtml(profile.basics.name)}</span>
      <span style="display:inline-flex;align-items:center;gap:16px;flex-wrap:wrap;">
        ${portfolio.showMadeWithBadge ? '<span>Built with SignalFolio</span>' : ''}
        ${
          opts.reportEndpoint && opts.reportSubdomain
            ? '<button id="sf-report-trigger" type="button" style="background:none;border:0;padding:8px 0;min-height:44px;color:var(--c-muted);font:inherit;text-decoration:underline;cursor:pointer;">Report this portfolio</button>'
            : ''
        }
        <a href="#top" style="min-height:44px;display:inline-flex;align-items:center;">Back to top ↑</a>
      </span>
    </footer>
  </main>

  <!-- Accessible Case Study Overlay -->
  <dialog id="sf-case-dialog" class="sf-case-dialog" aria-labelledby="sf-case-title">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;border-bottom:1px solid var(--c-hairline);padding-bottom:14px;">
      <div>
        <div id="sf-case-role" class="sf-label">Project</div>
        <h2 id="sf-case-title" style="margin:6px 0 0;font-family:var(--font-display);font-size:clamp(1.5rem,3vw,2.2rem);text-transform:uppercase;"></h2>
      </div>
      <button type="button" id="sf-case-close" class="sf-btn-secondary" style="min-height:44px;padding:0 14px;" aria-label="Close case study">Close</button>
    </div>
    <div id="sf-case-body" style="padding-top:16px;display:grid;gap:14px;font-size:15px;"></div>
  </dialog>

  <script id="sf-cinematic-data" type="application/json">${cinematicPayload}</script>

  ${
    opts.reportEndpoint && opts.reportSubdomain
      ? `<dialog id="sf-report-dialog" aria-labelledby="sf-report-title" style="max-width:420px;width:calc(100% - 32px);border:1px solid var(--c-hairline-strong);background:var(--c-surface-1);color:var(--c-text);padding:20px;">
          <form id="sf-report-form" method="dialog" style="display:grid;gap:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
              <h2 id="sf-report-title" style="margin:0;font-size:16px;">Report this portfolio</h2>
              <button id="sf-report-close" type="button" style="background:none;border:1px solid var(--c-hairline);color:var(--c-text);padding:6px 10px;min-height:44px;cursor:pointer;">Close</button>
            </div>
            <label style="display:grid;gap:6px;font-size:13px;">
              <span>Reason</span>
              <select id="sf-report-reason" required style="padding:10px;border:1px solid var(--c-hairline);background:var(--c-bg);color:var(--c-text);font:inherit;">
                <option value="spam">Spam or scam</option>
                <option value="impersonation">Impersonation</option>
                <option value="offensive">Offensive content</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label style="display:grid;gap:6px;font-size:13px;">
              <span>Details (optional)</span>
              <textarea id="sf-report-details" rows="3" maxlength="800" style="padding:10px;border:1px solid var(--c-hairline);background:var(--c-bg);color:var(--c-text);font:inherit;"></textarea>
            </label>
            <p id="sf-report-status" role="status" style="margin:0;font-size:12px;color:var(--c-accent);display:none;"></p>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button id="sf-report-cancel" type="button" class="sf-btn-secondary">Cancel</button>
              <button id="sf-report-submit" type="submit" class="sf-btn-primary">Submit</button>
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
                statusEl.textContent = 'Report submitted to moderators.';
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
    opts.cinematicScriptUrl
      ? `<script type="module" src="${escapeHtml(opts.cinematicScriptUrl)}" defer></script>`
      : ''
  }

  ${
    opts.analyticsEndpoint
      ? `<script defer>
          (function(){
            try {
              var ep = ${JSON.stringify(opts.analyticsEndpoint)};
              var send = function(extra){
                var payload = JSON.stringify(Object.assign({ mode: 'immersive', token: ${JSON.stringify(opts.shareToken ?? null)}, referrer: document.referrer || 'direct' }, extra || {}));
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
                }, { threshold: 0.35 });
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
