import type {
  WorldActivityType,
  WorldDistrict,
  WorldEdge,
  WorldEvidenceInput,
  WorldKey,
  WorldNodeItem,
  WorldProfileInput,
} from './world-types.js';

export function parseYearMonthScore(raw?: string): number {
  if (!raw) return 2024.0;
  const ym = raw.match(/((?:19|20)\d{2})(?:[-/](\d{1,2}))?/);
  if (ym) {
    const y = Number.parseInt(ym[1]!, 10);
    const m = ym[2] ? Number.parseInt(ym[2], 10) : 6;
    return y + (Math.min(12, Math.max(1, m)) - 1) / 12;
  }
  return 2024.0;
}

export function activityDistrict(type: WorldActivityType): WorldDistrict {
  switch (type) {
    case 'research':
    case 'scholarship_award':
      return 'academics';
    case 'hackathon':
    case 'open_source':
      return 'competitions';
    case 'certification':
    case 'workshop':
      return 'certifications';
    case 'club_leadership':
    case 'volunteering':
    case 'mentoring':
    case 'talk_event':
    case 'sports_arts':
      return 'leadership';
  }
}

export function buildWorldGraph(
  profile: WorldProfileInput,
  primaryColor: string,
  secondaryColor: string,
  mode: 'public' | 'recruiter' = 'public',
  worldKey: Exclude<WorldKey, 'none'> = 'galaxy',
): { items: WorldNodeItem[]; edges: WorldEdge[]; minYear: number; maxYear: number } {
  const evMap = new Map<string, WorldEvidenceInput>((profile.evidence ?? []).map((e) => [e.id, e]));
  const items: WorldNodeItem[] = [];
  const edges: WorldEdge[] = [];

  const getTrustAndWeight = (evIds: string[]) => {
    const resolved = evIds.map((id) => evMap.get(id)).filter((e): e is WorldEvidenceInput => Boolean(e));
    const maxTrust = (resolved.map((e) => e.trustLevel).sort((a, b) => b - a)[0] ?? 0) as
      | 0
      | 1
      | 2
      | 3
      | 4;
    return { resolved, maxTrust, weight: 1 + resolved.length + maxTrust * 0.35 };
  };

  // Projects
  profile.projects.forEach((p, idx) => {
    const relatedIds = profile.skills
      .filter((sk) => sk.evidenceIds.includes(p.id) || p.techStack.includes(sk.name))
      .map((sk) => sk.id);
    items.push({
      id: p.id,
      kind: 'project',
      district: 'projects',
      title: p.name,
      subtitle: p.role || 'Selected Project',
      organization: p.techStack.slice(0, 3).join(' · '),
      dateLabel: p.outcome || p.tagline || 'Featured Project',
      sortDateNum: 2024.5 + idx * 0.25,
      description: p.description || p.tagline || p.name,
      impact: p.outcome,
      skills: p.techStack,
      relatedIds,
      evidence: [],
      evidenceWeight: 1.4 + p.techStack.length * 0.15 + (p.outcome ? 0.5 : 0),
      trustLevel: p.repoUrl ? 2 : 0,
      url: p.url || undefined,
      repoUrl: p.repoUrl || undefined,
      position: [0, 0, 0],
      scale: 1,
      color: primaryColor,
    });
  });

  // Experience
  profile.experience.forEach((exp) => {
    const dateSpan = [exp.startDate, exp.current ? 'Present' : exp.endDate]
      .filter(Boolean)
      .join(' – ');
    const relatedIds = profile.skills
      .filter((sk) => sk.evidenceIds.includes(exp.id))
      .map((sk) => sk.id);
    items.push({
      id: exp.id,
      kind: 'experience',
      district: 'projects',
      title: exp.role,
      subtitle: exp.company,
      organization: exp.location || exp.company,
      dateLabel: dateSpan || 'Experience',
      sortDateNum: parseYearMonthScore(exp.startDate),
      description: exp.summary || exp.highlights.map((h) => h.text).join(' '),
      impact: exp.highlights[0]?.text,
      skills: [],
      relatedIds,
      evidence: [],
      evidenceWeight: 1.6 + exp.highlights.length * 0.2,
      trustLevel: 0,
      position: [0, 0, 0],
      scale: 1,
      color: secondaryColor,
    });
  });

  // Education
  profile.education.forEach((edu) => {
    const dates = [edu.startDate, edu.endDate].filter(Boolean).join(' – ');
    items.push({
      id: edu.id,
      kind: 'education',
      district: 'academics',
      title: `${edu.degree}${edu.field ? ` · ${edu.field}` : ''}`,
      subtitle: edu.institution,
      organization: edu.institution,
      dateLabel: dates || 'Education',
      sortDateNum: parseYearMonthScore(edu.startDate || edu.endDate),
      description: `${edu.degree}${edu.field ? ` in ${edu.field}` : ''} at ${edu.institution}${edu.gpa ? ` (GPA ${edu.gpa})` : ''}.`,
      skills: [],
      relatedIds: [],
      evidence: [],
      evidenceWeight: 1.5,
      trustLevel: 0,
      position: [0, 0, 0],
      scale: 1,
      color: secondaryColor,
    });
  });

  // Activities (respecting visibility!)
  (profile.activities ?? [])
    .filter((act) => (mode === 'recruiter' ? act.visibility !== 'hidden' : act.visibility === 'public'))
    .sort((a, b) => a.order - b.order)
    .forEach((act) => {
      const { resolved, maxTrust, weight } = getTrustAndWeight(act.evidenceIds);
      const dates = [act.startDate, act.endDate].filter(Boolean).join(' – ');
      items.push({
        id: act.id,
        kind: 'activity',
        activityType: act.type,
        district: activityDistrict(act.type),
        title: act.title,
        subtitle: act.role || act.organization || act.type.replace('_', ' '),
        organization: act.organization,
        dateLabel: dates || 'Activity',
        sortDateNum: parseYearMonthScore(act.startDate || act.endDate),
        description: act.description || `${act.title}${act.organization ? ` at ${act.organization}` : ''}`,
        impact: act.impact,
        skills: act.skills,
        relatedIds: [...act.relatedProjectIds],
        evidence: resolved,
        evidenceWeight: weight,
        trustLevel: maxTrust,
        position:
          act.worldSlot &&
          act.worldSlot.x !== undefined &&
          act.worldSlot.y !== undefined &&
          act.worldSlot.z !== undefined
            ? [act.worldSlot.x, act.worldSlot.y, act.worldSlot.z]
            : [0, 0, 0],
        scale: 1,
        color:
          act.type === 'hackathon' || act.type === 'open_source' ? primaryColor : secondaryColor,
      });
    });

  // Awards
  profile.awards.forEach((aw) => {
    items.push({
      id: aw.id,
      kind: 'award',
      district: 'academics',
      title: aw.title,
      subtitle: aw.issuer || 'Recognition',
      organization: aw.issuer,
      dateLabel: aw.date || 'Award',
      sortDateNum: parseYearMonthScore(aw.date),
      description: aw.summary || `${aw.title}${aw.issuer ? ` — ${aw.issuer}` : ''}`,
      skills: [],
      relatedIds: [],
      evidence: [],
      evidenceWeight: 1.4,
      trustLevel: 0,
      position: [0, 0, 0],
      scale: 1,
      color: primaryColor,
    });
  });

  // Skills (node size STRICTLY reflects linked supporting items count, NOT claimed proficiency!)
  profile.skills.forEach((sk) => {
    const linkedActs = (profile.activities ?? []).filter((a) =>
      a.skills.some((s) => s.toLowerCase() === sk.name.toLowerCase()),
    );
    const linkedCount = sk.evidenceIds.length + linkedActs.length;
    items.push({
      id: sk.id,
      kind: 'skill',
      district: 'projects',
      title: sk.name,
      subtitle: sk.category || 'Skill Node',
      organization: `${linkedCount} supporting artifact${linkedCount === 1 ? '' : 's'}`,
      dateLabel: `${linkedCount} linked evidence`,
      sortDateNum: 2025.0,
      description: `${sk.name} — backed by ${linkedCount} linked project, experience, and activity records.`,
      skills: [sk.name],
      relatedIds: [...sk.evidenceIds, ...linkedActs.map((a) => a.id)],
      evidence: [],
      evidenceWeight: Math.max(0.7, Math.min(2.4, 0.7 + linkedCount * 0.42)),
      trustLevel: linkedCount >= 2 ? 2 : 0,
      position: [0, 0, 0],
      scale: Math.max(0.75, Math.min(2.1, 0.75 + linkedCount * 0.32)),
      color: primaryColor,
    });

    for (const targetId of [...sk.evidenceIds, ...linkedActs.map((a) => a.id)]) {
      edges.push({ fromId: sk.id, toId: targetId, strength: 1 });
    }
  });

  // Connect activities to projects by shared skills or relatedProjectIds
  items
    .filter((i) => i.kind === 'activity')
    .forEach((act) => {
      act.relatedIds.forEach((pid) => edges.push({ fromId: act.id, toId: pid, strength: 0.9 }));
      act.skills.forEach((skName) => {
        const sk = items.find((x) => x.kind === 'skill' && x.title.toLowerCase() === skName.toLowerCase());
        if (sk) edges.push({ fromId: sk.id, toId: act.id, strength: 0.8 });
      });
    });

  // Compute deterministic world positions if not user-slotted
  const n = Math.max(1, items.length);
  items.forEach((item, idx) => {
    const hasCustomPos =
      item.position[0] !== 0 || item.position[1] !== 0 || item.position[2] !== 0;
    if (hasCustomPos) return;

    if (worldKey === 'galaxy') {
      if (item.kind === 'skill') {
        const ringR = 2.6 + (idx % 3) * 1.1;
        const angle = (idx / Math.max(1, profile.skills.length)) * Math.PI * 2;
        item.position = [Math.cos(angle) * ringR, Math.sin(idx * 1.7) * 0.9, Math.sin(angle) * ringR];
      } else {
        const ringR = 5.4 + (idx % 4) * 1.35;
        const angle = (idx / n) * Math.PI * 2 + 0.4;
        item.position = [
          Math.cos(angle) * ringR,
          ((idx % 5) - 2) * 0.75,
          Math.sin(angle) * ringR,
        ];
      }
    } else if (worldKey === 'journey') {
      const sorted = [...items]
        .filter((x) => x.kind !== 'skill')
        .sort((a, b) => a.sortDateNum - b.sortDateNum);
      const jIdx = sorted.findIndex((s) => s.id === item.id);
      if (jIdx >= 0) {
        const t = sorted.length > 1 ? jIdx / (sorted.length - 1) : 0.5;
        const z = -14 + t * 28;
        const x = Math.sin(t * Math.PI * 2.5) * 4.2;
        const y = t * 1.8 + 0.6;
        item.position = [x, y, z];
      } else {
        item.position = [((idx % 2 === 0 ? -1 : 1) * (5 + (idx % 3))), 0.6, -8 + idx * 1.8];
      }
    } else if (worldKey === 'hall') {
      const side = idx % 2 === 0 ? -1 : 1;
      const row = Math.floor(idx / 2);
      item.position = [side * 4.8, 1.3, 10 - row * 4.2];
    } else if (worldKey === 'campus') {
      const districtCenters: Record<WorldDistrict, [number, number]> = {
        academics: [-7.6, -5.2],
        projects: [0, -8.2],
        leadership: [7.6, -5.2],
        competitions: [6.4, 4.4],
        certifications: [-6.4, 4.4],
      };
      const [cx, cz] = districtCenters[item.district];
      const sibIdx = items.filter((x, j) => j < idx && x.district === item.district).length;
      const a = (sibIdx * 2.1) % (Math.PI * 2);
      const r = 1.6 + Math.floor(sibIdx / 3) * 1.6;
      item.position = [cx + Math.cos(a) * r, 0.9 + item.evidenceWeight * 0.4, cz + Math.sin(a) * r];
    } else {
      // Hub orbital positions
      const a = (idx / n) * Math.PI * 2;
      item.position = [Math.cos(a) * 6.5, 1.2 + (idx % 3) * 0.4, Math.sin(a) * 6.5];
    }
  });

  const years = items.map((i) => i.sortDateNum);
  const minYear = Math.floor(Math.min(...(years.length ? years : [2022])));
  const maxYear = Math.ceil(Math.max(...(years.length ? years : [2026])));

  return { items, edges, minYear, maxYear };
}
