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

export interface PathLandmark {
  id: string;
  kind: 'role' | 'project';
  title: string;
  subtitle: string;
  dateLabel: string;
  position: [number, number, number];
  height: number;
}

export interface PathLayout {
  waypoints: Array<[number, number, number]>;
  landmarks: PathLandmark[];
}

export interface GalleryFrame {
  id: string;
  title: string;
  subtitle: string;
  outcome?: string;
  position: [number, number, number];
  rotationY: number;
  width: number;
  height: number;
}

export interface GalleryLayout {
  frames: GalleryFrame[];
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

export function computePathLayout(data: SceneData): PathLayout {
  const spread = DENSITY_SPREAD[data.density] ?? 1.0;
  const combined: Array<{
    id: string;
    kind: 'role' | 'project';
    title: string;
    subtitle: string;
    dateLabel: string;
    weight: number;
  }> = [
    ...data.experience.map((e) => ({
      id: e.id,
      kind: 'role' as const,
      title: e.role,
      subtitle: e.company,
      dateLabel: e.startDate,
      weight: 1.2,
    })),
    ...data.projects.slice(0, 6).map((p) => ({
      id: p.id,
      kind: 'project' as const,
      title: p.name,
      subtitle: p.outcome || p.tagline || p.techStack.join(', '),
      dateLabel: 'Project',
      weight: p.outcome ? 1.0 : 0.75,
    })),
  ];

  const items = combined.slice(0, 10);
  const total = Math.max(1, items.length);
  const waypoints: Array<[number, number, number]> = [];
  const landmarks: PathLandmark[] = [];

  items.forEach((item, idx) => {
    const t = total === 1 ? 0 : idx / (total - 1) - 0.5;
    const x = t * 6.4 * spread;
    const y = Math.sin(idx * 0.85) * 0.45 * spread;
    const z = Math.cos(idx * 1.1) * 1.15 * spread;
    waypoints.push([x, y, z]);
    landmarks.push({
      id: item.id,
      kind: item.kind,
      title: item.title,
      subtitle: item.subtitle,
      dateLabel: item.dateLabel,
      position: [x, y, z],
      height: 0.6 + item.weight * 0.45,
    });
  });

  if (waypoints.length < 2) {
    waypoints.unshift([-2.2, 0, 0]);
    waypoints.push([2.2, 0, 0]);
  }

  return { waypoints, landmarks };
}

export function computeGalleryLayout(data: SceneData): GalleryLayout {
  const spread = DENSITY_SPREAD[data.density] ?? 1.0;
  const items = data.projects.slice(0, 8);
  const frames: GalleryFrame[] = items.map((proj, idx) => {
    const side = idx % 2 === 0 ? -1 : 1;
    const row = Math.floor(idx / 2);
    const z = (1.6 - row * 2.1) * spread;
    const x = side * 1.85 * spread;
    const importance = proj.outcome ? 1.25 : 0.95;

    return {
      id: proj.id,
      title: proj.name,
      subtitle: proj.tagline || proj.techStack.join(', '),
      outcome: proj.outcome,
      position: [x, 0.2, z],
      rotationY: side * -0.45,
      width: 1.35 * importance,
      height: 1.65 * importance,
    };
  });

  return { frames };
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
  const starInstances = getStarfieldCount(tier);
  if (data.templateKey === 'path') {
    const path = computePathLayout(data);
    return {
      triangles: path.landmarks.length * 48 + 384 + starInstances * 4,
      particles: starInstances,
    };
  }
  if (data.templateKey === 'gallery') {
    const gallery = computeGalleryLayout(data);
    return {
      triangles: gallery.frames.length * 36 + 64 + starInstances * 4,
      particles: starInstances,
    };
  }
  const layout = computeConstellationLayout(data);
  const skillTriangles = layout.skills.length * 80;
  const projectTriangles = layout.projects.length * 20;
  const starTriangles = starInstances * 4;
  return {
    triangles: skillTriangles + projectTriangles + starTriangles,
    particles: starInstances,
  };
}
