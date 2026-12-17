import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { CareerProfileDoc, PortfolioDoc, PortfolioSettings } from '@signalfolio/schema';

export const systemMeta = pgTable('system_meta', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const sessions = pgTable('sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const profiles = pgTable('profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  handle: text('handle').notNull().unique(),
  displayName: text('display_name').notNull(),
  plan: text('plan').default('free').notNull(),
  role: text('role').default('user').notNull(),
  status: text('status').default('active').notNull(),
  suspensionReason: text('suspension_reason'),
  emailConfirmedAt: timestamp('email_confirmed_at', { withTimezone: true }),
  locale: text('locale').default('en-US').notNull(),
  intakeRole: text('intake_role').default('developer').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const authTokens = pgTable('auth_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const careerProfiles = pgTable('career_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  doc: jsonb('doc').$type<CareerProfileDoc>().notNull(),
  schemaVersion: text('schema_version').default('1.1.0').notNull(),
  revision: integer('revision').default(1).notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const careerProfileRevisions = pgTable('career_profile_revisions', {
  id: uuid('id').defaultRandom().primaryKey(),
  careerProfileId: uuid('career_profile_id')
    .notNull()
    .references(() => careerProfiles.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  revision: integer('revision').default(1).notNull(),
  doc: jsonb('doc').$type<CareerProfileDoc>().notNull(),
  source: text('source').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const sourceDocuments = pgTable('source_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  storagePath: text('storage_path').notNull(),
  filename: text('filename').default('').notNull(),
  kind: text('kind').notNull(),
  sha256: text('sha256').notNull(),
  status: text('status').notNull(),
  stage: text('stage').default('review').notNull(),
  progressPct: integer('progress_pct').default(100).notNull(),
  parseResult: jsonb('parse_result').$type<Record<string, unknown> | null>(),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const integrations = pgTable('integrations', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  externalId: text('external_id').notNull(),
  tokenEncrypted: text('token_encrypted'),
  scopes: text('scopes').default('read:user').notNull(),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
});

export const templates = pgTable('templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  version: text('version').default('1.0.0').notNull(),
  kind: text('kind').default('3d').notNull(),
  configSchema: jsonb('config_schema').$type<Record<string, unknown>>().notNull(),
  minPlan: text('min_plan').default('free').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
});

export const portfolios = pgTable('portfolios', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  careerProfileId: uuid('career_profile_id')
    .notNull()
    .references(() => careerProfiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  subdomain: text('subdomain').notNull().unique(),
  templateId: uuid('template_id').references(() => templates.id),
  draftDoc: jsonb('draft_doc').$type<PortfolioDoc>().notNull(),
  settings: jsonb('settings').$type<PortfolioSettings>().notNull(),
  status: text('status').default('draft').notNull(),
  unpublishReason: text('unpublish_reason'),
  unpublishedByAdminAt: timestamp('unpublished_by_admin_at', { withTimezone: true }),
  currentSnapshotId: uuid('current_snapshot_id'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const portfolioSnapshots = pgTable('portfolio_snapshots', {
  id: uuid('id').defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  doc: jsonb('doc').$type<PortfolioDoc>().notNull(),
  renderManifest: jsonb('render_manifest').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }).defaultNow().notNull(),
});

export const shareLinks = pgTable('share_links', {
  id: uuid('id').defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  tokenPreview: text('token_preview').notNull(),
  mode: text('mode').default('recruiter').notNull(),
  label: text('label').notNull(),
  tailoredViewId: uuid('tailored_view_id'),
  passwordHash: text('password_hash'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const assets = pgTable('assets', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  storagePath: text('storage_path').notNull(),
  mime: text('mime').notNull(),
  bytes: integer('bytes').notNull(),
  width: integer('width'),
  height: integer('height'),
  altText: text('alt_text').default('').notNull(),
  sha256: text('sha256').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const aiRuns = pgTable('ai_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  inputTokens: integer('input_tokens').default(0).notNull(),
  outputTokens: integer('output_tokens').default(0).notNull(),
  costMicros: integer('cost_micros').default(0).notNull(),
  accepted: boolean('accepted').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  plan: text('plan').default('free').notNull(),
  providerCustomerId: text('provider_customer_id').notNull(),
  status: text('status').default('active').notNull(),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
});

export const tailoredViews = pgTable('tailored_views', {
  id: uuid('id').defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  jobTitle: text('job_title').notNull(),
  company: text('company').notNull(),
  jdHash: text('jd_hash').notNull(),
  selection: jsonb('selection').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const domains = pgTable('domains', {
  id: uuid('id').defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  hostname: text('hostname').notNull().unique(),
  verificationToken: text('verification_token').notNull(),
  status: text('status').default('pending').notNull(),
  tlsStatus: text('tls_status').default('pending').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const analyticsDaily = pgTable('analytics_daily', {
  id: uuid('id').defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  date: text('date').notNull(),
  views: integer('views').default(0).notNull(),
  approxUniques: integer('approx_uniques').default(0).notNull(),
  referrers: jsonb('referrers').$type<Record<string, number>>().default({}).notNull(),
  linkViews: jsonb('link_views').$type<Record<string, number>>().default({}).notNull(),
  sectionViews: jsonb('section_views').$type<Record<string, number>>().default({}).notNull(),
});

export const auditLog = pgTable('audit_log', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  action: text('action').notNull(),
  target: text('target').notNull(),
  at: timestamp('at', { withTimezone: true }).defaultNow().notNull(),
  meta: jsonb('meta').$type<Record<string, unknown>>().default({}).notNull(),
});

export const portfolioReports = pgTable('portfolio_reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  reporterUserId: uuid('reporter_user_id').references(() => users.id, { onDelete: 'set null' }),
  reason: text('reason').notNull(),
  details: text('details').default('').notNull(),
  status: text('status').default('open').notNull(),
  resolutionNote: text('resolution_note').default('').notNull(),
  resolvedByUserId: uuid('resolved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const evidenceEndorsements = pgTable('evidence_endorsements', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  careerProfileId: uuid('career_profile_id')
    .notNull()
    .references(() => careerProfiles.id, { onDelete: 'cascade' }),
  evidenceId: text('evidence_id').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  tokenPreview: text('token_preview').notNull(),
  itemTitle: text('item_title').default('').notNull(),
  endorserName: text('endorser_name'),
  relation: text('relation'),
  note: text('note'),
  status: text('status').default('pending').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  endorsedAt: timestamp('endorsed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const analyticsEvents = pgTable('analytics_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  eventType: text('event_type').notNull(), // view | section | item_open | game_play
  section: text('section').default('').notNull(),
  itemId: text('item_id').default('').notNull(),
  referrerType: text('referrer_type').default('direct').notNull(),
  deviceClass: text('device_class').default('desktop').notNull(),
  linkLabel: text('link_label').default('Public URL').notNull(),
  durationSec: integer('duration_sec').default(0).notNull(),
  visitorHash: text('visitor_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const reviewLinks = pgTable('review_links', {
  id: uuid('id').defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  role: text('role').default('comment').notNull(), // view | comment
  tokenHash: text('token_hash').notNull().unique(),
  tokenPreview: text('token_preview').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const reviewComments = pgTable('review_comments', {
  id: uuid('id').defaultRandom().primaryKey(),
  reviewLinkId: uuid('review_link_id')
    .notNull()
    .references(() => reviewLinks.id, { onDelete: 'cascade' }),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  authorName: text('author_name').notNull(),
  authorRole: text('author_role').default('reviewer').notNull(), // reviewer | owner
  targetType: text('target_type').default('section').notNull(), // item | section | general
  targetId: text('target_id').default('overview').notNull(),
  targetLabel: text('target_label').default('').notNull(),
  body: text('body').notNull(),
  resolved: boolean('resolved').default(false).notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  readByOwner: boolean('read_by_owner').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
