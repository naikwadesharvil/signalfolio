import type { ActivityType, CareerProfileDoc } from '@signalfolio/schema';

export interface RoleTaxonomyEntry {
  key: string;
  label: string;
  expectedSkills: string[];
  expectedActivityTypes: ActivityType[];
  expectedProjectMin: number;
}

export const DEFAULT_ROLE_TAXONOMY: RoleTaxonomyEntry[] = [
  {
    key: 'full-stack-engineer',
    label: 'Full-Stack Engineer',
    expectedSkills: ['TypeScript', 'React', 'PostgreSQL', 'Node.js', 'REST / GraphQL'],
    expectedActivityTypes: ['hackathon', 'open_source'],
    expectedProjectMin: 2,
  },
  {
    key: 'frontend-engineer',
    label: 'Frontend & UI Engineer',
    expectedSkills: ['TypeScript', 'React', 'CSS / Tailwind', 'Accessibility', 'WebGL / Canvas'],
    expectedActivityTypes: ['open_source', 'workshop'],
    expectedProjectMin: 2,
  },
  {
    key: 'backend-engineer',
    label: 'Backend & Systems Engineer',
    expectedSkills: ['Go / Rust / Node', 'PostgreSQL', 'Distributed Systems', 'Docker', 'Caching'],
    expectedActivityTypes: ['open_source', 'research'],
    expectedProjectMin: 2,
  },
  {
    key: 'mobile-engineer',
    label: 'Mobile Engineer',
    expectedSkills: ['Swift / Kotlin', 'React Native', 'Offline Storage', 'CI/CD'],
    expectedActivityTypes: ['hackathon', 'workshop'],
    expectedProjectMin: 2,
  },
  {
    key: 'devops-platform',
    label: 'DevOps & Platform Engineer',
    expectedSkills: ['Kubernetes', 'Terraform', 'Linux', 'CI/CD', 'Observability'],
    expectedActivityTypes: ['certification', 'open_source'],
    expectedProjectMin: 2,
  },
  {
    key: 'ml-engineer',
    label: 'Machine Learning / AI Engineer',
    expectedSkills: ['Python', 'PyTorch', 'Model Evaluation', 'Data Pipelines', 'APIs'],
    expectedActivityTypes: ['research', 'hackathon'],
    expectedProjectMin: 2,
  },
  {
    key: 'data-scientist',
    label: 'Data Scientist',
    expectedSkills: ['Python', 'SQL', 'Statistics', 'Experiment Design', 'Visualization'],
    expectedActivityTypes: ['research', 'talk_event'],
    expectedProjectMin: 2,
  },
  {
    key: 'product-designer',
    label: 'Product Designer',
    expectedSkills: ['Figma', 'Design Systems', 'User Research', 'Prototyping', 'Accessibility'],
    expectedActivityTypes: ['workshop', 'talk_event'],
    expectedProjectMin: 3,
  },
  {
    key: 'security-engineer',
    label: 'Security Engineer',
    expectedSkills: ['AppSec', 'Threat Modeling', 'Cryptography', 'IAM', 'Auditing'],
    expectedActivityTypes: ['certification', 'open_source', 'hackathon'],
    expectedProjectMin: 2,
  },
  {
    key: 'research-engineer',
    label: 'Research Scientist / Engineer',
    expectedSkills: ['Python', 'C++ / Rust', 'Benchmarking', 'Technical Writing'],
    expectedActivityTypes: ['research', 'talk_event'],
    expectedProjectMin: 2,
  },
  {
    key: 'technical-pm',
    label: 'Technical Product Manager',
    expectedSkills: ['Product Strategy', 'SQL', 'User Discovery', 'Roadmapping', 'Metrics'],
    expectedActivityTypes: ['club_leadership', 'talk_event'],
    expectedProjectMin: 1,
  },
  {
    key: 'engineering-manager',
    label: 'Engineering Manager',
    expectedSkills: ['Architecture', 'Mentoring', 'Delivery Systems', 'Hiring'],
    expectedActivityTypes: ['mentoring', 'talk_event', 'club_leadership'],
    expectedProjectMin: 1,
  },
  {
    key: 'dev-advocate',
    label: 'Developer Advocate',
    expectedSkills: ['Public Speaking', 'Technical Docs', 'Demos', 'Community Building'],
    expectedActivityTypes: ['talk_event', 'workshop', 'open_source'],
    expectedProjectMin: 2,
  },
  {
    key: 'embedded-robotics',
    label: 'Embedded & Robotics Engineer',
    expectedSkills: ['C / C++', 'RTOS / Embedded Linux', 'ROS', 'Hardware Debugging'],
    expectedActivityTypes: ['hackathon', 'research', 'club_leadership'],
    expectedProjectMin: 2,
  },
  {
    key: 'cs-student',
    label: 'CS Student / Early Career',
    expectedSkills: ['Data Structures', 'Git', 'TypeScript / Python', 'SQL'],
    expectedActivityTypes: ['club_leadership', 'hackathon', 'volunteering'],
    expectedProjectMin: 2,
  },
];

export interface IntelligenceAction {
  id: string;
  priority: 'high' | 'medium' | 'low';
  category: string;
  title: string;
  detail: string;
  fixSection: 'basics' | 'projects' | 'skills' | 'activities' | 'evidence';
  quickFix?: {
    kind: 'link-matching-evidence' | 'add-expected-skill';
    label: string;
    targetId: string;
  };
}

export interface CareerIntelligenceReport {
  disclaimer: string;
  targetRole: RoleTaxonomyEntry;
  coveredSkills: string[];
  missingExpectedSkills: string[];
  unsupportedSkills: Array<{ id: string; name: string }>;
  itemsWithoutEvidenceOrOutcome: Array<{ kind: 'project' | 'activity'; id: string; title: string }>;
  emptyCategories: string[];
  staleItems: Array<{ kind: 'experience' | 'activity'; id: string; title: string; date: string }>;
  prioritizedActions: IntelligenceAction[];
}

export interface GrowthPoint {
  revision: number;
  date: string;
  source: string;
  projectsCount: number;
  skillsCount: number;
  activitiesCount: number;
  evidenceCount: number;
  checkedEvidenceCount: number;
}

export function evaluateCareerIntelligence(
  profile: CareerProfileDoc,
  targetRoleKey = 'full-stack-engineer',
  customTaxonomy?: RoleTaxonomyEntry[],
  nowYear = new Date().getUTCFullYear(),
): CareerIntelligenceReport {
  const taxonomy = customTaxonomy?.length ? customTaxonomy : DEFAULT_ROLE_TAXONOMY;
  const targetRole =
    taxonomy.find((r) => r.key === targetRoleKey) ??
    DEFAULT_ROLE_TAXONOMY[0]!;

  const skillsLower = profile.skills.map((s) => s.name.toLowerCase());
  const coveredSkills: string[] = [];
  const missingExpectedSkills: string[] = [];

  for (const expSkill of targetRole.expectedSkills) {
    const tokens = expSkill
      .toLowerCase()
      .split('/')
      .map((t) => t.trim())
      .filter(Boolean);
    const matched = tokens.some((tok) =>
      skillsLower.some((sk) => sk.includes(tok) || tok.includes(sk)),
    );
    if (matched) coveredSkills.push(expSkill);
    else missingExpectedSkills.push(expSkill);
  }

  // Skills without supporting project / role / activity evidence
  const unsupportedSkills: Array<{ id: string; name: string }> = [];
  for (const sk of profile.skills) {
    const skLow = sk.name.toLowerCase();
    const hasLinkedProject = profile.projects.some(
      (p) => sk.evidenceIds.includes(p.id) || p.techStack.some((t) => t.toLowerCase() === skLow),
    );
    const hasLinkedActivity = (profile.activities ?? []).some(
      (a) => sk.evidenceIds.includes(a.id) || a.skills.some((t) => t.toLowerCase() === skLow),
    );
    const hasLinkedExp = profile.experience.some((e) => sk.evidenceIds.includes(e.id));
    if (!hasLinkedProject && !hasLinkedActivity && !hasLinkedExp) {
      unsupportedSkills.push({ id: sk.id, name: sk.name });
    }
  }

  // Projects / activities missing outcome or external evidence
  const itemsWithoutEvidenceOrOutcome: Array<{ kind: 'project' | 'activity'; id: string; title: string }> = [];
  for (const p of profile.projects) {
    if (!(p.outcome ?? '').trim() && !(p.url ?? '').trim() && !(p.repoUrl ?? '').trim()) {
      itemsWithoutEvidenceOrOutcome.push({ kind: 'project', id: p.id, title: p.name });
    }
  }
  for (const a of profile.activities ?? []) {
    if (!(a.impact ?? '').trim() && a.evidenceIds.length === 0) {
      itemsWithoutEvidenceOrOutcome.push({ kind: 'activity', id: a.id, title: a.title });
    }
  }

  // Empty categories expected for role
  const emptyCategories: string[] = [];
  if (profile.projects.length < targetRole.expectedProjectMin) {
    emptyCategories.push(`Projects (has ${profile.projects.length}, role suggests ${targetRole.expectedProjectMin}+)`);
  }
  const presentActTypes = new Set((profile.activities ?? []).map((a) => a.type));
  for (const expectedAct of targetRole.expectedActivityTypes) {
    if (!presentActTypes.has(expectedAct)) {
      emptyCategories.push(`Activity: ${expectedAct.replace(/_/g, ' ')}`);
    }
  }
  if ((profile.evidence ?? []).length === 0) {
    emptyCategories.push('Evidence Vault (0 attached files/links)');
  }

  // Stale items (> 3 years old without updates)
  const staleItems: Array<{ kind: 'experience' | 'activity'; id: string; title: string; date: string }> = [];
  const parseYear = (raw?: string): number | null => {
    const m = (raw ?? '').match(/(?:19|20)\d{2}/);
    return m ? Number.parseInt(m[0]!, 10) : null;
  };
  for (const exp of profile.experience) {
    if (exp.current) continue;
    const yr = parseYear(exp.endDate) ?? parseYear(exp.startDate);
    if (yr !== null && nowYear - yr > 3) {
      staleItems.push({ kind: 'experience', id: exp.id, title: `${exp.role} @ ${exp.company}`, date: String(yr) });
    }
  }

  // Prioritized concrete actions
  const prioritizedActions: IntelligenceAction[] = [];

  if (!profile.basics.email && profile.basics.links.length === 0) {
    prioritizedActions.push({
      id: 'act-contact',
      priority: 'high',
      category: 'Contact',
      title: 'Add a verified contact email or portfolio link',
      detail: 'Recruiters and collaborators currently have no direct way to reach you.',
      fixSection: 'basics',
    });
  }

  if (profile.projects.length < targetRole.expectedProjectMin) {
    prioritizedActions.push({
      id: 'act-projects-count',
      priority: 'high',
      category: 'Projects',
      title: `Add ${targetRole.expectedProjectMin - profile.projects.length} more shipped project(s)`,
      detail: `${targetRole.label} portfolios typically demonstrate ${targetRole.expectedProjectMin}+ public builds.`,
      fixSection: 'projects',
    });
  }

  for (const item of itemsWithoutEvidenceOrOutcome.slice(0, 3)) {
    prioritizedActions.push({
      id: `act-proof-${item.id}`,
      priority: 'high',
      category: 'Evidence',
      title: `Add an outcome or proof link to "${item.title}"`,
      detail: 'Unsubstantiated entries carry less weight in 3D Worlds and Recruiter mode.',
      fixSection: item.kind === 'project' ? 'projects' : 'activities',
    });
  }

  for (const sk of unsupportedSkills.slice(0, 3)) {
    const canMatchProjectOrActivity =
      profile.projects.some((p) =>
        `${p.name} ${p.description} ${p.tagline}`.toLowerCase().includes(sk.name.toLowerCase()),
      ) ||
      (profile.activities ?? []).some((a) =>
        `${a.title} ${a.description}`.toLowerCase().includes(sk.name.toLowerCase()),
      );

    prioritizedActions.push({
      id: `act-skill-${sk.id}`,
      priority: 'medium',
      category: 'Skills Evidence',
      title: `Link "${sk.name}" to a real project, role, or activity`,
      detail: 'Only skills with linked evidence expand cleanly in Skill Galaxy.',
      fixSection: 'skills',
      quickFix: canMatchProjectOrActivity
        ? {
            kind: 'link-matching-evidence',
            label: 'Auto-link matching project',
            targetId: sk.id,
          }
        : undefined,
    });
  }

  if (missingExpectedSkills.length > 0) {
    const firstMissing = missingExpectedSkills[0]!;
    prioritizedActions.push({
      id: 'act-missing-role-skill',
      priority: 'low',
      category: 'Role Alignment',
      title: `Consider documenting ${missingExpectedSkills.slice(0, 3).join(', ')} if you use them`,
      detail: `Common expectations for ${targetRole.label} (only add skills you genuinely practice).`,
      fixSection: 'skills',
      quickFix: {
        kind: 'add-expected-skill',
        label: `Add ${firstMissing.split('/')[0]!.trim()}`,
        targetId: firstMissing.split('/')[0]!.trim(),
      },
    });
  }

  if (emptyCategories.some((c) => c.startsWith('Activity:'))) {
    prioritizedActions.push({
      id: 'act-extras-gap',
      priority: 'medium',
      category: 'Extracurriculars',
      title: `Highlight ${targetRole.expectedActivityTypes.map((t) => t.replace(/_/g, ' ')).join(' / ')} work`,
      detail: 'Adding extracurricular or leadership proof enriches Campus & Achievement Hall.',
      fixSection: 'activities',
    });
  }

  return {
    disclaimer: 'Guidance against role expectations — not a score or candidate ranking.',
    targetRole,
    coveredSkills,
    missingExpectedSkills,
    unsupportedSkills,
    itemsWithoutEvidenceOrOutcome,
    emptyCategories,
    staleItems,
    prioritizedActions,
  };
}

export function buildProfileGrowthTimeline(
  revisions: Array<{
    revision?: number;
    source: string;
    createdAt: Date | string;
    doc: CareerProfileDoc;
  }>,
): GrowthPoint[] {
  const sorted = [...revisions].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  return sorted.map((rev, idx) => {
    const evidence = rev.doc.evidence ?? [];
    return {
      revision: rev.revision ?? idx + 1,
      date: new Date(rev.createdAt).toISOString().slice(0, 10),
      source: rev.source,
      projectsCount: rev.doc.projects.length,
      skillsCount: rev.doc.skills.length,
      activitiesCount: (rev.doc.activities ?? []).length,
      evidenceCount: evidence.length,
      checkedEvidenceCount: evidence.filter((e) => e.trustLevel >= 2).length,
    };
  });
}
