import type { CareerProfileDoc, PortfolioDoc, PortfolioSettings } from '@signalfolio/schema';

export type NavDestination =
  | 'overview'
  | 'portfolios'
  | 'career-profile'
  | 'import'
  | 'templates'
  | 'ai-studio'
  | 'analytics'
  | 'settings';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  handle: string;
  plan: string;
  intakeRole: string;
  isDemo: boolean;
}

export interface PortfolioRow {
  id: string;
  userId: string;
  careerProfileId: string;
  title: string;
  subdomain: string;
  templateId: string | null;
  draftDoc: PortfolioDoc;
  settings: PortfolioSettings;
  status: string;
  currentSnapshotId: string | null;
  updatedAt: string;
}

export interface CareerProfileRow {
  id: string;
  userId: string;
  doc: CareerProfileDoc;
  schemaVersion: string;
  reviewedAt: string | null;
  updatedAt: string;
}

export interface RevisionSummary {
  id: string;
  source: string;
  createdAt: string;
}

export interface OverviewPayload {
  careerProfile: CareerProfileRow | null;
  portfolios: PortfolioRow[];
  analysis: {
    gaps: Array<{ id: string; section: string; message: string; severity: 'warn' | 'info' }>;
    checklist: Array<{ id: string; label: string; passed: boolean; hint: string }>;
    completenessPct: number;
  };
}
