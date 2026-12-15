# Phase B4 Report — Claims Ledger UI

## Built
- Added `extractClaimsFromProfile()` in `packages/ai/src/claims.ts` to derive grounded/unsupported claim records from `ai-accepted` and `ai-suggested` fields in `CareerProfileDoc`.
- Added `POST /api/portfolios/:id/claims/sync` in `apps/api/src/routes/protected.ts`.
- Built `ClaimsLedgerPanel` (`apps/web/src/components/ClaimsLedgerPanel.tsx`) integrated into `EditorPage.tsx`, showing a publish-blocking warning banner for unsupported claims, hover/focus source-excerpt tooltips, Sync AI button, and 1-click Confirm / Remove controls.

## Verified
- `packages/ai/src/claims.test.ts`: verified `ai-accepted` with matching source span is marked `supported`, while `ai-suggested` without matching numbers/span is marked `unsupported`.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` (28/28): all passed.
- Browser verification (`verify-b4.mjs` via Playwright Chromium): opened Claims Ledger in Editor, flagged claim, hovered to verify source tooltip, confirmed claim and cleared publish blocker with 0 console/page errors; inspected `phase-B4-claims.png`.

## Issues & Resolutions
- None.

## Decisions
- Preserved user-confirmed claim statuses across `Sync AI` calls so confirmed statements never revert to unsupported.
