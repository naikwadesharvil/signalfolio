import type { CareerProfileDoc, ClaimRecord } from '@signalfolio/schema';
import { verifyClaimGrounding } from './assist.js';

export function extractClaimsFromProfile(
  profile: CareerProfileDoc,
  existingClaims: ClaimRecord[] = [],
): ClaimRecord[] {
  const existingById = new Map(existingClaims.map((c) => [c.id, c]));
  const derived: ClaimRecord[] = [];

  const pushIfAi = (
    id: string,
    section: string,
    fieldPath: string,
    text: string,
    provList: CareerProfileDoc['basics']['provenance'],
  ) => {
    const first = provList[0];
    if (!first || (first.source !== 'ai-accepted' && first.source !== 'ai-suggested')) return;
    const prev = existingById.get(id);
    if (prev?.status === 'confirmed') {
      derived.push(prev);
      return;
    }
    const spanText = first.span ?? '';
    const grounding = spanText
      ? verifyClaimGrounding(text, spanText)
      : { supported: false, ungroundedNumbers: [] };
    const status =
      first.source === 'ai-suggested' || !spanText || !grounding.supported
        ? 'unsupported'
        : 'supported';
    derived.push({
      id,
      section,
      fieldPath,
      text,
      sourceRef: first.ref,
      sourceSpan: first.span,
      status,
    });
  };

  if (profile.basics.summary) {
    pushIfAi(
      'claim-basics-summary',
      'about',
      'basics.summary',
      profile.basics.summary,
      profile.basics.provenance,
    );
  }

  profile.experience.forEach((exp, eIdx) => {
    exp.highlights.forEach((h, hIdx) => {
      pushIfAi(
        `claim-exp-${exp.id}-${h.id}`,
        'experience',
        `experience[${eIdx}].highlights[${hIdx}]`,
        h.text,
        h.provenance,
      );
    });
  });

  profile.projects.forEach((proj, pIdx) => {
    if (proj.outcome) {
      pushIfAi(
        `claim-proj-${proj.id}-outcome`,
        'projects',
        `projects[${pIdx}].outcome`,
        proj.outcome,
        proj.provenance,
      );
    }
    proj.highlights.forEach((h, hIdx) => {
      pushIfAi(
        `claim-proj-${proj.id}-${h.id}`,
        'projects',
        `projects[${pIdx}].highlights[${hIdx}]`,
        h.text,
        h.provenance,
      );
    });
  });

  profile.activities.forEach((act, aIdx) => {
    if (act.impact) {
      pushIfAi(
        `claim-act-${act.id}-impact`,
        'activities',
        `activities[${aIdx}].impact`,
        act.impact,
        act.provenance,
      );
    }
    if (act.description) {
      pushIfAi(
        `claim-act-${act.id}-description`,
        'activities',
        `activities[${aIdx}].description`,
        act.description,
        act.provenance,
      );
    }
  });

  // Preserve manual/flagged claims not derived from profile IDs
  for (const prev of existingClaims) {
    if (!derived.some((d) => d.id === prev.id)) {
      derived.push(prev);
    }
  }

  return derived;
}
