# SignalFolio — Live 3D Career Worlds Report (Phases D1–D9)

## 1. Architecture & Summary of What Was Built (D1–D9)

- **D1 — Extracurricular & Achievements Model (`SCHEMA_VERSION: 1.1.0`)**:
  - Extended `CareerProfileDocSchema` (`packages/schema/src/career-profile.ts`) with `activities[]` (`club_leadership`, `hackathon`, `volunteering`, `certification`, `open_source`, `research`, `workshop`, `talk_event`, `mentoring`, `scholarship_award`, `sports_arts`), `evidence[]`, `revision` tracking, lossless JSON Resume mapping (`fromJsonResume`/`toJsonResume`), and schema auto-migration in `apps/api/src/db/migrations.ts`.
  - Extended resume parser (`packages/ai/src/resume-parser.ts`) and quick-capture / 3-question drafter (`packages/ai/src/activities.ts`), enforcing grounded numeric/date/award/ranking claim verification in `verifyClaimGrounding`, exported across ATS PDF, DOCX, Cinematic, and Recruiter HTML.
  - Built lazy `<ActivitiesPanel>` in Career Profile (`apps/web/src/components/ActivitiesPanel.tsx`).
- **D2 — Evidence Vault & Honest Trust Levels (0–4)**:
  - Levels: `0 Self-reported`, `1 Evidence attached`, `2 Link checked`, `3 Source-confirmed`, `4 Endorsed by <name>, identity not verified` (never claims unverified external identity verification).
  - Implemented SSRF-safe public URL validation (`apps/api/src/lib/ssrf.ts`), pure-TS EXIF/XMP/comment stripping + PDF active-script rejection (`apps/api/src/lib/exif-strip.ts`), GitHub public repo confirmation (`apps/api/src/import/github.ts`), periodic scheduled link checks (`apps/api/src/lib/evidence-scheduler.ts`), one-time `/endorse/:token` public workflow (`EndorsePage.tsx`), and lazy `<EvidenceVaultPanel>`.
- **D3 — Procedural WorldKit & Five Code-Split 3D Worlds**:
  - Created `packages/scenes/src/worlds/` (`WorldKit`: `WorldPrimitives.tsx`, `WorldStage.tsx`, `world-layout.ts`, and 5 code-split worlds built via `vite.worlds.config.ts`):
    1. **Skill Galaxy** (`WorldGalaxy.tsx`): evidence-weighted radial node clusters and curved skill-project-activity edges.
    2. **Career Journey** (`WorldJourney.tsx`): obsidian spline skyway with grounded landmark plinths and chronological growth scrubber.
    3. **Achievement Hall** (`WorldHall.tsx`): vaulted gallery aisle staging crystals/pedestals (awards), illuminated shelves (certifications/research), banners (leadership/volunteering/roles), and trophies.
    4. **Campus Districts** (`WorldCampus.tsx`): 5 spatial districts linked by illuminated skybridges with setback towers scaled by supporting evidence.
    5. **World Hub** (`WorldHub.tsx`): monumental arched portal nexus switching cleanly between the four worlds.
  - Embedded `<WorldStage>` lazily inside the Cinematic portfolio (`#explore` via `#sf-world-stage`), with full semantic DOM mirror, Recruiter 2D parity, spatial keyboard navigation (`ArrowLeft/Right`, `Enter`, `Escape`), tour mode, minimap, reduced-motion card fallback, strict Three.js disposal, and offline ZIP bundling.
- **D4 — Realtime SSE Infrastructure**:
  - Implemented `RealtimeBus` + `InProcessRealtimeBus` (`apps/api/src/realtime/bus.ts`, documenting Postgres `LISTEN/NOTIFY`, Redis Pub/Sub, and Cloudflare Durable Objects adapters) and Hono `streamSSE` endpoint (`/api/realtime/stream` in `apps/api/src/realtime/routes.ts`) with per-channel ACL, 15s heartbeats, `Last-Event-ID` replay, 12-stream cap, and clean sign-out teardown (`disconnectUserStreams`).
  - Added optimistic `If-Match` concurrency with disjoint-section auto-merge and `409 Conflict` resolution UI in `PUT /api/career-profile` & `CareerProfilePage.tsx`, plus client `useChannel` hook + offline queue (`apps/web/src/lib/realtime.ts`).
- **D5 — Live 3D World Editor & Resume Re-Import Diff Merge**:
  - Added `<LiveWorldEditor>` (`apps/web/src/components/LiveWorldEditor.tsx`) inside `EditorPage.tsx`: select objects in 3D, edit text/impact/visibility inline, move slot order, add activities directly at world slots, Undo/Redo, Draft vs Live snapshot preview toggle, and live cross-tab SSE sync (`< 2s`).
  - Built selective resume re-import diff & merge (`apps/api/src/import/diff-merge.ts`, `/api/import/:id/diff`, `/api/import/:id/merge`, and `<ProfileMergeDiffModal>`).
- **D6 — Live Publish, Privacy-Safe Analytics & Presence**:
  - Built ultra-lean `< 2 KB` gz public visitor module (`packages/scenes/src/live-visitor.ts` -> `sf-live.js`, disabled on `saveData`) showing non-intrusive `"Updated just now · Refresh"` banners on republish and sending cookie-free/IP-free section, `item_open`, `game_play`, and dwell heartbeats with 30-day automatic pruning.
  - Added `"Live now"` owner stream panel (`AnalyticsPage.tsx`), share-link-opened toasts (`App.tsx`), optional explicit browser notifications, and default-OFF `showLiveViewersBadge` toggle.
- **D7 — Live Review Links & Feedback Threads**:
  - Added opaque `/review/:token` links (`view` | `comment`), plain-text comment sanitization, HTML/URL stripping, honeypot anti-spam, rate limiting, owner impersonation blocking, real-time SSE threads (`ReviewPage.tsx`, `<ReviewFeedbackDrawer>`), and grounded feedback digest (`POST /api/portfolios/:id/review-summary`).
- **D8 — Career Intelligence & Growth View**:
  - Added deterministic 15-role local taxonomy & analyzer (`packages/ai/src/intelligence.ts`) clearly labeled `"Guidance against role expectations — not a score or candidate ranking"`, detecting unsupported skills, missing proof/outcomes, empty categories, and stale roles with 1-click quick fixes and longitudinal revision growth (`<CareerIntelligencePanel>`).
- **D9 — Seeded Personas, Quality, Security & Performance Pass**:
  - Seeded 4 distinct synthetic portfolios with rich extracurriculars & evidence:
    - `maya-galaxy` (**Maya Lin** — Student Leader, **Skill Galaxy**)
    - `devon-journey` (**Devon Brooks** — Hackathon Regular, **Career Journey**, includes Level 4 Judge Endorsement labeled *identity not verified*)
    - `arishta-hall` (**Dr. Arishta Sen** — Researcher, **Achievement Hall**)
    - `samira-campus` (**Samira Patel** — Volunteer & Accessibility Builder, **Campus Districts**)

---

## 2. Measured Performance, Size Budgets & Quality Numbers

| Gate / Measurement | Measured Value | Budget / Target | Status |
|---|---|---|---|
| `web_initial_js_gz_kb` (`apps/web`) | `178.53 KB` | `<= 200 KB` | PASS |
| `scene_bundle_gz_kb` (`sf-scene.js`) | `404.06 KB` | `<= 500 KB` | PASS |
| `sf-live.js` visitor client gzip | `1.41 KB` (`1414 B`) | `< 2.0 KB` (`<= 2048 B`) | PASS |
| Lazy World Chunks (`World*.js`) | `1.60 KB – 2.07 KB` gz | `<= 120 KB` gz each | PASS |
| External 3D Model Files (`.glb`/`.gltf`) | `0` | `0` (procedural only) | PASS |
| Frame Rate (`low` / `medium` / `high` tiers) | `61` / `61` / `58 FPS` (`16.31` / `16.41` / `17.26 ms`) | `>= 30 FPS` | PASS |
| 10x World-Switch JS Heap Delta | `54.17 MB -> 54.17 MB` (`0.00 MB`) | Zero memory leak | PASS |
| Unit & Integration Tests (`pnpm test`) | `60 / 60` passed (`30` test files) | `100%` pass | PASS |
| Resume Extraction Eval Harness (`packages/ai`) | `100.0%` (`283 / 283` across 28 fixtures) | Passing | PASS |
| Axe WCAG 2A/2AA (`verify-live-worlds.mjs`) | `0` violations across all 4 Immersive + Recruiter pages | `0` violations | PASS |
| Live Multi-Tab Playwright E2E + Console Errors | All checks passed; `0` console/page errors | Pass, `0` errors | PASS |

---

## 3. Design Critiques & Visual Evolution (Before → After)

Across `v1` -> `v4` (`docs/reports/live-worlds/v1-*.png` vs `v4-*.png` and `d9-persona-*.png`), multiple design iterations addressed composition, contrast, and framing issues identified in Playwright screenshots:

1. **Minimap & HUD Overlap (`v1` -> `v2`/`v3`)**:
   - *Found in `v1`*: `<WorldRadarMinimap>` was wrapped inside the top-right HUD flex container, dropping into the center 3D canvas and obscuring nodes on `1440px` and `360px` viewports.
   - *Fixed*: Compacted the top HUD toolbar into a single desktop row, anchored `<WorldRadarMinimap>` cleanly in the bottom-right corner (`bottom: 52px; right: 12px`), and automatically hid it below `540px` width via `ResizeObserver` so `360px` mobile views remain unobstructed.
2. **Achievement Hall & World Hub Camera Occlusion (`v1`/`v3` -> `v4`)**:
   - *Found in `v1`*: Achievement Hall colonnade crossbeams at `y = 6.4` cut horizontally through the camera sightline; in `v3`, switching to World Hub kept the prior straight-on `[0, y, z]` camera behind the south portal frame.
   - *Fixed*: Raised Achievement Hall vaulted colonnade arches to `y = 8.85` with glowing aisle trim strips (`v2/v3`), added `defaultCameraPosition` reset on world switch in `WorldCameraRig`, and angled Hub to 3/4 isometric (`[10.4, 8.0, 11.4]`), revealing all 4 monumental portal gates and causeways cleanly (`v4-world-hub-1440.png`).
3. **Low-Tier Flat Lighting & Label Clarity (`v1` -> `v3`)**:
   - *Found in `v1`*: Software WebGL environments auto-selected `low` tier, which disabled point lights and volumetric beams, leaving obsidian geometry flat red/brown; `WorldJourney` also sliced project taglines into date prefixes.
   - *Fixed*: Unified bright silver-white key + dual-accent rim lights across all tiers in `WorldAtmosphere`, added glowing orbital floor rings, setback tower trims, and skyway deck ribbons, and fixed milestone label prefixes (`v3-world-journey-1440.png`).

Visual captures saved in `docs/reports/live-worlds/`:
- Before (`v1`): `v1-world-{galaxy,journey,hall,campus,hub}-{360,768,1440,1920}.png`
- Iteration 1 & 2 (`v2`, `v3`, `v4`): `v4-world-{galaxy,journey,hall,campus,hub}-1440.png`, etc.
- Four Persona Explore Captures: `d9-persona-{maya-galaxy,devon-journey,arishta-hall,samira-campus}-explore-1440.png`

---

## 4. Security Review Notes

- **SSE Channel Authorization & Cleanup (`apps/api/src/realtime/routes.ts`)**: Private channels (`user:{id}`, `portfolio:{id}`, `link:{id}`) verify active session ownership before opening a stream (unauthenticated `401`, cross-user `403`). Public channels (`public-portfolio:{subdomain}`, `review:{token}`) verify published status or active non-revoked/non-expired token hashes. Active streams are capped at 12 per user/key and forcibly disconnected upon sign-out (`disconnectUserStreams`).
- **SSRF Defense (`apps/api/src/lib/ssrf.ts`)**: Evidence link checker blocks non-HTTP(S) URLs, localhost/loopback, private IPv4/IPv6 ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16` metadata, `::1`, `::ffff:`), resolves hostnames against DNS rebinding before fetching with manual redirect handling, strict 5s timeout, and 512 KB cap.
- **Upload Sanitization (`apps/api/src/lib/exif-strip.ts`)**: Evidence images validate magic bytes and strip EXIF/XMP/metadata chunks (PNG `tEXt`/`eXIf`, JPEG `APP1+`, WebP `EXIF`/`XMP`); PDFs reject active JavaScript (`/JS`, `/JavaScript`, `/OpenAction`, `/AA`), enforce strict 5 MB cap, and are served with `X-Content-Type-Options: nosniff`.
- **Review Comments & Stored XSS (`apps/api/src/routes/review.ts`)**: Comments strip all `<`/`>`, `javascript:` schemes, and external URLs cleanly, enforce length limits (`authorName` 2–50 chars, `body` 3–600 chars), reject filled honeypot fields, block owner/system name impersonation, apply sliding-window rate limits, and render via React text nodes (no HTML injection).
- **Secrets & Tokens**: Endorsement and review link tokens use CSPRNG opaque strings (`sf_end_...`, `sf_rev_...`) hashed with SHA-256 at rest; `/admin` remains completely hidden from non-admin UI and navigation (`userNavHasAdmin: 0`).

---

## 5. Known Limits

- Realtime transport currently uses an in-process event bus (`InProcessRealtimeBus`); multi-instance horizontal scaling requires implementing one of the documented `RealtimeBus` adapters (Postgres `LISTEN/NOTIFY`, Redis Pub/Sub, or Durable Objects).
- Live viewer presence (`livePresence`) is kept ephemerally in process memory (45s TTL) to avoid high-churn DB writes, so active viewer counts reset cleanly across API restarts while persistent `analyticsEvents` (30-day window) and `analyticsDaily` rollups remain stored in PGlite/Postgres.
- Three.js GPU memory metrics depend on Chromium's `performance.memory` JS heap API; WebGL texture VRAM on mobile devices continues to be governed via quality tier auto-downgrade (`> 20ms` frame budget over 2s).
