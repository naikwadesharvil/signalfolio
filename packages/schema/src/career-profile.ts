import { z } from 'zod';
import { ProvenanceEntrySchema } from './provenance.js';

export const SCHEMA_VERSION = '1.1.0' as const;
export const COMPATIBLE_SCHEMA_VERSIONS = ['1.0.0', '1.1.0'] as const;

export const SocialLinkSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(60),
  url: z.string().url(),
  kind: z.enum(['github', 'linkedin', 'website', 'x', 'dribbble', 'other']).default('other'),
  provenance: z.array(ProvenanceEntrySchema).default([]),
});

export type SocialLink = z.infer<typeof SocialLinkSchema>;

export const HighlightItemSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1).max(500),
  provenance: z.array(ProvenanceEntrySchema).default([]),
});

export type HighlightItem = z.infer<typeof HighlightItemSchema>;

export const ExperienceItemSchema = z.object({
  id: z.string().min(1),
  company: z.string().min(1).max(120),
  role: z.string().min(1).max(120),
  location: z.string().max(120).optional(),
  startDate: z.string().max(40).default(''),
  endDate: z.string().max(40).optional(),
  current: z.boolean().default(false),
  summary: z.string().max(800).optional(),
  highlights: z.array(HighlightItemSchema).default([]),
  provenance: z.array(ProvenanceEntrySchema).default([]),
});

export type ExperienceItem = z.infer<typeof ExperienceItemSchema>;

export const EducationItemSchema = z.object({
  id: z.string().min(1),
  institution: z.string().min(1).max(140),
  degree: z.string().min(1).max(120),
  field: z.string().max(120).optional(),
  startDate: z.string().max(40).optional(),
  endDate: z.string().max(40).optional(),
  gpa: z.string().max(20).optional(),
  highlights: z.array(HighlightItemSchema).default([]),
  provenance: z.array(ProvenanceEntrySchema).default([]),
});

export type EducationItem = z.infer<typeof EducationItemSchema>;

export const ProjectMediaSchema = z.object({
  id: z.string().min(1),
  url: z.string().min(1),
  alt: z.string().max(300),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

export type ProjectMedia = z.infer<typeof ProjectMediaSchema>;

export const ProjectItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  tagline: z.string().max(200).default(''),
  description: z.string().max(1500).default(''),
  role: z.string().max(120).optional(),
  outcome: z.string().max(400).optional(),
  url: z.string().url().optional().or(z.literal('')),
  repoUrl: z.string().url().optional().or(z.literal('')),
  techStack: z.array(z.string().min(1).max(50)).default([]),
  highlights: z.array(HighlightItemSchema).default([]),
  media: z.array(ProjectMediaSchema).default([]),
  featured: z.boolean().default(false),
  provenance: z.array(ProvenanceEntrySchema).default([]),
});

export type ProjectItem = z.infer<typeof ProjectItemSchema>;

export const SkillItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  category: z.string().max(60).optional(),
  level: z.enum(['core', 'proficient', 'familiar']).default('proficient'),
  evidenceIds: z.array(z.string()).default([]),
  provenance: z.array(ProvenanceEntrySchema).default([]),
});

export type SkillItem = z.infer<typeof SkillItemSchema>;

export const AwardItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(140),
  issuer: z.string().max(120).default(''),
  date: z.string().max(40).optional(),
  summary: z.string().max(500).optional(),
  provenance: z.array(ProvenanceEntrySchema).default([]),
});

export type AwardItem = z.infer<typeof AwardItemSchema>;

export const JournalEntrySchema = z.object({
  id: z.string().min(1),
  date: z.string().min(1),
  prompt: z.string().min(1),
  entry: z.string().min(1).max(2000),
  promotedToProfile: z.boolean().default(false),
});

export type JournalEntry = z.infer<typeof JournalEntrySchema>;

export const PortraitDataSchema = z.object({
  pointsB64: z.string().max(120000),
  pointCount: z.number().int().min(0).max(16000),
  width: z.number().int().positive().max(1024),
  height: z.number().int().positive().max(1024),
  focusX: z.number().min(0).max(1).default(0.5),
  focusY: z.number().min(0).max(1).default(0.35),
  halftoneWebp: z.string().max(180000).optional(),
  alt: z.string().max(240).default(''),
  updatedAt: z.string().optional(),
});

export type PortraitData = z.infer<typeof PortraitDataSchema>;

export const ActivityTypeSchema = z.enum([
  'club_leadership',
  'hackathon',
  'volunteering',
  'certification',
  'open_source',
  'research',
  'workshop',
  'talk_event',
  'mentoring',
  'scholarship_award',
  'sports_arts',
]);
export type ActivityType = z.infer<typeof ActivityTypeSchema>;

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  club_leadership: 'Club & Leadership',
  hackathon: 'Hackathon & Competition',
  volunteering: 'Volunteering & Community',
  certification: 'Certification & Course',
  open_source: 'Open Source',
  research: 'Research & Publication',
  workshop: 'Workshop',
  talk_event: 'Talk & Event',
  mentoring: 'Mentoring',
  scholarship_award: 'Scholarship & Award',
  sports_arts: 'Sports & Arts',
};

export const ActivityVisibilitySchema = z.enum(['public', 'recruiter-only', 'hidden']);
export type ActivityVisibility = z.infer<typeof ActivityVisibilitySchema>;

export const EvidenceTrustLevelSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type EvidenceTrustLevel = z.infer<typeof EvidenceTrustLevelSchema>;

export const EVIDENCE_TRUST_LABELS: Record<EvidenceTrustLevel, string> = {
  0: 'Self-reported',
  1: 'Evidence attached',
  2: 'Link checked',
  3: 'Source-confirmed',
  4: 'Endorsed',
};

export const EvidenceEndorsementSchema = z.object({
  endorserName: z.string().min(1).max(80),
  relation: z.string().max(80).default(''),
  note: z.string().max(400).default(''),
  endorsedAt: z.string().min(1),
});
export type EvidenceEndorsement = z.infer<typeof EvidenceEndorsementSchema>;

export const EvidenceItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['link', 'image', 'pdf']),
  title: z.string().min(1).max(160),
  url: z.string().max(1000).optional(),
  assetId: z.string().max(120).optional(),
  thumbnailDataUrl: z.string().max(80000).optional(),
  mime: z.string().max(100).optional(),
  bytes: z.number().int().nonnegative().optional(),
  trustLevel: EvidenceTrustLevelSchema.default(0),
  lastCheckedAt: z.string().optional(),
  checkStatus: z.enum(['unchecked', 'ok', 'broken']).default('unchecked'),
  checkedTitle: z.string().max(240).optional(),
  sourceMeta: z.string().max(300).optional(),
  endorsement: EvidenceEndorsementSchema.optional(),
  createdAt: z.string().optional(),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export const ActivityWorldSlotSchema = z.object({
  worldKey: z.enum(['galaxy', 'journey', 'hall', 'campus', 'hub']).optional(),
  district: z.string().max(40).optional(),
  x: z.number().min(-60).max(60).optional(),
  y: z.number().min(-30).max(40).optional(),
  z: z.number().min(-60).max(60).optional(),
});
export type ActivityWorldSlot = z.infer<typeof ActivityWorldSlotSchema>;

export const ActivityItemSchema = z.object({
  id: z.string().min(1),
  type: ActivityTypeSchema,
  title: z.string().min(1).max(160),
  organization: z.string().max(140).default(''),
  role: z.string().max(120).default(''),
  startDate: z.string().max(40).optional(),
  endDate: z.string().max(40).optional(),
  description: z.string().max(1200).default(''),
  impact: z.string().max(500).optional(),
  skills: z.array(z.string().min(1).max(60)).default([]),
  relatedProjectIds: z.array(z.string().min(1)).default([]),
  evidenceIds: z.array(z.string().min(1)).default([]),
  visibility: ActivityVisibilitySchema.default('public'),
  order: z.number().int().min(0).default(0),
  worldSlot: ActivityWorldSlotSchema.optional(),
  provenance: z.array(ProvenanceEntrySchema).default([]),
});
export type ActivityItem = z.infer<typeof ActivityItemSchema>;

export const CareerBasicsSchema = z.object({
  name: z.string().min(1).max(120),
  headline: z.string().max(200).default(''),
  summary: z.string().max(2000).default(''),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().max(40).optional(),
  location: z.string().max(120).optional(),
  website: z.string().url().optional().or(z.literal('')),
  links: z.array(SocialLinkSchema).default([]),
  portrait: PortraitDataSchema.optional(),
  provenance: z.array(ProvenanceEntrySchema).default([]),
});

export type CareerBasics = z.infer<typeof CareerBasicsSchema>;

export const CareerProfileDocSchema = z.object({
  schemaVersion: z
    .enum(COMPATIBLE_SCHEMA_VERSIONS)
    .default(SCHEMA_VERSION)
    .transform(() => SCHEMA_VERSION),
  basics: CareerBasicsSchema,
  experience: z.array(ExperienceItemSchema).default([]),
  education: z.array(EducationItemSchema).default([]),
  projects: z.array(ProjectItemSchema).default([]),
  skills: z.array(SkillItemSchema).default([]),
  awards: z.array(AwardItemSchema).default([]),
  activities: z.array(ActivityItemSchema).default([]),
  evidence: z.array(EvidenceItemSchema).default([]),
  journal: z.array(JournalEntrySchema).default([]),
});

export type CareerProfileDoc = z.infer<typeof CareerProfileDocSchema>;

export function migrateCareerProfileDoc(input: unknown): CareerProfileDoc {
  return CareerProfileDocSchema.parse(input);
}

export function createEmptyCareerProfile(name = 'New Candidate', email = ''): CareerProfileDoc {
  return CareerProfileDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    basics: {
      name,
      headline: '',
      summary: '',
      email,
      links: [],
      provenance: [],
    },
    experience: [],
    education: [],
    projects: [],
    skills: [],
    awards: [],
    activities: [],
    evidence: [],
    journal: [],
  });
}
