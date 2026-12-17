import type { CareerProfileDoc, PortfolioDoc } from '@signalfolio/schema';
import { z } from 'zod';
import { evaluatePortfolioHealth } from './health.js';
import { getActiveProviderStatus, type AiProvider, type AiUsage } from './provider.js';

export interface ImprovedBulletResult {
  before: string;
  after: string;
  sourceSpan: string;
  status: 'supported' | 'unsupported';
  reason: string;
  usage: AiUsage;
}

export interface GapQuestion {
  id: 'goal' | 'role' | 'outcome';
  question: string;
  placeholder: string;
}

export interface GapDraftResult {
  tagline: string;
  description: string;
  outcome: string;
  sourceSpan: string;
  status: 'supported' | 'unsupported';
  usage: AiUsage;
}

export interface RepoCaseStudyResult {
  title: string;
  summary: string;
  highlights: Array<{ text: string; sourceSpan: string; status: 'supported' | 'unsupported' }>;
  usage: AiUsage;
}

const WEAK_VERB_REWRITES: Array<[RegExp, string]> = [
  [/\bworked on\b/gi, 'engineered'],
  [/\bhelped with\b/gi, 'contributed to'],
  [/\bresponsible for\b/gi, 'owned'],
  [/\bmade\b/gi, 'built'],
  [/\bdid\b/gi, 'executed'],
  [/\bfixed\b/gi, 'resolved'],
  [/\bimproved\b/gi, 'accelerated'],
];

const AWARD_RANKING_PATTERN =
  /\b(?:1st|2nd|3rd|\d+th|first|second|third|winner|finalist|semifinalist|medalist|gold|silver|bronze|champion|honorable mention|dean'?s list|valedictorian|summa cum laude|magna cum laude|cum laude|top\s+\d+|best\s+[a-z]+\s+(?:award|prize|hack))\b/gi;

const DATE_GROUND_PATTERN =
  /\b(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+(?:19|20)\d{2}|(?:19|20)\d{2}(?:[-/]\d{1,2})?)\b/gi;

export function verifyClaimGrounding(
  candidateText: string,
  sourceCorpus: string,
): { supported: boolean; ungroundedNumbers: string[]; ungroundedTokens: string[] } {
  const nums = candidateText.match(/\b\d+(?:\.\d+)?(?:[%xkmbt+]|\b)/gi) ?? [];
  const dates = candidateText.match(DATE_GROUND_PATTERN) ?? [];
  const awards = candidateText.match(AWARD_RANKING_PATTERN) ?? [];
  const corpusLower = sourceCorpus.toLowerCase();

  const ungroundedNumbers = nums.filter((n) => !corpusLower.includes(n.toLowerCase()));
  const ungroundedExtra = [...dates, ...awards].filter(
    (tok) => !corpusLower.includes(tok.toLowerCase()),
  );
  const ungroundedTokens = Array.from(new Set([...ungroundedNumbers, ...ungroundedExtra]));
  return {
    supported: ungroundedTokens.length === 0,
    ungroundedNumbers,
    ungroundedTokens,
  };
}

function deterministicImprove(before: string): string {
  let out = before.trim();
  for (const [pattern, replacement] of WEAK_VERB_REWRITES) {
    if (pattern.test(out)) {
      out = out.replace(pattern, replacement);
      break;
    }
  }
  if (out.length > 0) {
    out = out[0]!.toUpperCase() + out.slice(1);
    if (!/[.!?]$/.test(out)) out += '.';
  }
  if (out === before.trim() && out.length > 0) {
    // Clarify active phrasing without adding unsupported claims
    out = out.replace(/^(Built|Led|Designed|Implemented|Reduced)\b/, '$1 and shipped');
  }
  return out;
}

const ImproveSchema = z.object({
  after: z.string().min(1),
  sourceSpan: z.string().min(1),
});

export async function improveBullet(
  before: string,
  sourceContext: string,
  customProvider?: AiProvider,
): Promise<ImprovedBulletResult> {
  const provider = customProvider ?? (await getActiveProviderStatus()).provider;
  const corpus = `${before}\n${sourceContext}`;

  const { data, usage } = await provider.generateStructured(
    [
      'Rewrite the single resume bullet using stronger active engineering/design verbs.',
      'Strictly preserve ALL facts and numbers verbatim from the supplied input. Never invent percentages, counts, or claims.',
      'Return ONLY valid JSON with exact keys: {"after": "rewritten bullet sentence", "sourceSpan": "short verbatim quote from input"}.',
    ].join(' '),
    JSON.stringify({ bullet: before, sourceContext }),
    ImproveSchema,
    () => ({
      after: deterministicImprove(before),
      sourceSpan: before.trim().slice(0, 140),
    }),
  );

  let finalData = data;
  let finalUsage = usage;
  let grounding = verifyClaimGrounding(finalData.after, corpus);

  // If LLM hallucinated a number on first attempt, retry once with strict grounding reminder
  if (!grounding.supported && provider.kind === 'ollama') {
    const retry = await provider.generateStructured(
      `Your rewrite introduced numbers not present in the source (${grounding.ungroundedNumbers.join(', ')}). Rewrite again using ONLY numbers that appear in the input. Return JSON {"after": string, "sourceSpan": string}.`,
      JSON.stringify({ bullet: before, sourceContext }),
      ImproveSchema,
      () => ({
        after: deterministicImprove(before),
        sourceSpan: before.trim().slice(0, 140),
      }),
    );
    finalData = retry.data;
    finalUsage = {
      ...retry.usage,
      inputTokens: usage.inputTokens + retry.usage.inputTokens,
      outputTokens: usage.outputTokens + retry.usage.outputTokens,
      latencyMs: (usage.latencyMs ?? 0) + (retry.usage.latencyMs ?? 0),
    };
    grounding = verifyClaimGrounding(finalData.after, corpus);
  }

  return {
    before,
    after: finalData.after,
    sourceSpan: finalData.sourceSpan,
    status: grounding.supported ? 'supported' : 'unsupported',
    reason: grounding.supported
      ? 'All facts and metrics match the supplied source text.'
      : `Contains metrics not found in source: ${grounding.ungroundedNumbers.join(', ')}`,
    usage: finalUsage,
  };
}

export function getGapQuestions(projectName: string): GapQuestion[] {
  return [
    {
      id: 'goal',
      question: `What specific problem or goal did ${projectName || 'this project'} address?`,
      placeholder: 'e.g. Hiring managers could not read 3D portfolios quickly on mobile 4G.',
    },
    {
      id: 'role',
      question: 'What was your exact technical or design role?',
      placeholder: 'e.g. Architected the static HTML renderer and GPU quality watchdog.',
    },
    {
      id: 'outcome',
      question: 'What measurable outcome, usage, or artifact resulted?',
      placeholder: 'e.g. 1.1s mobile LCP and 400+ student users.',
    },
  ];
}

export async function draftFromGapAnswers(
  projectName: string,
  answers: { goal: string; role: string; outcome: string },
  customProvider?: AiProvider,
): Promise<GapDraftResult> {
  const provider = customProvider ?? (await getActiveProviderStatus()).provider;
  const combinedSource = `${answers.goal} ${answers.role} ${answers.outcome}`.trim();

  const DraftSchema = z.object({
    tagline: z.string().min(1),
    description: z.string().min(1),
    outcome: z.string().min(1),
  });

  const { data, usage } = await provider.generateStructured(
    [
      'Synthesize a concise project summary strictly from the 3 supplied user answers. Do NOT invent metrics, users, or claims.',
      'Return ONLY valid JSON with exact keys: {"tagline": "one-line summary", "description": "2-sentence technical summary", "outcome": "measured outcome copied from answers"}.',
    ].join(' '),
    JSON.stringify({ projectName, answers }),
    DraftSchema,
    () => ({
      tagline: answers.goal.trim().slice(0, 140) || `${projectName} project summary`,
      description: `${answers.role.trim()} ${answers.goal.trim()}`.trim(),
      outcome: answers.outcome.trim(),
    }),
  );

  const grounding = verifyClaimGrounding(
    `${data.tagline} ${data.description} ${data.outcome}`,
    combinedSource,
  );

  return {
    ...data,
    sourceSpan: combinedSource.slice(0, 180),
    status: grounding.supported ? 'supported' : 'unsupported',
    usage,
  };
}

export async function draftRepoCaseStudy(
  repo: { name: string; description: string; techStack: string[]; highlights: string[]; repoUrl?: string },
  customProvider?: AiProvider,
): Promise<RepoCaseStudyResult> {
  const provider = customProvider ?? (await getActiveProviderStatus()).provider;
  const corpus = `${repo.name} ${repo.description} ${repo.techStack.join(' ')} ${repo.highlights.join(' ')}`;

  const CaseStudySchema = z.object({
    title: z.string().min(1),
    summary: z.string().min(1),
    highlights: z.array(z.string()).min(1),
  });

  const { data, usage } = await provider.generateStructured(
    [
      'Draft a crisp engineering case study strictly grounded in the repository metadata and notes. Never invent metrics.',
      'Return ONLY valid JSON with exact keys: {"title": string, "summary": string, "highlights": string[]}.',
    ].join(' '),
    JSON.stringify(repo),
    CaseStudySchema,
    () => ({
      title: `${repo.name} — Engineering Case Study`,
      summary:
        repo.description ||
        `Built ${repo.name} using ${repo.techStack.join(', ') || 'TypeScript'}.`,
      highlights: [
        repo.highlights[0] || `Implemented core architecture with ${repo.techStack.join(', ') || 'modern tooling'}.`,
        ...(repo.repoUrl ? [`Public source repository documented at ${repo.repoUrl}.`] : []),
      ],
    }),
  );

  return {
    title: data.title,
    summary: data.summary,
    highlights: data.highlights.map((text) => ({
      text,
      sourceSpan: repo.highlights[0] ?? repo.description ?? repo.name,
      status: verifyClaimGrounding(text, corpus).supported ? 'supported' : 'unsupported',
    })),
    usage,
  };
}

export interface PortfolioCritiqueItem {
  id: string;
  severity: 'info' | 'warn';
  kind: 'deterministic' | 'ai-opinion';
  title: string;
  suggestion: string;
}

export interface PortfolioCritiqueResult {
  score: number;
  grade: 'Strong' | 'Good' | 'Needs work';
  items: PortfolioCritiqueItem[];
  aiSummary: string;
  usage: AiUsage;
}

export async function critiquePortfolio(
  profile: CareerProfileDoc,
  portfolio: PortfolioDoc,
  customProvider?: AiProvider,
): Promise<PortfolioCritiqueResult> {
  const provider = customProvider ?? (await getActiveProviderStatus()).provider;
  const health = evaluatePortfolioHealth(profile, portfolio);
  const items: PortfolioCritiqueItem[] = [];

  for (const check of health.checks) {
    if (check.status !== 'pass') {
      items.push({
        id: `crit-${check.id}`,
        severity: check.status === 'fail' ? 'warn' : 'info',
        kind: 'deterministic',
        title: check.label,
        suggestion: check.detail,
      });
    }
  }

  if (profile.basics.summary.length > 420) {
    items.push({
      id: 'crit-summary-length',
      severity: 'info',
      kind: 'deterministic',
      title: 'Trim top summary for 10-second recruiter scan',
      suggestion: `Your summary is ${profile.basics.summary.length} characters. Tightening to <= 300 characters makes Recruiter mode scannable above the fold.`,
    });
  }

  const unconfirmedClaims = portfolio.claims.filter((c) => c.status === 'unsupported');
  if (unconfirmedClaims.length > 0) {
    items.push({
      id: 'crit-claims-gate',
      severity: 'warn',
      kind: 'deterministic',
      title: `${unconfirmedClaims.length} unverified claim(s) in ledger`,
      suggestion: 'Review and confirm or remove flagged sentences in the Claims Ledger before publishing.',
    });
  }

  const CriticAiSchema = z.object({
    aiSummary: z.string().min(1),
    editorialTip: z.string().min(1),
  });

  const leadProject = profile.projects[0];
  const leadRole = profile.experience[0];
  const fallbackSummary = [
    `${profile.basics.name} leads with ${profile.projects.length} project(s) and ${profile.experience.length} role(s) targeting ${portfolio.templateKey} (${portfolio.defaultMode} default).`,
    leadProject
      ? `Anchor the first viewport around "${leadProject.name}"${leadProject.outcome ? ` (${leadProject.outcome})` : ''}.`
      : 'Add one flagship project with a measurable outcome so visitors immediately grasp impact.',
  ].join(' ');

  const fallbackTip =
    leadRole && leadRole.highlights.length === 0
      ? `Add 2 concrete highlight bullets under ${leadRole.role} at ${leadRole.company}.`
      : 'Lead Recruiter mode with 1-sentence measurable outcomes and keep 3D scenes tuned to balanced density.';

  const { data, usage } = await provider.generateStructured(
    [
      'Provide a concise editorial portfolio critique grounded strictly in the supplied projects, roles, and failing checks. Never invent facts.',
      'Return ONLY valid JSON with exact keys: {"aiSummary": "1-2 sentence synthesis", "editorialTip": "1 concrete next improvement"}.',
    ].join(' '),
    JSON.stringify({
      name: profile.basics.name,
      headline: profile.basics.headline,
      templateKey: portfolio.templateKey,
      healthScore: health.score,
      projectNames: profile.projects.map((p) => p.name),
      failingChecks: items.map((i) => i.title),
    }),
    CriticAiSchema,
    () => ({
      aiSummary: fallbackSummary,
      editorialTip: fallbackTip,
    }),
  );

  items.push({
    id: 'crit-ai-editorial',
    severity: 'info',
    kind: 'ai-opinion',
    title: 'Editorial positioning note (AI-generated opinion)',
    suggestion: data.editorialTip,
  });

  return {
    score: health.score,
    grade: health.grade,
    items,
    aiSummary: data.aiSummary,
    usage,
  };
}
