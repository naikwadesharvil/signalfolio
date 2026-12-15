import { z } from 'zod';
import { SCHEMA_VERSION } from './career-profile.js';

export const TemplateKeySchema = z.enum(['constellation', 'path', 'gallery']);
export type TemplateKey = z.infer<typeof TemplateKeySchema>;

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
  schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  title: z.string().min(1).max(120),
  templateKey: TemplateKeySchema.default('constellation'),
  palette: PalettePresetSchema.default('signal-lime'),
  density: DensitySettingSchema.default('balanced'),
  motionIntensity: MotionIntensitySchema.default('standard'),
  cameraMode: CameraModeSchema.default('guided'),
  defaultMode: DeliveryModeSchema.default('recruiter'),
  showMadeWithBadge: z.boolean().default(true),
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
    { id: 'sec-education', kind: 'education', title: 'Education', visible: true, order: 5 },
    { id: 'sec-contact', kind: 'contact', title: 'Contact', visible: true, order: 6 },
  ];
}

export function createDefaultPortfolioDoc(title: string, templateKey: TemplateKey = 'constellation'): PortfolioDoc {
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
    sections: createDefaultSections(),
    seo: {
      title,
      description: `${title} — interactive 3D portfolio and recruiter document.`,
    },
    claims: [],
  });
}
