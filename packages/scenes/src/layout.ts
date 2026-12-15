import type { QualityTier, SceneData, SceneDensity } from './types.js';

export interface PositionedSkill {
  id: string;
  name: string;
  evidenceCount: number;
  radius: number;
  position: [number, number, number];
  linkedProjectIds: string[];
}

export interface PositionedProject {
  id: string;
  name: string;
  tagline: string;
  outcome?: string;
  techStack: string[];
  position: [number, number, number];
  scale: number;
  linkedSkillIds: string[];
}

export interface ConstellationEdge {
  from: [number, number, number];
  to: [number, number, number];
  skillId: string;
  projectId: string;
}

export interface ConstellationLayout {
  skills: PositionedSkill[];
  projects: PositionedProject[];
  edges: ConstellationEdge[];
}

const DENSITY_SPREAD: Record<SceneDensity, number> = {
  compact: 0.82,
  balanced: 1.0,
  spacious: 1.24,
};

export function computeConstellationLayout(data: SceneData): ConstellationLayout {
  const spread = DENSITY_SPREAD[data.density] ?? 1.0;

  const projects: PositionedProject[] = data.projects.slice(0, 12).map((proj, idx, arr) => {
    const count = Math.max(1, arr.length);
    const angle = (idx / count) * Math.PI * 2 + 0.4;
    const ringRadius = (2.6 + (idx % 2) * 0.7) * spread;
    const y = Math.sin(idx * 1.7) * 0.85 * spread;
    const linkedSkillIds = data.skills
      .filter(
        (s) =>
          s.evidenceIds.includes(proj.id) ||
          proj.techStack.some((t) => t.toLowerCase() === s.name.toLowerCase()),
      )
      .map((s) => s.id);

    return {
      id: proj.id,
      name: proj.name,
      tagline: proj.tagline ?? '',
      outcome: proj.outcome,
      techStack: proj.techStack,
      position: [Math.cos(angle) * ringRadius, y, Math.sin(angle) * ringRadius],
      scale: proj.outcome ? 0.36 : 0.28,
      linkedSkillIds,
    };
  });

  const skills: PositionedSkill[] = data.skills.slice(0, 16).map((skill, idx, arr) => {
    const count = Math.max(1, arr.length);
    const phi = Math.acos(1 - (2 * (idx + 0.5)) / count);
    const theta = Math.PI * (1 + Math.sqrt(5)) * idx;
    const r = (1.35 + (idx % 3) * 0.28) * spread;
    const evidenceCount = skill.evidenceIds.length;
    const linkedProjectIds = projects
      .filter((p) => p.linkedSkillIds.includes(skill.id))
      .map((p) => p.id);

    return {
      id: skill.id,
      name: skill.name,
      evidenceCount,
      radius: Math.min(0.28, 0.1 + evidenceCount * 0.035),
      position: [
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.75,
        r * Math.sin(phi) * Math.sin(theta),
      ],
      linkedProjectIds,
    };
  });

  const edges: ConstellationEdge[] = [];
  for (const proj of projects) {
    for (const sId of proj.linkedSkillIds) {
      const skill = skills.find((s) => s.id === sId);
      if (skill) {
        edges.push({
          from: skill.position,
          to: proj.position,
          skillId: skill.id,
          projectId: proj.id,
        });
      }
    }
  }

  return { skills, projects, edges };
}

export function getStarfieldCount(tier: QualityTier): number {
  if (tier === 'high') return 1100;
  if (tier === 'medium') return 450;
  return 120;
}

export function estimateConstellationBudgets(
  data: SceneData,
  tier: QualityTier,
): { triangles: number; particles: number } {
  const layout = computeConstellationLayout(data);
  const starInstances = getStarfieldCount(tier);
  // Icosahedron detail=1 has 80 triangles; octahedron detail=0 has 8 triangles; star tetrahedron has 4 triangles
  const skillTriangles = layout.skills.length * 80;
  const projectTriangles = layout.projects.length * 20;
  const starTriangles = starInstances * 4;
  return {
    triangles: skillTriangles + projectTriangles + starTriangles,
    particles: starInstances,
  };
}
