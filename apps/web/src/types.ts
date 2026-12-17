import type { CareerProfileDoc, PortfolioDoc, PortfolioSettings } from '@signalfolio/schema';

export type NavDestination =
  | 'overview'
  | 'portfolios'
  | 'career-profile'
  | 'import'
  | 'templates'
  | 'ai-studio'
  | 'analytics'
  | 'settings'
  | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  handle: string;
  plan: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  suspensionReason: string | null;
  emailConfirmed: boolean;
  intakeRole: string;
  isDemo: boolean;
}

export interface CapabilitiesPayload {
  githubOAuthConfigured: boolean;
  demoLoginEnabled: boolean;
  featureSwitches: {
    signupsEnabled: boolean;
    aiEnabled: boolean;
    enabledTemplates: {
      cinematic?: boolean;
      constellation: boolean;
      path: boolean;
      gallery: boolean;
    };
  };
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
  unpublishReason?: string | null;
  unpublishedByAdminAt?: string | null;
  currentSnapshotId: string | null;
  updatedAt: string;
}

export interface CareerProfileRow {
  id: string;
  userId: string;
  doc: CareerProfileDoc;
  schemaVersion: string;
  revision?: number;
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
