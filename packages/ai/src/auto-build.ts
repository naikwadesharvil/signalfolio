import { z } from 'zod';
import {
  PortfolioDocSchema,
  createDefaultPortfolioDoc,
  type CareerProfileDoc,
  type ClaimRecord,
  type PalettePreset,
  type PortfolioDoc,
  type TemplateKey,
} from '@signalfolio/schema';
import { verifyClaimGrounding } from './assist.js';
import { getActiveProviderStatus, type AiProvider, type AiUsage } from './provider.js';
import {
  detectCandidateRole,
  recommendTemplateForRole,
  type DetectedCandidateRole,
} from './resume-parser.js';

export interface AutoBuildPortfolioOptions {
  sourceRef: string;
  rawText?: string;
  provider?: AiProvider;
  allowedTemplates?: Partial<Record<TemplateKey, boolean>>;
  existingDraft?: PortfolioDoc | null;
}

export interface AutoBuildPortfolioResult {
  draftDoc: PortfolioDoc;
  detectedRole: DetectedCandidateRole;
  templateKey: TemplateKey;
  reason: string;
  aiUsage: AiUsage;
}

const SectionCopySchema = z.object({
  aboutIntro: z.string().min(4).max(320),
  projectsIntro: z.string().min(4).max(260),
  experienceIntro: z.string().min(4).max(260),
});

function buildEvidenceCorpus(profile: CareerProfileDoc, rawText?: string): string {
  const pieces = [
    profile.basics.name,
    profile.basics.headline,
    profile.basics.summary,
    ...profile.experience.map(
      (e) => `${e.role} ${e.company} ${e.startDate} ${e.highlights.map((h) => h.text).join(' ')}`,
    ),
    ...profile.projects.map(
      (p) => `${p.name} ${p.tagline} ${p.description} ${p.outcome ?? ''} ${p.techStack.join(' ')}`,
    ),
    ...profile.education.map((ed) => `${ed.degree} ${ed.institution} ${ed.field ?? ''}`),
    ...profile.skills.map((s) => s.name),
  ];
  if (rawText) pieces.push(rawText);
  return pieces.filter(Boolean).join('\n');
}

function chooseAvailableTemplate(
  recommended: TemplateKey,
  allowedTemplates?: Partial<Record<TemplateKey, boolean>>,
): TemplateKey {
  if (!allowedTemplates) return recommended;
  if (allowedTemplates[recommended] !== false) return recommended;
  const fallbackOrder: TemplateKey[] = ['cinematic', 'constellation', 'path', 'gallery'];
  for (const key of fallbackOrder) {
    if (allowedTemplates[key] !== false) return key;
  }
  return recommended;
}

function paletteForRole(role: DetectedCandidateRole): PalettePreset {
  if (role === 'designer') return 'electric-cool';
  if (role === 'student' || role === 'career_changer') return 'amber-forge';
  return 'signal-lime';
}

export async function buildPortfolioDraftFromProfile(
  profile: CareerProfileDoc,
  opts: AutoBuildPortfolioOptions,
): Promise<AutoBuildPortfolioResult> {
  const detectedRole = detectCandidateRole(profile);
  const rawTemplate = recommendTemplateForRole(detectedRole);
  const templateKey = chooseAvailableTemplate(rawTemplate, opts.allowedTemplates);
  const roleReasonMap: Record<DetectedCandidateRole, string> = {
    developer: 'Detected software/systems profile -> Cinematic flagship showcase with interactive particle hero.',
    designer: 'Detected product/visual design profile -> Cinematic asymmetric work plates & case studies.',
    student: 'Detected student/early-career profile -> Cinematic narrative spotlight & clean recruiter layout.',
    career_changer: 'Detected career-transition profile -> Cinematic flagship portfolio with clear progression.',
  };

  const corpus = buildEvidenceCorpus(profile, opts.rawText);
  const primaryExp = profile.experience[0];
  const primaryProj = profile.projects[0];
  const primarySkillNames = profile.skills
    .slice(0, 4)
    .map((s) => s.name)
    .join(', ');

  const deterministicFallback = (): z.infer<typeof SectionCopySchema> => ({
    aboutIntro:
      profile.basics.summary ||
      profile.basics.headline ||
      `${profile.basics.name}${primarySkillNames ? ` working across ${primarySkillNames}` : ''}.`,
    projectsIntro: primaryProj
      ? `Selected work including ${primaryProj.name}${profile.projects.length > 1 ? ` and ${profile.projects.length - 1} additional build${profile.projects.length > 2 ? 's' : ''}` : ''}.`
      : 'Selected work and technical artifacts from uploaded resume.',
    experienceIntro: primaryExp
      ? `Experience spanning ${primaryExp.role}${primaryExp.company ? ` at ${primaryExp.company}` : ''}${profile.experience.length > 1 ? ` and ${profile.experience.length - 1} prior role${profile.experience.length > 2 ? 's' : ''}` : ''}.`
      : 'Work history, coursework, and practical experience.',
  });

  const provider = opts.provider ?? (await getActiveProviderStatus()).provider;
  const fallbackCopy = deterministicFallback();
  let sectionCopy = fallbackCopy;
  let aiUsage: AiUsage = {
    provider: 'mock',
    model: 'signalfolio-mock-v1',
    inputTokens: 0,
    outputTokens: 0,
    costMicros: 0,
  };

  try {
    const promptFacts = [
      `Name: ${profile.basics.name}`,
      profile.basics.headline ? `Headline: ${profile.basics.headline}` : '',
      profile.basics.summary ? `Summary: ${profile.basics.summary}` : '',
      primaryExp ? `Latest role: ${primaryExp.role} at ${primaryExp.company}` : '',
      primaryProj ? `Featured project: ${primaryProj.name} — ${primaryProj.tagline}` : '',
      primarySkillNames ? `Top skills: ${primarySkillNames}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const res = await provider.generateStructured(
      [
        'Write concise 1-sentence portfolio section intros using ONLY facts present in the supplied profile facts.',
        'Return JSON: {"aboutIntro": string, "projectsIntro": string, "experienceIntro": string}.',
        'Do NOT invent companies, metrics, percentages, or titles absent from the profile.',
      ].join(' '),
      promptFacts,
      SectionCopySchema,
      deterministicFallback,
    );
    aiUsage = res.usage;

    sectionCopy = {
      aboutIntro: verifyClaimGrounding(res.data.aboutIntro, corpus).supported
        ? res.data.aboutIntro
        : fallbackCopy.aboutIntro,
      projectsIntro: verifyClaimGrounding(res.data.projectsIntro, corpus).supported
        ? res.data.projectsIntro
        : fallbackCopy.projectsIntro,
      experienceIntro: verifyClaimGrounding(res.data.experienceIntro, corpus).supported
        ? res.data.experienceIntro
        : fallbackCopy.experienceIntro,
    };
  } catch {
    // Clean deterministic fallback if model times out or returns invalid JSON
    sectionCopy = fallbackCopy;
  }

  const baseTitle = profile.basics.name || opts.existingDraft?.title || 'Portfolio';
  const draftDoc = opts.existingDraft
    ? structuredClone(opts.existingDraft)
    : createDefaultPortfolioDoc(baseTitle, templateKey);

  draftDoc.title = baseTitle;
  draftDoc.templateKey = templateKey;
  draftDoc.palette = paletteForRole(detectedRole);
  draftDoc.seo = {
    title: `${baseTitle}${profile.basics.headline ? ` — ${profile.basics.headline}` : ''}`.slice(0, 120),
    description: (profile.basics.summary || profile.basics.headline || `${baseTitle} portfolio`).slice(0, 320),
  };

  // Attach grounded section copy + update visibility cleanly (hide empty sections unless basics present)
  const introByKind: Partial<Record<string, { text: string; span: string }>> = {
    about: {
      text: sectionCopy.aboutIntro,
      span: profile.basics.summary || profile.basics.headline || profile.basics.name,
    },
    projects: {
      text: sectionCopy.projectsIntro,
      span: primaryProj?.provenance[0]?.span || primaryProj?.name || profile.basics.name,
    },
    experience: {
      text: sectionCopy.experienceIntro,
      span: primaryExp?.provenance[0]?.span || primaryExp?.role || profile.basics.name,
    },
  };

  draftDoc.sections = draftDoc.sections.map((sec) => {
    const matchIntro = introByKind[sec.kind];
    return {
      ...sec,
      visible:
        sec.kind === 'projects'
          ? profile.projects.length > 0
          : sec.kind === 'experience'
            ? profile.experience.length > 0
            : sec.kind === 'education'
              ? profile.education.length > 0
              : sec.kind === 'skills'
                ? profile.skills.length > 0
                : sec.kind === 'awards'
                  ? profile.awards.length > 0
                  : true,
      ...(matchIntro ? { customIntro: matchIntro.text } : {}),
    };
  });

  // Grounded Claims Ledger records for auto-generated copy (provenance required by Rule 9)
  const claims: ClaimRecord[] = Object.entries(introByKind).map(([kind, entry], idx) => {
    const check = verifyClaimGrounding(entry!.text, corpus);
    return {
      id: `claim-autobuild-${idx + 1}`,
      section: kind,
      fieldPath: `sections.${kind}.customIntro`,
      text: entry!.text,
      sourceRef: opts.sourceRef,
      sourceSpan: entry!.span,
      status: check.supported ? 'supported' : 'unsupported',
    };
  });

  draftDoc.claims = claims;

  return {
    draftDoc: PortfolioDocSchema.parse(draftDoc),
    detectedRole,
    templateKey,
    reason: roleReasonMap[detectedRole],
    aiUsage,
  };
}
