import type { QualitySetting, QualityTier } from '../types.js';

export type WorldKey = 'none' | 'galaxy' | 'journey' | 'hall' | 'campus' | 'hub';

export type WorldActivityType =
  | 'club_leadership'
  | 'hackathon'
  | 'volunteering'
  | 'certification'
  | 'open_source'
  | 'research'
  | 'workshop'
  | 'talk_event'
  | 'mentoring'
  | 'scholarship_award'
  | 'sports_arts';

export type WorldDistrict =
  | 'academics'
  | 'projects'
  | 'leadership'
  | 'competitions'
  | 'certifications';

export type WorldItemKind =
  | 'skill'
  | 'project'
  | 'experience'
  | 'education'
  | 'award'
  | 'activity';

export interface WorldEvidenceInput {
  id: string;
  kind: 'link' | 'image' | 'pdf';
  title: string;
  url?: string;
  trustLevel: 0 | 1 | 2 | 3 | 4;
  checkStatus?: 'unchecked' | 'ok' | 'broken';
  endorsement?: {
    endorserName: string;
    relation?: string;
    note?: string;
    endorsedAt: string;
  };
}

export interface WorldActivityInput {
  id: string;
  type: WorldActivityType;
  title: string;
  organization: string;
  role: string;
  startDate?: string;
  endDate?: string;
  description: string;
  impact?: string;
  skills: string[];
  relatedProjectIds: string[];
  evidenceIds: string[];
  visibility: 'public' | 'recruiter-only' | 'hidden';
  order: number;
  worldSlot?: {
    worldKey?: Exclude<WorldKey, 'none'>;
    district?: string;
    x?: number;
    y?: number;
    z?: number;
  };
}

export interface WorldProfileInput {
  basics: {
    name: string;
    headline: string;
  };
  experience: Array<{
    id: string;
    company: string;
    role: string;
    location?: string;
    startDate: string;
    endDate?: string;
    current: boolean;
    summary?: string;
    highlights: Array<{ id: string; text: string }>;
  }>;
  education: Array<{
    id: string;
    institution: string;
    degree: string;
    field?: string;
    startDate?: string;
    endDate?: string;
    gpa?: string;
  }>;
  projects: Array<{
    id: string;
    name: string;
    tagline: string;
    description: string;
    role?: string;
    outcome?: string;
    url?: string;
    repoUrl?: string;
    techStack: string[];
  }>;
  skills: Array<{
    id: string;
    name: string;
    category?: string;
    evidenceIds: string[];
  }>;
  awards: Array<{
    id: string;
    title: string;
    issuer: string;
    date?: string;
    summary?: string;
  }>;
  activities?: WorldActivityInput[];
  evidence?: WorldEvidenceInput[];
}

export const WORLD_ACTIVITY_LABELS: Record<WorldActivityType, string> = {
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

export const WORLD_TRUST_LABELS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'Self-reported',
  1: 'Evidence attached',
  2: 'Link checked',
  3: 'Source-confirmed',
  4: 'Endorsed',
};

export interface WorldNodeItem {
  id: string;
  kind: WorldItemKind;
  activityType?: WorldActivityType;
  district: WorldDistrict;
  title: string;
  subtitle: string;
  organization: string;
  dateLabel: string;
  sortDateNum: number;
  description: string;
  impact?: string;
  skills: string[];
  relatedIds: string[];
  evidence: WorldEvidenceInput[];
  evidenceWeight: number;
  trustLevel: 0 | 1 | 2 | 3 | 4;
  url?: string;
  repoUrl?: string;
  position: [number, number, number];
  scale: number;
  color: string;
}

export interface WorldEdge {
  fromId: string;
  toId: string;
  strength: number;
}

export interface WorldScenePayload {
  worldKey: Exclude<WorldKey, 'none'>;
  ownerName: string;
  headline: string;
  primaryColor: string;
  secondaryColor: string;
  bgColor: string;
  qualitySetting: QualitySetting;
  motionIntensity: 'subtle' | 'standard' | 'cinematic';
  profile: WorldProfileInput;
}

export interface WorldProps {
  items: WorldNodeItem[];
  edges: WorldEdge[];
  tier: QualityTier;
  reducedMotion: boolean;
  primaryColor: string;
  secondaryColor: string;
  selectedId: string | null;
  hoveredId: string | null;
  activeDistrict: WorldDistrict | 'all';
  timelineCutoff: number;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onFocusDistrict?: (d: WorldDistrict | 'all') => void;
  onSwitchWorld?: (w: Exclude<WorldKey, 'none'>) => void;
  onDowngradeTier: () => void;
}
