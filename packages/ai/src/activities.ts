import { z } from 'zod';
import {
  ACTIVITY_TYPE_LABELS,
  ActivityTypeSchema,
  makeProvenance,
  type ActivityItem,
  type ActivityType,
} from '@signalfolio/schema';
import { verifyClaimGrounding } from './assist.js';
import { getActiveProviderStatus, type AiProvider, type AiUsage } from './provider.js';

export function classifyActivityType(text: string, hintHeading = ''): ActivityType {
  const combined = `${hintHeading} ${text}`.toLowerCase();
  if (/\b(hackathon|hack\s*mit|devpost|ctf|kaggle|competition|contest|olympiad|icpc)\b/.test(combined)) {
    return 'hackathon';
  }
  if (/\b(volunteer|community|nonprofit|charity|civic|food\s*bank|habitat|tutoring\s+underprivileged)\b/.test(combined)) {
    return 'volunteering';
  }
  if (/\b(certif|coursera|aws\s+certified|udemy|credential|license|nanodegree|coursework)\b/.test(combined)) {
    return 'certification';
  }
  if (/\b(open\s*source|maintainer|pull\s*request|contributor|oss)\b/.test(combined)) {
    return 'open_source';
  }
  if (/\b(paper|journal|ieee|acm\s+sig|arxiv|publication|thesis|co-?author|research\s+symposium)\b/.test(combined)) {
    return 'research';
  }
  if (/\b(workshop|bootcamp|seminar\s+series|hands-on\s+lab|training)\b/.test(combined)) {
    return 'workshop';
  }
  if (/\b(speaker|keynote|panelist|talk|conference|lightning\s+talk|meetup\s+host)\b/.test(combined)) {
    return 'talk_event';
  }
  if (/\b(mentor|mentoring|teaching\s+assistant|peer\s+advisor|coach|ta\b)\b/.test(combined)) {
    return 'mentoring';
  }
  if (/\b(scholarship|fellowship|grant|award|prize|dean'?s\s+list|honors|medalist|winner|finalist)\b/.test(combined)) {
    return 'scholarship_award';
  }
  if (/\b(varsity|athletics|orchestra|choir|band|theater|theatre|sports|captain\s+of\s+.*team|marathon|art\s+exhibit)\b/.test(combined)) {
    return 'sports_arts';
  }
  if (/\b(president|vice\s+president|chair|treasurer|secretary|club|society|chapter|organizer|student\s+government|lead)\b/.test(combined)) {
    return 'club_leadership';
  }
  return 'club_leadership';
}

export interface ActivityDraftFromQuestionsInput {
  type: ActivityType;
  title?: string;
  organization?: string;
  answers: {
    goal: string;
    role: string;
    outcome: string;
  };
  knownSkills?: string[];
}

export interface ActivityDraftResult {
  description: string;
  impact: string;
  skills: string[];
  sourceSpan: string;
  status: 'supported' | 'unsupported';
  ungroundedTokens: string[];
  usage: AiUsage;
}

const ActivityDraftSchema = z.object({
  description: z.string().min(4).max(800),
  impact: z.string().max(400).default(''),
  skills: z.array(z.string().min(1).max(60)).max(8).default([]),
  sourceSpan: z.string().min(1),
});

export async function draftActivityFromThreeQuestions(
  input: ActivityDraftFromQuestionsInput,
  customProvider?: AiProvider,
): Promise<ActivityDraftResult> {
  const provider = customProvider ?? (await getActiveProviderStatus()).provider;
  const sourceCorpus = [
    input.title ?? '',
    input.organization ?? '',
    input.answers.goal,
    input.answers.role,
    input.answers.outcome,
  ]
    .filter(Boolean)
    .join('\n');

  const extractMatchingSkills = (txt: string) =>
    (input.knownSkills ?? [])
      .filter((sk) => txt.toLowerCase().includes(sk.toLowerCase()))
      .slice(0, 6);

  const deterministicFallback = () => {
    const cleanGoal = input.answers.goal.trim().replace(/[.]+$/, '');
    const cleanRole = input.answers.role.trim().replace(/[.]+$/, '');
    const cleanOutcome = input.answers.outcome.trim().replace(/[.]+$/, '');
    const descParts = [cleanRole ? `Served as ${cleanRole}` : '', cleanGoal ? `to ${cleanGoal}` : '']
      .filter(Boolean)
      .join(' ');
    return {
      description: descParts ? `${descParts}.` : `${ACTIVITY_TYPE_LABELS[input.type]} contribution.`,
      impact: cleanOutcome ? `${cleanOutcome}.` : '',
      skills: extractMatchingSkills(sourceCorpus),
      sourceSpan: sourceCorpus.slice(0, 160) || ACTIVITY_TYPE_LABELS[input.type],
    };
  };

  const { data, usage } = await provider.generateStructured(
    [
      'Write a concise activity description and optional impact line from the user answers.',
      'Strictly NEVER invent any number, percentage, date, ranking, or award absent from the user input.',
      'Return JSON: {"description": string, "impact": string, "skills": string[], "sourceSpan": string}.',
    ].join(' '),
    JSON.stringify(input),
    ActivityDraftSchema,
    deterministicFallback,
  );

  const combinedText = `${data.description} ${data.impact ?? ''}`.trim();
  const grounding = verifyClaimGrounding(combinedText, sourceCorpus);
  const rawSkills = data.skills ?? [];

  return {
    description: data.description,
    impact: data.impact ?? '',
    skills: rawSkills.length > 0 ? rawSkills : extractMatchingSkills(sourceCorpus),
    sourceSpan: data.sourceSpan,
    status: grounding.supported ? 'supported' : 'unsupported',
    ungroundedTokens: grounding.ungroundedTokens,
    usage,
  };
}

export interface QuickCaptureResult {
  activity: ActivityItem;
  suggestedEvidence?: {
    title: string;
    url: string;
    kind: 'link';
  };
  status: 'supported' | 'unsupported';
  ungroundedTokens: string[];
  usage: AiUsage;
}

const QuickCaptureSchema = z.object({
  type: ActivityTypeSchema.default('certification'),
  title: z.string().min(2).max(160),
  organization: z.string().max(140).default(''),
  role: z.string().max(120).default(''),
  startDate: z.string().max(40).optional(),
  endDate: z.string().max(40).optional(),
  description: z.string().max(1000).default(''),
  impact: z.string().max(400).optional(),
  skills: z.array(z.string().min(1).max(60)).max(8).default([]),
  url: z.string().optional(),
});

function deterministicQuickCapture(rawText: string, urlHint?: string) {
  const cleanText = rawText.trim();
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const urlMatch = cleanText.match(/https?:\/\/[^\s<>)"']+/i);
  const detectedUrl = urlHint?.trim() || urlMatch?.[0] || (/^https?:\/\//i.test(cleanText) ? cleanText : undefined);

  let title = lines[0] ?? 'Captured Achievement';
  if (/^https?:\/\//i.test(title)) {
    try {
      const u = new URL(title);
      const slug = u.pathname.split('/').filter(Boolean).pop() ?? u.hostname;
      title = slug.replace(/[-_]+/g, ' ').replace(/\.[a-z0-9]+$/i, '').trim() || u.hostname;
    } catch {
      title = 'External Credential';
    }
  }
  title = title.replace(/^(subject|re|congratulations|certified|awarded):\s*/i, '').slice(0, 140);

  const orgMatch = cleanText.match(/(?:issued by|from|by|at|with|hosted by|organized by)\s+([A-Z][A-Za-z0-9&.\- ]{2,48})/);
  const organization = orgMatch?.[1]?.trim() ?? '';

  const dateMatch = cleanText.match(/\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}|(?:19|20)\d{2}(?:-\d{2})?)\b/i);
  const type = classifyActivityType(cleanText);
  const description = lines.slice(0, 3).join(' ').slice(0, 480);

  return {
    type,
    title: title || 'Captured Activity',
    organization,
    role: '',
    startDate: dateMatch?.[1],
    endDate: undefined,
    description: /^https?:\/\//i.test(description) ? '' : description,
    impact: undefined,
    skills: [],
    url: detectedUrl,
  };
}

export async function parseQuickCaptureActivity(
  input: { rawText: string; urlHint?: string },
  customProvider?: AiProvider,
): Promise<QuickCaptureResult> {
  const provider = customProvider ?? (await getActiveProviderStatus()).provider;
  const corpus = `${input.rawText}\n${input.urlHint ?? ''}`.trim();

  const { data, usage } = await provider.generateStructured(
    [
      'Extract one structured extracurricular/achievement/certification item from the pasted text or URL string.',
      'Use ONLY facts present in the text. Leave fields empty if not stated; never invent dates, metrics, or rankings.',
      'Return JSON matching {type, title, organization, role, startDate, endDate, description, impact, skills, url}.',
    ].join(' '),
    corpus.slice(0, 3000),
    QuickCaptureSchema,
    () => deterministicQuickCapture(input.rawText, input.urlHint),
  );

  const combinedGenerated = `${data.title} ${data.organization} ${data.role} ${data.description} ${data.impact ?? ''} ${data.startDate ?? ''} ${data.endDate ?? ''}`;
  const grounding = verifyClaimGrounding(combinedGenerated, corpus);
  const supported = grounding.supported;
  const id = `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const activity: ActivityItem = {
    id,
    type: data.type ?? 'certification',
    title: data.title,
    organization: data.organization ?? '',
    role: data.role ?? '',
    startDate: data.startDate,
    endDate: data.endDate,
    description: data.description ?? '',
    impact: data.impact,
    skills: data.skills ?? [],
    relatedProjectIds: [],
    evidenceIds: [],
    visibility: 'public',
    order: 0,
    provenance: makeProvenance(supported ? 'ai-accepted' : 'ai-suggested', {
      ref: 'quick-capture',
      span: corpus.slice(0, 180),
      confidence: supported ? 0.9 : 0.6,
    }),
  };

  let suggestedEvidence: QuickCaptureResult['suggestedEvidence'];
  if (data.url && /^https?:\/\//i.test(data.url)) {
    suggestedEvidence = {
      title: data.title,
      url: data.url,
      kind: 'link',
    };
  }

  return {
    activity,
    suggestedEvidence,
    status: supported ? 'supported' : 'unsupported',
    ungroundedTokens: grounding.ungroundedTokens,
    usage,
  };
}
