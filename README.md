# SignalFolio

An AI-assisted 3D developer and designer portfolio SaaS built on a single structured **Career Profile**. Every published portfolio serves an instant, accessible, zero-JS **Recruiter mode (2D)** alongside a lazy-loaded, procedural **3D Immersive mode** (`Constellation`, `Path`, and `Gallery`).

See [docs/BLUEPRINT.md](docs/BLUEPRINT.md) for the product specification, architecture, and performance/security budgets, and [docs/reports/FINAL.md](docs/reports/FINAL.md) for the verified delivery checklist and measured metrics.

---

## Quick Start

**Requirements:** Node.js `>= 22` and `pnpm >= 10`.

```bash
pnpm install && pnpm dev
```

On first run, the API initializes an embedded local **PGlite** (PostgreSQL in WebAssembly) database under `.data/pglite`, stores local file artifacts under `.data/storage`, and seeds the demo account plus sample portfolios automatically.

> **Optional standalone 3D bundle build:** Run `pnpm build` once (or before running `pnpm check:budgets`) to emit `packages/scenes/dist-bundle/sf-scene.js` used by published subdomain routes.

---

## Local URLs & Demo Login

| Surface | URL |
| --- | --- |
| **Web App (Landing & Studio)** | http://localhost:5173 |
| **Admin Console** | http://localhost:5173/admin |
| **API Server & Health Check** | http://localhost:3001/api/health |
| **Demo Portfolio (`Constellation` 3D)** | http://demo.localhost:5173 |
| **Sample Portfolio (`Path` 3D)** | http://priya.localhost:5173 |
| **Sample Portfolio (`Gallery` 3D)** | http://mateo.localhost:5173 |

- **Demo Account** (enabled only when `NODE_ENV !== 'production'` and `ALLOW_DEMO_LOGIN=true`):
  - **Email:** `demo@signalfolio.local`
  - **Password:** `DemoPass2026!`
- **Local Admin Account** (seeded automatically; `/admin` returns 404 to non-admins):
  - **Email:** `admin@signalfolio.local`
  - **Password:** `AdminPass2026!`
  - Create or promote additional admins only via CLI: `pnpm admin:create <email> [--password <pw>] [--name "<Name>"]`
  - See [docs/reports/admin.md](docs/reports/admin.md) for the role model, privacy rules, and moderation workflows.

---

## Key Capabilities

- **Career Profile Studio & Revisions:** Single Zod-validated profile feeding every view, ATS resume, and 3D scene, with revision history and source provenance chips.
- **Resume-to-Portfolio Wizard (Primary Flow):** Drop PDF/DOCX or paste resume text from the Landing page, Dashboard empty state, or "New portfolio" button (`Uploading → Reading → Understanding → Checking → Building`), surviving page refreshes and supporting cancel/discard. Uses coordinate-aware PDF/DOCX extraction, offline local OCR fallback (`tesseract.js`) for scanned PDFs, deterministic contact/date extractors, split-view span review with add/edit/remove/reorder, automatic role-to-template selection (`Constellation`, `Gallery`, `Path`), instant raw-upload deletion after parsing, and one-click publishing with scannable QR code + ATS PDF export. See [docs/reports/resume-to-portfolio.md](docs/reports/resume-to-portfolio.md) and [docs/reports/import-accuracy.md](docs/reports/import-accuracy.md).
- **Recruiter Mode + 3 Procedural 3D Templates:** Pre-rendered static HTML Recruiter mode (`< 25 KB` gzipped, zero required JS) paired with `Constellation`, `Path`, and `Gallery` R3F scenes, semantic DOM mirrors, quality tiers, and FPS auto-downgrade.
- **Evidence-Bound AI Studio:** Bullet improver, 3-question gap filler, repo-to-case-study drafter, portfolio critic, and Claims Ledger publish gate, supporting Mock (default), local Ollama (auto-detected if model available), and a disabled-without-key Hosted adapter with per-user quotas and cost logging.
- **Job-Tailored Views & Privacy-Friendly Analytics:** Reorder existing facts for target roles without fabrication, generate password/expiry-protected share links, and view cookie-free daily visitor metrics.
- **Health Score, Career Journal & Versioning:** Deterministic 7-check portfolio audit with 1-click fixes, 30-second monthly Career Journal prompts with promotion to profile, and snapshot field-by-field diffs with 1-click rollback.
- **"Leave Any Time" Exports:** Always-free ATS PDF, OOXML `.docx`, JSON Resume 1.0, full static-site `.zip`, and full JSON account export/deletion.

---

## Project Structure

```text
.
├── apps/
│   ├── api/                 # Hono API, PGlite + Drizzle schema/seed, auth, AI/import/export routes
│   └── web/                 # React + Vite + Tailwind + Framer Motion dashboard & editor SPA
├── packages/
│   ├── schema/              # Shared Zod contracts, JSON Resume mapper, portfolio diffing
│   ├── renderer/            # Static HTML Recruiter & Immersive renderer, SEO, OG SVG, JSON-LD
│   ├── scenes/              # Procedural R3F 3D scenes (Constellation, Path, Gallery) + hydration bundle
│   ├── ai/                  # Provider adapters (Mock/Ollama/Hosted), parser, assist, health, tailoring
│   ├── exporters/           # ATS PDF (Playwright), DOCX, and Static-Site ZIP builders
│   └── ui/                  # Obsidian & Signal design tokens, CommandPalette, Toast, states
├── fixtures/resumes/        # 25+ synthetic resume fixtures + scanned PDF + manifest (no real personal data)
├── scripts/                 # Bundle-size gate check, accuracy harness & Playwright E2E/Axe/Lighthouse suites
└── docs/
    ├── BLUEPRINT.md         # Product & technical source of truth
    ├── adr/                 # Architecture Decision Records
    └── reports/             # Phase reports, import-accuracy.md, resume-to-portfolio.md, admin.md, FINAL.md
```

---

## Verification & Quality Gates

```bash
pnpm typecheck      # Strict TypeScript check across all 9 workspace packages
pnpm lint           # ESLint across TS/TSX and automation scripts
pnpm test           # Vitest unit, schema, AI eval, exporter, and API isolation suites
pnpm build          # Production builds for web, API, and standalone 3D bundle
pnpm check:budgets  # Enforces initial web JS <= 200 KB gz, 3D chunk <= 500 KB gz, 0 model files
```
