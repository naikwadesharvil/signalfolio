# Phase B7 Report — DOCX Resume & Full Static-Site ZIP Exports

## Built
- **`packages/exporters/src/docx.ts`**:
  - Added `docx` dependency to `@signalfolio/exporters` and implemented `exportResumeDocxBuffer(profile)` producing clean single-column OOXML `.docx` resumes with name, headline, contact metadata, Summary, Experience, Selected Projects, Skills, Education, and Awards.
- **`packages/exporters/src/static-zip.ts`**:
  - Added `jszip` dependency to `@signalfolio/exporters` and implemented `exportStaticSiteZipBuffer({ profile, portfolio, canonicalUrl, sceneBundleBytes })` packaging `index.html`, `recruiter.html`, `og.svg`, `sitemap.xml`, `robots.txt`, `career-profile.json`, `sf-scene/sf-scene.js`, and `README.txt`.
- **API Endpoints (`apps/api/src/routes/protected.ts`)**:
  - `GET /api/career-profile/export/docx` -> streams `resume-ats.docx`.
  - `GET /api/portfolios/:id/export/zip` -> exports the latest published snapshot (or draft if unpublished) + CareerProfile + `sf-scene.js` bundle with strict `userId` ownership check.
- **Web UI (`CareerProfilePage.tsx`, `SecondaryPages.tsx`, `App.tsx`)**:
  - Added free always-available `DOCX` download button in Career Profile Studio & Settings, `Static ZIP` download button per portfolio card in Portfolios, and Command Palette shortcuts for JSON, DOCX, and ATS PDF resume exports.

## Verified
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (22 test files, 33 tests — including OOXML `word/document.xml` and ZIP content inspection in `exporters.test.ts` plus API integration + isolation in `exports.test.ts`), and `pnpm build` passed (`index-*.js` 160.35 KB gzipped).
- Browser check (`verify-b7.mjs`): verified real Playwright file downloads for `resume-ats.docx` and `demo-static-site.zip` with 0 console/page errors; inspected `phase-B7-exports.png`.

## Issues & Decisions
- Bounded `vitest.config.ts` to `maxWorkers: 3` and `testTimeout: 30000` so parallel PGlite WASM instances across 14+ API test files do not contend on CPU threads during CI runs.
