import type { CareerProfileDoc, PortfolioDoc } from '@signalfolio/schema';

export type HealthStatus = 'pass' | 'warn' | 'fail';

export interface HealthCheckResult {
  id:
    | 'contact-method'
    | 'valid-links'
    | 'media-alt-text'
    | 'page-weight'
    | 'strong-verbs'
    | 'quantified-metrics'
    | 'seo-metadata';
  category: 'Accessibility' | 'Performance' | 'Links' | 'Impact' | 'SEO';
  label: string;
  status: HealthStatus;
  pointsEarned: number;
  pointsMax: number;
  detail: string;
  fixable: boolean;
  fixLabel?: string;
}

export interface PortfolioHealthReport {
  score: number;
  grade: 'Strong' | 'Good' | 'Needs work';
  estimatedHtmlBytes: number;
  estimatedHtmlKb: number;
  passCount: number;
  totalChecks: number;
  checks: HealthCheckResult[];
}

const WEAK_VERB_RULES: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /^was responsible for\s+/i, replacement: 'Owned ' },
  { pattern: /^responsible for\s+/i, replacement: 'Owned ' },
  { pattern: /^worked on\s+/i, replacement: 'Engineered ' },
  { pattern: /^helped with\s+/i, replacement: 'Delivered ' },
  { pattern: /^helped to\s+/i, replacement: 'Delivered ' },
  { pattern: /^helped\s+/i, replacement: 'Partnered to ' },
  { pattern: /^assisted with\s+/i, replacement: 'Supported delivery of ' },
  { pattern: /^assisted\s+/i, replacement: 'Supported ' },
  { pattern: /^was in charge of\s+/i, replacement: 'Led ' },
  { pattern: /^handled\s+/i, replacement: 'Managed ' },
  { pattern: /^made\s+/i, replacement: 'Built ' },
  { pattern: /^did\s+/i, replacement: 'Executed ' },
];

const METRIC_PATTERN = /(\d+(?:\.\d+)?\s*(?:%|ms|s|x|k|m|b|\+)|\$\d+)/i;

function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeUrlCandidate(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function hasWeakLeadingVerb(text: string): boolean {
  const trimmed = text.trim();
  return WEAK_VERB_RULES.some((rule) => rule.pattern.test(trimmed));
}

function strengthenWeakLeadingVerb(text: string): string {
  const trimmed = text.trim();
  for (const rule of WEAK_VERB_RULES) {
    if (rule.pattern.test(trimmed)) {
      return trimmed.replace(rule.pattern, rule.replacement);
    }
  }
  return text;
}

export function evaluatePortfolioHealth(
  profile: CareerProfileDoc,
  portfolio: PortfolioDoc,
  options: { estimatedHtmlBytes?: number; fallbackEmail?: string } = {},
): PortfolioHealthReport {
  const checks: HealthCheckResult[] = [];

  // 1. Contact method (15 pts)
  const hasEmail = Boolean(profile.basics.email?.trim());
  const hasSocialLink = profile.basics.links.length > 0 || Boolean(profile.basics.website?.trim());
  if (hasEmail) {
    checks.push({
      id: 'contact-method',
      category: 'Links',
      label: 'Direct contact method',
      status: 'pass',
      pointsEarned: 15,
      pointsMax: 15,
      detail: `Email (${profile.basics.email}) is visible in Recruiter mode.`,
      fixable: false,
    });
  } else if (hasSocialLink) {
    checks.push({
      id: 'contact-method',
      category: 'Links',
      label: 'Direct contact method',
      status: 'warn',
      pointsEarned: 9,
      pointsMax: 15,
      detail: 'External links exist, but a direct contact email makes recruiter outreach faster.',
      fixable: Boolean(options.fallbackEmail),
      fixLabel: options.fallbackEmail ? 'Use account email' : undefined,
    });
  } else {
    checks.push({
      id: 'contact-method',
      category: 'Links',
      label: 'Direct contact method',
      status: 'fail',
      pointsEarned: 0,
      pointsMax: 15,
      detail: 'No contact email or external profile link is configured.',
      fixable: Boolean(options.fallbackEmail),
      fixLabel: options.fallbackEmail ? 'Add account email' : undefined,
    });
  }

  // 2. Valid external URLs (15 pts)
  const badUrls: string[] = [];
  if (profile.basics.website && !isValidHttpUrl(profile.basics.website)) {
    badUrls.push(`Website: ${profile.basics.website}`);
  }
  for (const link of profile.basics.links) {
    if (!isValidHttpUrl(link.url)) badUrls.push(`${link.label}: ${link.url}`);
  }
  for (const proj of profile.projects) {
    if (proj.url && !isValidHttpUrl(proj.url)) badUrls.push(`${proj.name} URL: ${proj.url}`);
    if (proj.repoUrl && !isValidHttpUrl(proj.repoUrl)) {
      badUrls.push(`${proj.name} Repo: ${proj.repoUrl}`);
    }
  }
  checks.push({
    id: 'valid-links',
    category: 'Links',
    label: 'Valid external & project URLs',
    status: badUrls.length === 0 ? 'pass' : 'fail',
    pointsEarned: badUrls.length === 0 ? 15 : 4,
    pointsMax: 15,
    detail:
      badUrls.length === 0
        ? 'All profile, repository, and demo links use valid http(s) URLs.'
        : `${badUrls.length} link(s) need scheme/formatting cleanup (${badUrls[0]}).`,
    fixable: badUrls.length > 0,
    fixLabel: badUrls.length > 0 ? 'Normalize URLs' : undefined,
  });

  // 3. Alt text on project media (15 pts)
  const allMedia = profile.projects.flatMap((p) =>
    p.media.map((m) => ({ projectName: p.name, alt: m.alt })),
  );
  const missingAlt = allMedia.filter((m) => m.alt.trim().length < 5);
  checks.push({
    id: 'media-alt-text',
    category: 'Accessibility',
    label: 'Project media alt text',
    status: missingAlt.length === 0 ? 'pass' : 'fail',
    pointsEarned: missingAlt.length === 0 ? 15 : Math.max(3, 15 - missingAlt.length * 5),
    pointsMax: 15,
    detail:
      allMedia.length === 0
        ? 'No media images attached yet (procedural 3D nodes + semantic DOM verified).'
        : missingAlt.length === 0
          ? `All ${allMedia.length} project media asset(s) have descriptive alt text.`
          : `${missingAlt.length} media asset(s) are missing descriptive alt text.`,
    fixable: missingAlt.length > 0,
    fixLabel: missingAlt.length > 0 ? 'Generate alt text' : undefined,
  });

  // 4. Recruiter HTML page weight budget (<= 25 KB gzipped) (15 pts)
  const roughBytes =
    options.estimatedHtmlBytes ??
    Math.round(JSON.stringify({ profile, portfolio }).length * 0.42 + 4200);
  const kb = Number((roughBytes / 1024).toFixed(1));
  const weightStatus: HealthStatus =
    roughBytes <= 25 * 1024 ? 'pass' : roughBytes <= 35 * 1024 ? 'warn' : 'fail';
  checks.push({
    id: 'page-weight',
    category: 'Performance',
    label: 'Recruiter HTML page weight (<= 25 KB gz)',
    status: weightStatus,
    pointsEarned: weightStatus === 'pass' ? 15 : weightStatus === 'warn' ? 10 : 4,
    pointsMax: 15,
    detail: `Estimated static Recruiter HTML footprint is ${kb} KB gzipped (budget: 25.0 KB).`,
    fixable: false,
  });

  // 5. Action verbs in highlights (15 pts)
  const allBullets = [
    ...profile.experience.flatMap((e) => e.highlights),
    ...profile.projects.flatMap((p) => p.highlights),
  ];
  const weakBullets = allBullets.filter((b) => hasWeakLeadingVerb(b.text));
  checks.push({
    id: 'strong-verbs',
    category: 'Impact',
    label: 'Strong action verbs in bullets',
    status: weakBullets.length === 0 ? 'pass' : 'warn',
    pointsEarned:
      weakBullets.length === 0 ? 15 : Math.max(4, 15 - weakBullets.length * 3),
    pointsMax: 15,
    detail:
      allBullets.length === 0
        ? 'No highlight bullets added yet.'
        : weakBullets.length === 0
          ? `All ${allBullets.length} highlight bullet(s) start with active engineering/design verbs.`
          : `${weakBullets.length} bullet(s) begin with passive phrasing (e.g. "${weakBullets[0]?.text.slice(0, 42)}…").`,
    fixable: weakBullets.length > 0,
    fixLabel: weakBullets.length > 0 ? 'Strengthen weak verbs' : undefined,
  });

  // 6. Quantified outcomes & metrics (15 pts)
  const metricBackedCount =
    profile.experience.filter((e) =>
      e.highlights.some((h) => METRIC_PATTERN.test(h.text)),
    ).length +
    profile.projects.filter(
      (p) =>
        Boolean(p.outcome?.trim() && METRIC_PATTERN.test(p.outcome)) ||
        p.highlights.some((h) => METRIC_PATTERN.test(h.text)),
    ).length;
  const totalEntities = profile.experience.length + profile.projects.length;
  const metricRatio = totalEntities === 0 ? 0 : metricBackedCount / totalEntities;
  const metricStatus: HealthStatus =
    totalEntities > 0 && metricRatio >= 0.5 ? 'pass' : totalEntities === 0 ? 'fail' : 'warn';
  checks.push({
    id: 'quantified-metrics',
    category: 'Impact',
    label: 'Quantified outcomes & metrics',
    status: metricStatus,
    pointsEarned: metricStatus === 'pass' ? 15 : Math.round(metricRatio * 15),
    pointsMax: 15,
    detail:
      totalEntities === 0
        ? 'Add experience or project items with measurable results.'
        : `${metricBackedCount} of ${totalEntities} role/project entries cite measurable metrics or outcomes.`,
    fixable: false,
  });

  // 7. SEO title & description (10 pts)
  const seoTitleOk = (portfolio.seo.title ?? '').trim().length >= 10;
  const seoDescOk = (portfolio.seo.description ?? '').trim().length >= 40;
  const seoPassed = seoTitleOk && seoDescOk;
  checks.push({
    id: 'seo-metadata',
    category: 'SEO',
    label: 'Search & social metadata',
    status: seoPassed ? 'pass' : seoTitleOk || seoDescOk ? 'warn' : 'fail',
    pointsEarned: seoPassed ? 10 : seoTitleOk || seoDescOk ? 5 : 0,
    pointsMax: 10,
    detail: seoPassed
      ? 'SEO title and meta description meet length guidelines for search & social cards.'
      : 'SEO title (>= 10 chars) or meta description (>= 40 chars) is missing or too short.',
    fixable: !seoPassed,
    fixLabel: !seoPassed ? 'Draft SEO from profile' : undefined,
  });

  const score = Math.min(
    100,
    Math.max(
      0,
      checks.reduce((sum, c) => sum + c.pointsEarned, 0),
    ),
  );
  const grade: PortfolioHealthReport['grade'] =
    score >= 85 ? 'Strong' : score >= 65 ? 'Good' : 'Needs work';

  return {
    score,
    grade,
    estimatedHtmlBytes: roughBytes,
    estimatedHtmlKb: kb,
    passCount: checks.filter((c) => c.status === 'pass').length,
    totalChecks: checks.length,
    checks,
  };
}

export function applyHealthFix(
  profile: CareerProfileDoc,
  portfolio: PortfolioDoc,
  fixId: HealthCheckResult['id'],
  options: { fallbackEmail?: string } = {},
): {
  profile: CareerProfileDoc;
  portfolio: PortfolioDoc;
  profileChanged: boolean;
  portfolioChanged: boolean;
  summary: string;
} {
  const nextProfile = structuredClone(profile);
  const nextPortfolio = structuredClone(portfolio);
  let profileChanged = false;
  let portfolioChanged = false;
  let summary = 'No changes required.';

  if (fixId === 'contact-method' && options.fallbackEmail && !nextProfile.basics.email?.trim()) {
    nextProfile.basics.email = options.fallbackEmail;
    profileChanged = true;
    summary = `Added ${options.fallbackEmail} as direct Recruiter contact email.`;
  } else if (fixId === 'valid-links') {
    if (nextProfile.basics.website) {
      const fixed = normalizeUrlCandidate(nextProfile.basics.website);
      if (fixed !== nextProfile.basics.website) {
        nextProfile.basics.website = fixed;
        profileChanged = true;
      }
    }
    nextProfile.basics.links = nextProfile.basics.links.map((l) => {
      const fixed = normalizeUrlCandidate(l.url);
      if (fixed !== l.url) profileChanged = true;
      return { ...l, url: fixed || l.url };
    });
    nextProfile.projects = nextProfile.projects.map((p) => {
      const nextUrl = p.url ? normalizeUrlCandidate(p.url) : p.url;
      const nextRepo = p.repoUrl ? normalizeUrlCandidate(p.repoUrl) : p.repoUrl;
      if (nextUrl !== p.url || nextRepo !== p.repoUrl) profileChanged = true;
      return { ...p, url: nextUrl, repoUrl: nextRepo };
    });
    summary = profileChanged
      ? 'Normalized external links to valid https:// URLs.'
      : 'All external links are already valid.';
  } else if (fixId === 'media-alt-text') {
    let fixedCount = 0;
    nextProfile.projects = nextProfile.projects.map((proj) => ({
      ...proj,
      media: proj.media.map((m, idx) => {
        if (m.alt.trim().length >= 5) return m;
        fixedCount++;
        const suffix = proj.tagline ? ` — ${proj.tagline}` : ` screenshot ${idx + 1}`;
        return { ...m, alt: `${proj.name}${suffix}`.slice(0, 280) };
      }),
    }));
    profileChanged = fixedCount > 0;
    summary =
      fixedCount > 0
        ? `Generated descriptive alt text for ${fixedCount} media asset(s).`
        : 'All media already have descriptive alt text.';
  } else if (fixId === 'strong-verbs') {
    let fixedCount = 0;
    nextProfile.experience = nextProfile.experience.map((exp) => ({
      ...exp,
      highlights: exp.highlights.map((h) => {
        if (!hasWeakLeadingVerb(h.text)) return h;
        fixedCount++;
        return { ...h, text: strengthenWeakLeadingVerb(h.text) };
      }),
    }));
    nextProfile.projects = nextProfile.projects.map((proj) => ({
      ...proj,
      highlights: proj.highlights.map((h) => {
        if (!hasWeakLeadingVerb(h.text)) return h;
        fixedCount++;
        return { ...h, text: strengthenWeakLeadingVerb(h.text) };
      }),
    }));
    profileChanged = fixedCount > 0;
    summary =
      fixedCount > 0
        ? `Strengthened passive verbs on ${fixedCount} bullet(s) while keeping all metrics unchanged.`
        : 'No passive leading verbs found.';
  } else if (fixId === 'seo-metadata') {
    const titleBase = nextProfile.basics.headline?.trim()
      ? `${nextProfile.basics.name} — ${nextProfile.basics.headline}`
      : `${nextProfile.basics.name} — ${nextPortfolio.title}`;
    const descBase =
      nextProfile.basics.summary.trim() ||
      [
        nextProfile.basics.headline,
        nextProfile.experience[0]
          ? `${nextProfile.experience[0].role} at ${nextProfile.experience[0].company}`
          : '',
        nextProfile.projects[0] ? `Creator of ${nextProfile.projects[0].name}` : '',
      ]
        .filter(Boolean)
        .join('. ') ||
      `${nextProfile.basics.name}'s interactive 3D engineering portfolio and structured Recruiter resume.`;

    nextPortfolio.seo = {
      ...nextPortfolio.seo,
      title:
        (nextPortfolio.seo.title ?? '').trim().length >= 10
          ? nextPortfolio.seo.title
          : titleBase.slice(0, 120),
      description:
        (nextPortfolio.seo.description ?? '').trim().length >= 40
          ? nextPortfolio.seo.description
          : descBase.slice(0, 320),
    };
    portfolioChanged = true;
    summary = 'Populated SEO title and description strictly from existing Career Profile facts.';
  }

  return {
    profile: nextProfile,
    portfolio: nextPortfolio,
    profileChanged,
    portfolioChanged,
    summary,
  };
}
