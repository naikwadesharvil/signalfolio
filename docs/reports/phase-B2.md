# Phase B2 Report — Job-Tailored Views

## Built
- Implemented job-tailored reordering in `packages/ai/src/tailor.ts` (`tailorProfileForJob()`): scores and reorders existing projects, experience, and skills against a pasted job description, returning matched keywords and a `beforeRank → afterRank` diff without inventing any claims.
- Implemented API endpoints in `apps/api/src/routes/tailored-views.ts`:
  - `GET /api/portfolios/:id/tailored-views`
  - `POST /api/portfolios/:id/tailored-views`: stores SHA-256 `jdHash` + selection diff in `tailored_views`, logs `ai_runs` usage, and automatically creates a tailored Recruiter-mode `share_links` entry.
  - `GET /api/tailored-views/:id/pdf`: exports a single-column tailored ATS PDF with projects reordered to match the target role.
- Built `TailoredViewSection` (`apps/web/src/components/TailoredViewSection.tsx`) inside `PortfoliosPage` showing the reorder diff, matched keywords, tailored Recruiter share link, and tailored ATS PDF download.

## Verified
- `packages/ai/src/tailor.test.ts`: verified existing projects reorder by JD overlap without inventing items.
- `apps/api/src/tailor.test.ts`: verified tailored view creation, tailored Recruiter share link HTML (`PgSentinel` moved before `TraceLite`), and tailored ATS PDF export (`application/pdf`).
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (26/26), `pnpm build`: all passed.
- Browser verification (`verify-b2.mjs` via Playwright Chromium): generated tailored view for `Staff Postgres Security Engineer` at `Boreal DB`, verified `REORDER DIFF (0 INVENTED ITEMS)` with 0 console/page errors; inspected `phase-B2-tailor.png`.

## Issues & Resolutions
- Discovered `OllamaAiProvider.isAvailable()` returned `true` when Ollama was running locally without `llama3.2` installed, causing `/api/chat` 404. Updated `OllamaAiProvider` in `packages/ai/src/provider.ts` to verify the requested model exists in `/api/tags` and fall back gracefully to `MockAiProvider` on error.
- Expanded `STOPWORDS` and minimum token length (`>= 3`) in `packages/ai/src/tailor.ts` for cleaner keyword diffs.

## Decisions
- Stored only `jdHash` (SHA-256) and structured `selection` IDs in `tailored_views` to minimize stored third-party text per BLUEPRINT section 11.2.
