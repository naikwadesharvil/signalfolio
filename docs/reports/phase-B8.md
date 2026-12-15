# Phase B8 Report — Version History with Diff & One-Click Rollback

## Built
- **`packages/schema/src/diff.ts` + `schema.test.ts`**:
  - Added deterministic `diffPortfolioDocs(base, target)` computing field-level differences across scalar settings (title, template, palette, density, motion, camera, defaultMode, badge), SEO metadata, section ordering/visibility/titles, and Claims Ledger totals.
  - Added unit test coverage in `packages/schema/src/schema.test.ts`.
- **`apps/web/src/components/VersionHistoryModal.tsx` + `EditorPage.tsx`**:
  - Built the **Version History & Diff** modal showing immutable snapshot timeline (`vN`, `LIVE` badge, template & timestamp), comparison toggle (`vN -> Current Draft` and `v(N-1) -> vN`), side-by-side color-coded before/after diff rows, and 1-click **"Rollback to vN"** wired to `POST /api/portfolios/:id/rollback/:snapshotId`.

## Verified
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (22 files, 34 tests), and `pnpm build` passed (`index-*.js` 160.35 KB gzipped, lazy `EditorPage` 16.03 KB gzipped).
- Browser check (`verify-b8.mjs`): changed draft palette to `Electric Cool`, opened Version History modal, verified `diff-row-palette` rendered (`signal-lime` -> `electric-cool`), performed 1-click rollback to `v1`, 0 console/page errors; inspected `phase-B8-history.png`.

## Issues & Decisions
- Enabled rollback whenever either `snap.id !== currentSnapshotId` OR the current draft diverges from `snap.doc`, so users can revert unsaved/draft edits straight back to the live published snapshot in one click.
