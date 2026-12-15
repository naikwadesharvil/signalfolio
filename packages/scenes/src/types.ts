export type QualityTier = 'high' | 'medium' | 'low';
export type QualitySetting = 'auto' | QualityTier;
export type SceneTemplateKey = 'constellation' | 'path' | 'gallery';
export type ScenePaletteKey = 'signal-lime' | 'electric-cool' | 'amber-forge' | 'crimson-pulse';
export type SceneDensity = 'compact' | 'balanced' | 'spacious';
export type SceneMotionIntensity = 'subtle' | 'standard' | 'cinematic';
export type SceneCameraMode = 'guided' | 'orbit' | 'fixed';

export const SCENE_BUDGETS = {
  maxTriangles: 40_000,
  maxParticles: 5_000,
  mobileDprCap: 1.5,
  desktopDprCap: 2,
  minFpsBeforeDowngrade: 40,
  maxBundleGzipBytes: 500 * 1024,
} as const;

export const PALETTE_COLORS: Record<
  ScenePaletteKey,
  { accent: string; secondary: string; bg: string; obsidian: string }
> = {
  'signal-lime': {
    accent: '#C6F24E',
    secondary: '#7C9CFF',
    bg: '#07080B',
    obsidian: '#121620',
  },
  'electric-cool': {
    accent: '#7C9CFF',
    secondary: '#4FE3A1',
    bg: '#07080B',
    obsidian: '#121620',
  },
  'amber-forge': {
    accent: '#FFB454',
    secondary: '#C6F24E',
    bg: '#07080B',
    obsidian: '#171412',
  },
  'crimson-pulse': {
    accent: '#FF6B6B',
    secondary: '#7C9CFF',
    bg: '#07080B',
    obsidian: '#181115',
  },
};

export interface SceneProjectNode {
  id: string;
  name: string;
  tagline?: string;
  outcome?: string;
  techStack: string[];
}

export interface SceneExperienceNode {
  id: string;
  role: string;
  company: string;
  startDate: string;
}

export interface SceneSkillNode {
  id: string;
  name: string;
  level?: string;
  evidenceIds: string[];
}

export interface SceneData {
  templateKey: SceneTemplateKey;
  palette: ScenePaletteKey;
  density: SceneDensity;
  motionIntensity: SceneMotionIntensity;
  cameraMode: SceneCameraMode;
  name: string;
  headline?: string;
  projects: SceneProjectNode[];
  experience: SceneExperienceNode[];
  skills: SceneSkillNode[];
}
