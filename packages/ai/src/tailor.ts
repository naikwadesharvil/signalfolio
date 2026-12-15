import type { CareerProfileDoc } from '@signalfolio/schema';
import { getActiveProviderStatus, type AiProvider, type AiUsage } from './provider.js';

export interface TailorDiffItem {
  id: string;
  name: string;
  beforeRank: number;
  afterRank: number;
  matchedTerms: string[];
}

export interface TailoredSelectionResult {
  jobTitle: string;
  company: string;
  matchedKeywords: string[];
  projectIds: string[];
  experienceIds: string[];
  skillIds: string[];
  projectDiff: TailorDiffItem[];
  experienceDiff: TailorDiffItem[];
  usage: AiUsage;
}

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'are',
  'with',
  'that',
  'this',
  'from',
  'have',
  'your',
  'will',
  'about',
  'into',
  'using',
  'team',
  'work',
  'role',
  'years',
  'experience',
  'experienced',
  'seeking',
  'build',
  'building',
  'engineer',
  'software',
  'looking',
  'strong',
  'skills',
]);

function extractJdTokens(jdText: string): string[] {
  const words = jdText
    .toLowerCase()
    .replace(/[^a-z0-9.+/-]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return Array.from(new Set(words));
}

export async function tailorProfileForJob(
  profile: CareerProfileDoc,
  jobTitle: string,
  company: string,
  jobDescription: string,
  customProvider?: AiProvider,
): Promise<TailoredSelectionResult> {
  const provider = customProvider ?? (await getActiveProviderStatus()).provider;
  const jdTokens = extractJdTokens(`${jobTitle} ${jobDescription}`);
  const jdLower = `${jobTitle} ${jobDescription}`.toLowerCase();

  // Score existing projects strictly by overlap with existing text/techStack
  const scoredProjects = profile.projects.map((proj, beforeIdx) => {
    const blob = `${proj.name} ${proj.tagline} ${proj.description} ${proj.outcome ?? ''} ${proj.techStack.join(' ')}`.toLowerCase();
    const matchedTerms = jdTokens.filter((tok) => blob.includes(tok));
    return {
      id: proj.id,
      name: proj.name,
      beforeRank: beforeIdx + 1,
      score: matchedTerms.length * 10 + (proj.outcome ? 2 : 0),
      matchedTerms: matchedTerms.slice(0, 6),
    };
  });

  const sortedProjects = [...scoredProjects].sort(
    (a, b) => b.score - a.score || a.beforeRank - b.beforeRank,
  );

  // Score existing experience roles
  const scoredExp = profile.experience.map((exp, beforeIdx) => {
    const blob = `${exp.role} ${exp.company} ${exp.summary ?? ''} ${exp.highlights.map((h) => h.text).join(' ')}`.toLowerCase();
    const matchedTerms = jdTokens.filter((tok) => blob.includes(tok));
    return {
      id: exp.id,
      name: `${exp.role} · ${exp.company}`,
      beforeRank: beforeIdx + 1,
      score: matchedTerms.length * 10 + (exp.current ? 3 : 0),
      matchedTerms: matchedTerms.slice(0, 6),
    };
  });

  const sortedExp = [...scoredExp].sort(
    (a, b) => b.score - a.score || a.beforeRank - b.beforeRank,
  );

  // Score existing skills
  const sortedSkills = [...profile.skills].sort((a, b) => {
    const aMatch = jdLower.includes(a.name.toLowerCase()) ? 1 : 0;
    const bMatch = jdLower.includes(b.name.toLowerCase()) ? 1 : 0;
    return bMatch - aMatch || b.evidenceIds.length - a.evidenceIds.length;
  });

  const matchedKeywords = Array.from(
    new Set([
      ...sortedProjects.flatMap((p) => p.matchedTerms),
      ...sortedExp.flatMap((e) => e.matchedTerms),
    ]),
  ).slice(0, 12);

  // Log token accounting through active provider without inventing items
  const resp = await provider.generateText(
    'Select and reorder existing item IDs only.',
    `${jobTitle} ${company} ${jdTokens.slice(0, 40).join(' ')}`,
  );

  return {
    jobTitle,
    company,
    matchedKeywords,
    projectIds: sortedProjects.map((p) => p.id),
    experienceIds: sortedExp.map((e) => e.id),
    skillIds: sortedSkills.map((s) => s.id),
    projectDiff: sortedProjects.map((p, idx) => ({
      id: p.id,
      name: p.name,
      beforeRank: p.beforeRank,
      afterRank: idx + 1,
      matchedTerms: p.matchedTerms,
    })),
    experienceDiff: sortedExp.map((e, idx) => ({
      id: e.id,
      name: e.name,
      beforeRank: e.beforeRank,
      afterRank: idx + 1,
      matchedTerms: e.matchedTerms,
    })),
    usage: resp.usage,
  };
}
