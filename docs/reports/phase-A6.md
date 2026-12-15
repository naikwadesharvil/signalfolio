# Phase A6 Report — Portfolio Editor

## Built
- Implemented 3-pane Portfolio Editor in `apps/web/src/pages/EditorPage.tsx`:
  - **Left Structure pane:** section reordering (Move Up / Down), visibility toggles, and Add section catalog.
  - **Centre Live Preview:** device frame switcher (`Desktop`, `Tablet`, `Phone`), `Recruiter 2D ⇄ 3D Immersive` preview toggle, `3D Quality` override (`Auto / High / Medium / Low`), instant zero-roundtrip `postMessage` HTML preview updates in Recruiter mode, and live `<PortfolioStage>` WebGL preview in Immersive mode.
  - **Right Inspector:** curated `Content`, `Style` (4 signal palettes, density, default visitor mode), `Scene` (curated template, motion intensity, camera behaviour — no free-form 3D editing), and `SEO` tabs.
  - **Bottom Bar:** Undo/Redo stack (`Ctrl+Z` / `Ctrl+Shift+Z`), debounced autosave indicator (`Draft saved`), immutable Snapshot version viewer with 1-click Rollback, and primary **Publish snapshot** button.
- Implemented draft vs immutable snapshot lifecycle in `apps/api/src/routes/protected.ts`:
  - `PUT /api/portfolios/:id` writes to draft (`status = 'has_changes'` when published) without mutating the live snapshot.
  - `POST /api/portfolios/:id/publish` validates claims, creates an immutable `portfolio_snapshots` row (`version + 1`), stores static HTML/OG SVG in `StorageAdapter`, and flips `currentSnapshotId`.
  - `GET /api/portfolios/:id/snapshots` and `POST /api/portfolios/:id/rollback/:snapshotId`.

## Verified
- `apps/api/src/editor.test.ts`: verified draft edits do not leak to the live published page until Publish is triggered, v2 publishes cleanly, and Rollback restores v1.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (16/16), `pnpm build`: all passed.
- Browser verification (`verify-a6.mjs` via Playwright Chromium): opened Editor, switched palette to Electric Cool, confirmed autosave, toggled live 3D Immersive preview `<canvas>`, and published snapshot v2 with 0 console/page errors; inspected `phase-A6-editor.png`.

## Issues & Resolutions
- Updated `loadPublishedBundle` in `apps/api/src/routes/public-portfolio.ts` so portfolios with `status === 'has_changes'` continue serving their live `currentSnapshotId` to visitors while draft edits are in progress.
- Excluded `**/dist-bundle/**` in `eslint.config.mjs` and `.gitignore`.

## Decisions
- Used `postMessage` into a `srcDoc` iframe shell for Recruiter mode preview so typing updates the live rendered output instantaneously without server round-trips.
