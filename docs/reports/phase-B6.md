# Phase B6 Report — Monthly Career Journal

## Built
- **API Routes (`apps/api/src/routes/protected.ts`)**:
  - Added `GET /api/career-profile/journal` returning existing journal entries plus rotating monthly reflection prompts.
  - Added `POST /api/career-profile/journal` saving new `JournalEntry` items inside `career_profiles.doc.journal`, appending a `career_profile_revisions` snapshot (`source: 'journal'`), and writing an `audit_log` row.
  - Added `POST /api/career-profile/journal/:id/promote` promoting a journal entry into either an Experience highlight or an existing/new Project card with `makeProvenance('journal', ...)` provenance, marking `promotedToProfile: true`.
- **Web UI (`apps/web/src/components/CareerJournalPanel.tsx`, `CareerProfilePage.tsx`, `OverviewPage.tsx`)**:
  - Built the 30-second Monthly Career Journal composer, promotion target selector, and timeline inside `CareerProfilePage` (`Career Journal` tab).
  - Added a "30-sec Career Journal" card in `OverviewPage`'s right column linking into Career Profile.
- **Tests (`apps/api/src/journal.test.ts`)**:
  - Verified journal creation, promotion into Experience with `journal` provenance, `promotedToProfile` flag, and cross-user isolation (`404` for unauthorized promotion).

## Verified
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (21 files, 31 tests), `pnpm build`: all passed (`index-*.js` 160.16 KB gzipped).
- Browser check (`verify-b6.mjs`): navigated from Overview nudge to Career Journal tab, recorded a new monthly entry, promoted it to Experience, verified `Promoted` badge and 0 console/page errors; inspected `phase-B6-journal.png`.

## Issues & Decisions
- Reused `CareerProfileDocSchema.journal` and `ProvenanceSourceSchema` (`'journal'`) already defined in `@signalfolio/schema` so revisions and JSON Resume exports remain backward-compatible.
