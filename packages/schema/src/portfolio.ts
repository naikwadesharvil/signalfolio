import { z } from 'zod';
import { COMPATIBLE_SCHEMA_VERSIONS, SCHEMA_VERSION } from './career-profile.js';

export const TemplateKeySchema = z.enum(['cinematic', 'constellation', 'path', 'gallery']);
export type TemplateKey = z.infer<typeof TemplateKeySchema>;

export const WorldKeySchema = z.enum(['none', 'galaxy', 'journey', 'hall', 'campus', 'hub']);
export type WorldKey = z.infer<typeof WorldKeySchema>;

export const CinematicAccentPairSchema = z.enum([
  'red-orange',
  'crimson-amber',
  'ruby-cyan',
  'indigo-lime',
]);
export type CinematicAccentPair = z.infer<typeof CinematicAccentPairSchema>;

export const CinematicFontPairSchema = z.enum([
  'syne-jakarta',
  'bricolage-jakarta',
  'space-inter',
]);
export type CinematicFontPair = z.infer<typeof CinematicFontPairSchema>;

export const CinematicHeroTreatmentSchema = z.enum(['photo-particles', 'name-particles']);
export type CinematicHeroTreatment = z.infer<typeof CinematicHeroTreatmentSchema>;

export const CinematicConfigSchema = z.object({
  accentPair: CinematicAccentPairSchema.default('red-orange'),
  fontPair: CinematicFontPairSchema.default('syne-jakarta'),
  heroTreatment: CinematicHeroTreatmentSchema.default('photo-particles'),
  enableLoader: z.boolean().default(true),
  enableMarquee: z.boolean().default(true),
  enableGame: z.boolean().default(true),
  gamePhrase: z.string().max(24).default(''),
  contactLine1: z.string().max(60).default("Let's build"),
  contactAccentWord: z.string().max(40).default('something'),
  contactLine2: z.string().max(60).default('worth remembering.'),
});
export type CinematicConfig = z.infer<typeof CinematicConfigSchema>;

export const PalettePresetSchema = z.enum([
  'signal-lime',
  'electric-cool',
  'amber-forge',
  'crimson-pulse',
]);
export type PalettePreset = z.infer<typeof PalettePresetSchema>;

export const DensitySettingSchema = z.enum(['compact', 'balanced', 'spacious']);
export type DensitySetting = z.infer<typeof DensitySettingSchema>;

export const MotionIntensitySchema = z.enum(['subtle', 'standard', 'cinematic']);
export type MotionIntensity = z.infer<typeof MotionIntensitySchema>;

export const CameraModeSchema = z.enum(['guided', 'orbit', 'fixed']);
export type CameraMode = z.infer<typeof CameraModeSchema>;

export const DeliveryModeSchema = z.enum(['recruiter', 'immersive']);
export type DeliveryMode = z.infer<typeof DeliveryModeSchema>;

export const SectionKindSchema = z.enum([
  'hero',
  'about',
  'projects',
  'experience',
  'skills',
  'education',
  'awards',
  'activities',
  'contact',
]);
export type SectionKind = z.infer<typeof SectionKindSchema>;

export const PortfolioSectionSchema = z.object({
  id: z.string().min(1),
  kind: SectionKindSchema,
  title: z.string().min(1).max(80),
  visible: z.boolean().default(true),
  order: z.number().int().min(0),
  customIntro: z.string().max(400).optional(),
});

export type PortfolioSection = z.infer<typeof PortfolioSectionSchema>;

export const ClaimRecordSchema = z.object({
  id: z.string().min(1),
  section: z.string().min(1),
  fieldPath: z.string().min(1),
  text: z.string().min(1),
  sourceRef: z.string().optional(),
  sourceSpan: z.string().optional(),
  status: z.enum(['supported', 'unsupported', 'confirmed']).default('supported'),
});

export type ClaimRecord = z.infer<typeof ClaimRecordSchema>;

export const PortfolioSeoSchema = z.object({
  title: z.string().max(120).default(''),
  description: z.string().max(320).default(''),
  ogImageUrl: z.string().optional(),
});

export const PortfolioDocSchema = z.object({
  schemaVersion: z
    .enum(COMPATIBLE_SCHEMA_VERSIONS)
    .default(SCHEMA_VERSION)
    .transform(() => SCHEMA_VERSION),
  title: z.string().min(1).max(120),
  templateKey: TemplateKeySchema.default('cinematic'),
  worldKey: WorldKeySchema.default('galaxy'),
  palette: PalettePresetSchema.default('signal-lime'),
  density: DensitySettingSchema.default('balanced'),
  motionIntensity: MotionIntensitySchema.default('standard'),
  cameraMode: CameraModeSchema.default('guided'),
  defaultMode: DeliveryModeSchema.default('recruiter'),
  showMadeWithBadge: z.boolean().default(true),
  showLiveViewersBadge: z.boolean().default(false),
  cinematic: CinematicConfigSchema.default({}),
  sections: z.array(PortfolioSectionSchema).default([]),
  seo: PortfolioSeoSchema.default({ title: '', description: '' }),
  claims: z.array(ClaimRecordSchema).default([]),
});

export type PortfolioDoc = z.infer<typeof PortfolioDocSchema>;

export const PortfolioSettingsSchema = z.object({
  qualityOverride: z.enum(['auto', 'high', 'medium', 'low']).default('auto'),
  enable3D: z.boolean().default(true),
});

export type PortfolioSettings = z.infer<typeof PortfolioSettingsSchema>;

export function createDefaultSections(): PortfolioSection[] {
  return [
    { id: 'sec-hero', kind: 'hero', title: 'Overview', visible: true, order: 0 },
    { id: 'sec-about', kind: 'about', title: 'About', visible: true, order: 1 },
    { id: 'sec-projects', kind: 'projects', title: 'Selected Projects', visible: true, order: 2 },
    { id: 'sec-experience', kind: 'experience', title: 'Experience', visible: true, order: 3 },
    { id: 'sec-skills', kind: 'skills', title: 'Skills & Evidence', visible: true, order: 4 },
    { id: 'sec-activities', kind: 'activities', title: 'Activities & Achievements', visible: true, order: 5 },
    { id: 'sec-education', kind: 'education', title: 'Education', visible: true, order: 6 },
    { id: 'sec-awards', kind: 'awards', title: 'Research & Recognition', visible: true, order: 7 },
    { id: 'sec-contact', kind: 'contact', title: 'Contact', visible: true, order: 8 },
  ];
}

export function createDefaultPortfolioDoc(
  title: string,
  templateKey: TemplateKey = 'cinematic',
): PortfolioDoc {
  return PortfolioDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    title,
    templateKey,
    palette: 'signal-lime',
    density: 'balanced',
    motionIntensity: 'standard',
    cameraMode: 'guided',
    defaultMode: 'recruiter',
    showMadeWithBadge: true,
    cinematic: {},
    sections: createDefaultSections(),
    seo: {
      title,
      description: `${title} — interactive 3D portfolio and recruiter document.`,
    },
    claims: [],
  });
}
