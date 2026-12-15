# Phase A1 Report — Schema and Auth

## Built
- Implemented full Zod data contracts in `packages/schema`: `CareerProfileDocSchema`, `PortfolioDocSchema`, `ProvenanceEntrySchema`, `JsonResumeSchema`, and bidirectional `toJsonResume()` / `fromJsonResume()` mappers (`packages/schema/src/`).
- Defined Postgres-portable Drizzle schema (`apps/api/src/db/schema.ts`) and SQL migrations (`apps/api/src/db/migrations.ts`) covering all BLUEPRINT 11.2 tables (`users`, `sessions`, `profiles`, `career_profiles`, `career_profile_revisions`, `source_documents`, `integrations`, `templates`, `portfolios`, `portfolio_snapshots`, `share_links`, `assets`, `ai_runs`, `subscriptions`, `tailored_views`, `domains`, `analytics_daily`, `audit_log`), indexes, and Postgres Row Level Security policies.
- Implemented scrypt password hashing, SHA-256 opaque session token hashing, HttpOnly cookie middleware, rate limiting, email/password register & login, one-click Demo login (`POST /api/auth/demo`), and graceful GitHub OAuth fallback (`501` when unconfigured) in `apps/api/src/auth/`.
- Added ownership-scoped `/api/career-profile` and `/api/portfolios` endpoints (`apps/api/src/routes/protected.ts`) and seeded 3 synthetic accounts (`demo@signalfolio.local`, `priya@example.invalid`, `mateo@example.invalid`) plus 3 templates in `apps/api/src/db/seed.ts`.
- Built initial Auth UI in `apps/web/src/App.tsx` supporting one-click Demo login, email sign-in/sign-up, and sign-out.

## Verified
- `pnpm typecheck` & `pnpm lint` & `pnpm build`: all passed with 0 errors.
- `pnpm test` (`vitest run`): 6/6 tests passed across 3 files:
  - `packages/schema/src/schema.test.ts` (2 tests: CareerProfile validation, JSON Resume round-trip, malformed doc rejection)
  - `apps/api/src/app.test.ts` (2 tests)
  - `apps/api/src/auth.test.ts` (2 tests: cross-user isolation proving User A gets 404 reading/updating/deleting User B's portfolio; Demo login + graceful GitHub 501)
- Browser verification (`verify-a1.mjs` via Playwright Chromium): clicked "Continue with Demo account", verified authenticated session for `Jordan Vance` (`@demo`, `PRO`) with 0 console/page errors and inspected screenshot.

## Issues & Resolutions
- Fixed TypeScript inference in `issueSession` helper (`apps/api/src/auth/routes.ts`) by typing `Context<AppEnv>` directly.
- Corrected FK reference syntax (`REFERENCES career_profiles(id)`) in `MIGRATION_SQL`.

## Decisions
- Enforced multi-tenant isolation in both the API query layer (`and(eq(table.id, id), eq(table.userId, user.id))`) and Postgres RLS policies (`app.current_user_id`), ensuring User A cannot read or mutate User B's records.
- Used Node built-in `scryptSync` + `timingSafeEqual` for password hashing so no native C++ addon (e.g. `argon2`/`bcrypt`) is needed on Windows.
