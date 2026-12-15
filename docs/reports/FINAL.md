# SignalFolio — Final Delivery Report

## 1. Live URLs & Demo Credentials

- **Web App (Landing & Workspace Studio):** http://localhost:5173
- **API Server & Health Endpoint:** http://localhost:3001 (`/api/health`)
- **Demo Published Portfolio (`Constellation` 3D):** http://demo.localhost:5173
  - Direct modes: http://demo.localhost:5173/?mode=recruiter | http://demo.localhost:5173/?mode=immersive
- **Additional Seeded Sample Portfolios:**
  - Priya Narayanan (`Path` 3D): http://priya.localhost:5173
  - Mateo Delgado (`Gallery` 3D): http://mateo.localhost:5173
- **Demo Account Login:**
  - **One-click button:** **"Continue with Demo account"** in the Sign-in modal or Landing CTA
  - **Email:** `demo@signalfolio.local`
  - **Password:** `DemoPass2026!`

## 2. Single Command to Run Locally

```bash
pnpm install && pnpm dev
```

_(Assumes Node.js LTS `>=22` and `pnpm >=10`; boots PGlite embedded Postgres automatically and seeds sample data idempotently.)_

## 3. Feature Checklist (Part A & Part B)

### Part A — Core Product (`BLUEPRINT` 7.1 & Phases A0–A10)
| Feature | Status | Notes |
| --- | --- | --- |
| Monorepo, strict TS, lint, CI, PGlite + LocalStorage | Done | 9 packages; `.data/pglite` & `.data/storage` |
| Zod schema contracts + JSON Resume 1.0 round-trip | Done | `packages/schema` |
| Auth (email/password, Demo login, graceful GitHub OAuth) & multi-tenant ownership | Done | Tested across user isolation suites |
| Obsidian & Signal design tokens, Command Palette (`Ctrl+K`), keyboard shortcuts, toasts, skeletons, reduced motion | Done | `packages/ui` + `AppShell` |
| Career Profile Resume Studio (revisions, restore, source chips, live Paper ATS preview) | Done | `CareerProfilePage.tsx` |
| Resume PDF / DOCX / TXT import with Split-View Review, magic-byte validation, & raw file purge | Done | 100.0% (70/70) across 10 synthetic fixtures |
| GitHub import (live public API or deterministic mock fallback without token) | Done | Read-only scope |
| Static HTML Renderer, Recruiter 2D mode, JSON-LD, OG SVG, sitemap, robots | Done | `packages/renderer` |
| ATS Single-Column PDF Export (`Playwright` + verified plain-text extraction) | Done | `packages/exporters` |
| Procedural 3D Constellation template, DOM mirror, quality tiers, FPS watchdog (`< 40 fps` auto-downgrade) | Done | `packages/scenes` (`sf-scene.js`) |
| 3-Pane Portfolio Editor with `postMessage` live preview, Undo/Redo, autosave, immutable snapshots | Done | `EditorPage.tsx` |
| Evidence-bound AI (Mock + conditional Ollama + disabled Hosted without key), Claims publish gate, quotas & cost logging | Done | `packages/ai` & `apps/api/src/ai` |
| Subdomain serving (`*.localhost`), Share Links (`/s/:token`, hashed, password/expiry/revoke), pre-publish check, QR | Done | `share-links.ts` & `public-portfolio.ts` |
| Cinematic Landing Page (lazy 3D hero + Recruiter toggle, templates showcase, pricing, FAQ) | Done | `LandingPage.tsx` |
| Hardening (CSP/security headers, account full export & permanent deletion, global ErrorBoundary, axe 0 violations) | Done | `account.ts` & `hardening.test.ts` |

### Part B — Advanced Layer (Phases B1–B12)
| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| B1 | Procedural `Path` (route timeline) & `Gallery` (framed rooms) 3D templates with DOM mirror & quality tiers | Done | Seeded on `priya.localhost` & `mateo.localhost` |
| B2 | Job-Tailored Views (paste JD, reorder existing content only, diff, tailored Recruiter share link & PDF) | Done | `tailor.ts` & `TailoredViewSection.tsx` |
| B3 | Per-application Share Links & cookie-free privacy-friendly Analytics (hashed daily visitors, referrers, section visibility, charts) | Done | `analytics.ts` & `AnalyticsPage.tsx` |
| B4 | Claims Ledger UI with hover source provenance popover & profile claim sync | Done | `ClaimsLedgerPanel.tsx` |
| B5 | Portfolio Health Score (7 deterministic checks + 1-click fixes without fabricating metrics) | Done | `health.ts` & `HealthScorePanel.tsx` |
| B6 | Monthly Career Journal (30-second prompt + 1-click promotion to Experience/Project with `journal` provenance) | Done | `CareerJournalPanel.tsx` |
| B7 | Free, always-available Exports: DOCX resume, full Static-Site ZIP (`index.html`, `recruiter.html`, `sf-scene.js`, JSON), JSON Resume | Done | `docx.ts` & `static-zip.ts` |
| B8 | Version History modal with field-level before/after diff & one-click rollback | Done | `diff.ts` & `VersionHistoryModal.tsx` |
| B9 | Template Picker with live 3D & Recruiter previews using the user's own Career Profile + theme/motion/camera controls | Done | `TemplatesPage.tsx` |
| B10 | Unified AI Studio (Bullet Improver, Ask me 3 questions, Repo → Case Study, Portfolio Critic, adapter status, quotas & cost log) | Done | `AiStudioPage.tsx` |
| B11 | Local Stubs: Pro plan gating + fake billing checkout + custom-domain simulated DNS checker (no live charges/DNS/TLS; never labeled "verified") | Done | `billing-domains.ts` & `BillingDomainsPanel.tsx` |
| B12 | Accessibility audit (`axe-core`), Lighthouse CI on 3 portfolios, bundle-size gates, low-quality 3D smoke checks, full-journey E2E | Done | `scripts/check-budgets.mjs` & `scripts/e2e-and-audit.mjs` |

_Excluded / Explicitly Not Built per Specification:_ LinkedIn scraping, free-form 3D editor, real-time collaboration, blog/CMS, job board, fake testimonials/AI headshots, real payments, real DNS/cloud deployments.

## 4. Measured Performance Numbers vs. `BLUEPRINT` Section 12.1

| Budget / Metric | Target (`BLUEPRINT` 12.1) | Measured Result | Status |
| --- | --- | --- | --- |
| **Lighthouse Performance (Mobile 4G, Recruiter mode)** | `>= 90` | `demo`: **100** · `priya`: **100** · `mateo`: **100** | Pass |
| **Lighthouse Accessibility / Best Practices / SEO** | High / Zero critical issues | **100 / 100 / 100** on all 3 sample portfolios | Pass |
| **LCP (Mobile 4G, Recruiter mode)** | `< 2000 ms` | `demo`: **827 ms** · `priya`: **670 ms** · `mateo`: **670 ms** | Pass |
| **CLS (Mobile 4G, Recruiter mode)** | `< 0.1` | **0** across all 3 sample portfolios | Pass |
| **Total Blocking Time (proxy for responsiveness)** | Responsive (`< 200 ms`) | **0 ms** across all 3 sample portfolios | Pass |
| **App Initial Entry JS (`apps/web/dist/assets/index-*.js`)** | `< 200 KB` gzipped | **162.34 KB** gzipped (`TemplatesPage` 4.17 KB gz, `EditorPage` 15.89 KB gz) | Pass |
| **Lazy 3D Scene Bundle (`packages/scenes/dist-bundle/sf-scene.js`)** | `<= 500 KB` gzipped | **399.29 KB** gzipped (lazy loaded after first paint) | Pass |
| **Recruiter Static HTML Footprint (`constellation`, `path`, `gallery`)** | `< 25 KB` gz, zero required JS | Checked across all 3 templates (`< 25 KB` gz, `< 2 KB` inline JS) | Pass |
| **3D Model Assets** | `0` external model files (procedural) | **0** `.glb`/`.gltf`/`.obj`/`.fbx` files | Pass |
| **`@axe-core/playwright` (`wcag2a`, `wcag2aa`)** | `0` violations | **0 violations** across all 12 audited views & low-quality 3D templates | Pass |
| **Test Suite** | All tests green | **23 test files / 37 tests passed** (`pnpm test`), `typecheck`, `lint`, `build`, `check:budgets`, `e2e-and-audit.mjs` all green | Pass |
