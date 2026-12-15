export type QualityTier = 'high' | 'medium' | 'low';

export const SCENE_BUDGETS = {
  maxTriangles: 40_000,
  maxParticles: 5_000,
  mobileDprCap: 1.5,
  desktopDprCap: 2,
  minFpsBeforeDowngrade: 40,
} as const;
