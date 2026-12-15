# Phase A0 Report — Foundations

## Built
- Initialized pnpm workspace monorepo (`apps/web`, `apps/api`, `packages/schema`, `packages/renderer`, `packages/scenes`, `packages/ai`, `packages/exporters`, `packages/ui`).
- Configured strict TypeScript (`tsconfig.base.json`), ESLint (`eslint.config.mjs`), Prettier (`.prettierrc`), Vitest (`vitest.config.ts`), and GitHub Actions CI (`.github/workflows/ci.yml`).
- Defined "Obsidian and Signal" CSS-variable design tokens (`packages/ui/src/tokens.css`) and TypeScript token constants (`packages/ui/src/index.ts`), including Recruiter mode paper tokens and `prefers-reduced-motion` guards.
- Implemented embedded Postgres-in-WASM (`@electric-sql/pglite`) + Drizzle ORM schema/client (`apps/api/src/db/`) and a local filesystem `StorageAdapter` (`apps/api/src/storage/adapter.ts`) with path-traversal protection.
- Added `/api/health` Hono endpoint (`apps/api/src/app.ts`) and `pnpm db:seed` (`apps/api/src/db/seed.ts`).
- Created 10 synthetic resume fixtures (`fixtures/resumes/01-fullstack-senior.txt` through `10-career-switcher.txt`).
- Recorded architectural decisions in `docs/adr/001-local-pglite-and-storage.md` and `docs/adr/002-monorepo-and-tooling.md`.

## Verified
- `pnpm typecheck`: passed across all 8 workspace packages.
- `pnpm lint`: passed with 0 errors/warnings.
- `pnpm test`: `apps/api/src/app.test.ts` (2/2 tests passed: PGlite + LocalStorageAdapter health endpoint and path traversal rejection).
- `pnpm build`: all packages and `apps/web` Vite production bundle built cleanly (`dist/assets/index-*.js` 70.78 kB gzipped).
- Browser check (Playwright Chromium on `http://127.0.0.1:5173`): rendered Obsidian & Signal foundation card showing `pglite (phase-A0)` and `local-fs · writable` with 0 console/page errors; screenshot verified.

## Issues & Resolutions
- `C:\Program Files\nodejs` was absent and `D:\npm.cmd` lacked `D:\node_modules`; installed Node.js v26.15.0 LTS into `%LOCALAPPDATA%\Programs\nodejs` and `pnpm@10.34.10` globally, and enabled `esbuild` build scripts in `package.json`.
- Playwright Chromium and local dev servers require outbound/loopback sockets; ran browser verification outside sandbox while keeping typecheck/lint/unit-tests/build inside sandbox.

## Decisions
- Used `@electric-sql/pglite` + `drizzle-orm/pglite` with Postgres-portable `pgTable` schema (ADR-001).
- Installed `playwright` + Chromium in root `devDependencies` for browser verification, PDF export, and E2E testing.
