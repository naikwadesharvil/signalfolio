import { z } from 'zod';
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
  activityIds: string[];
  projectDiff: TailorDiffItem[];
  experienceDiff: TailorDiffItem[];
  activityDiff: TailorDiffItem[];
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

  // Score existing visible activities & achievements
  const visibleActivities = profile.activities.filter((a) => a.visibility !== 'hidden');
  const scoredActivities = visibleActivities.map((act, beforeIdx) => {
    const blob = `${act.title} ${act.organization} ${act.role} ${act.description} ${act.impact ?? ''} ${act.skills.join(' ')}`.toLowerCase();
    const matchedTerms = jdTokens.filter((tok) => blob.includes(tok));
    return {
      id: act.id,
      name: act.title,
      beforeRank: beforeIdx + 1,
      score: matchedTerms.length * 10 + (act.evidenceIds.length > 0 ? 3 : 0),
      matchedTerms: matchedTerms.slice(0, 6),
    };
  });
  const sortedActivities = [...scoredActivities].sort(
    (a, b) => b.score - a.score || a.beforeRank - b.beforeRank,
  );

  const defaultProjectIds = sortedProjects.map((p) => p.id);
  const defaultExpIds = sortedExp.map((e) => e.id);
  const defaultSkillIds = sortedSkills.map((s) => s.id);
  const defaultActivityIds = sortedActivities.map((a) => a.id);

  let chosenProjectIds = defaultProjectIds;
  let chosenExpIds = defaultExpIds;
  let chosenSkillIds = defaultSkillIds;
  const chosenActivityIds = defaultActivityIds;
  let finalKeywords = matchedKeywords;

  const TailorSchema = z.object({
    projectIds: z.array(z.string()).default([]),
    experienceIds: z.array(z.string()).default([]),
    skillIds: z.array(z.string()).default([]),
    matchedKeywords: z.array(z.string()).default([]),
  });

  const { data: aiSelection, usage } = await provider.generateStructured(
    [
      'Rank EXISTING item IDs by relevance to the target job description. Never invent new IDs, projects, or roles.',
      'Return ONLY valid JSON: {"projectIds": string[], "experienceIds": string[], "skillIds": string[], "matchedKeywords": string[]}.',
    ].join(' '),
    JSON.stringify({
      jobTitle,
      company,
      jobDescription: jobDescription.slice(0, 2000),
      projects: profile.projects.map((p) => ({
        id: p.id,
        name: p.name,
        tagline: p.tagline,
        techStack: p.techStack,
      })),
      experience: profile.experience.map((e) => ({
        id: e.id,
        role: e.role,
        company: e.company,
      })),
      skills: profile.skills.map((s) => ({ id: s.id, name: s.name })),
    }),
    TailorSchema,
    () => ({
      projectIds: defaultProjectIds,
      experienceIds: defaultExpIds,
      skillIds: defaultSkillIds,
      matchedKeywords,
    }),
  );

  // Strictly keep only valid existing IDs and append any remaining existing items so zero data is fabricated or dropped
  const validProjSet = new Set(profile.projects.map((p) => p.id));
  const aiProjClean = Array.from(
    new Set((aiSelection.projectIds ?? []).filter((id) => validProjSet.has(id))),
  );
  if (aiProjClean.length > 0) {
    chosenProjectIds = [
      ...aiProjClean,
      ...defaultProjectIds.filter((id) => !aiProjClean.includes(id)),
    ];
  }

  const validExpSet = new Set(profile.experience.map((e) => e.id));
  const aiExpClean = Array.from(
    new Set((aiSelection.experienceIds ?? []).filter((id) => validExpSet.has(id))),
  );
  if (aiExpClean.length > 0) {
    chosenExpIds = [
      ...aiExpClean,
      ...defaultExpIds.filter((id) => !aiExpClean.includes(id)),
    ];
  }

  const validSkillSet = new Set(profile.skills.map((s) => s.id));
  const aiSkillClean = Array.from(
    new Set((aiSelection.skillIds ?? []).filter((id) => validSkillSet.has(id))),
  );
  if (aiSkillClean.length > 0) {
    chosenSkillIds = [
      ...aiSkillClean,
      ...defaultSkillIds.filter((id) => !aiSkillClean.includes(id)),
    ];
  }

  const rawKeywords = aiSelection.matchedKeywords ?? [];
  if (rawKeywords.length > 0) {
    const profileLower = JSON.stringify(profile).toLowerCase();
    const groundedKw = rawKeywords
      .filter((kw) => kw.length >= 2 && profileLower.includes(kw.toLowerCase()))
      .slice(0, 12);
    if (groundedKw.length > 0) finalKeywords = groundedKw;
  }

  const projById = new Map(scoredProjects.map((p) => [p.id, p]));
  const expById = new Map(scoredExp.map((e) => [e.id, e]));
  const actById = new Map(scoredActivities.map((a) => [a.id, a]));

  return {
    jobTitle,
    company,
    matchedKeywords: finalKeywords,
    projectIds: chosenProjectIds,
    experienceIds: chosenExpIds,
    skillIds: chosenSkillIds,
    activityIds: chosenActivityIds,
    projectDiff: chosenProjectIds.map((id, idx) => {
      const p = projById.get(id)!;
      return {
        id: p.id,
        name: p.name,
        beforeRank: p.beforeRank,
        afterRank: idx + 1,
        matchedTerms: p.matchedTerms,
      };
    }),
    experienceDiff: chosenExpIds.map((id, idx) => {
      const e = expById.get(id)!;
      return {
        id: e.id,
        name: e.name,
        beforeRank: e.beforeRank,
        afterRank: idx + 1,
        matchedTerms: e.matchedTerms,
      };
    }),
    activityDiff: chosenActivityIds.map((id, idx) => {
      const a = actById.get(id)!;
      return {
        id: a.id,
        name: a.name,
        beforeRank: a.beforeRank,
        afterRank: idx + 1,
        matchedTerms: a.matchedTerms,
      };
    }),
    usage,
  };
}
