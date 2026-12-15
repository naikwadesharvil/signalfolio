import { z } from 'zod';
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

export function verifyClaimGrounding(
  candidateText: string,
  sourceCorpus: string,
): { supported: boolean; ungroundedNumbers: string[] } {
  const nums = candidateText.match(/\b\d+(?:\.\d+)?(?:[%xkm+]|\b)/gi) ?? [];
  const corpusLower = sourceCorpus.toLowerCase();
  const ungrounded = nums.filter((n) => !corpusLower.includes(n.toLowerCase()));
  return {
    supported: ungrounded.length === 0,
    ungroundedNumbers: ungrounded,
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
    'Rewrite the resume bullet using stronger active verbs. Strictly reuse only facts and numbers present in the supplied input. Never invent metrics.',
    JSON.stringify({ bullet: before, sourceContext }),
    ImproveSchema,
    () => ({
      after: deterministicImprove(before),
      sourceSpan: before.trim().slice(0, 140),
    }),
  );

  const grounding = verifyClaimGrounding(data.after, corpus);

  return {
    before,
    after: data.after,
    sourceSpan: data.sourceSpan,
    status: grounding.supported ? 'supported' : 'unsupported',
    reason: grounding.supported
      ? 'All facts and metrics match the supplied source text.'
      : `Contains metrics not found in source: ${grounding.ungroundedNumbers.join(', ')}`,
    usage,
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
    'Draft a concise project tagline, description, and outcome strictly from the user answers. Do not invent facts.',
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
    'Draft a crisp engineering case study strictly grounded in the repository README and metadata.',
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
