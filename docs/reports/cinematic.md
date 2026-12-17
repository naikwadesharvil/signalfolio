# Flagship "Cinematic" Template — Engineering & QA Report

**Branch:** `feat/cinematic-template` (`phase-C1-done` through `phase-C9-done`)  
**ADR:** [003-cinematic-template-fonts-and-motion.md](../adr/003-cinematic-template-fonts-and-motion.md)

## 1. What Was Built (Phases C1–C9)

- **Tokens, Fonts & Pre-Rendered Semantic HTML (`packages/renderer/src/render-cinematic.ts`, `cinematic-helpers.ts`, `seo.ts`):**
  - Implemented the Obsidian (`#050506` background, `#0C0C0E` / `#131316` surfaces, `rgba(255,255,255,0.09)` hairlines, `#F4F4F5` / `#8C8C95` ink) aesthetic with a baked CSS film-grain overlay, soft radial top halo, and vertical silver metallic gradient display headings paired with one italic serif accent word per focal heading.
  - Self-hosted 9 subset Latin WOFF2 font files (`151.35 KB` total across Syne 800, Bricolage Grotesque 800, Space Grotesk 700, Plus Jakarta Sans 400/700, Inter 400/600, Instrument Serif 400 Italic) served at `/sf-fonts/*` and bundled cleanly inside static ZIP exports (`packages/exporters/src/static-zip.ts`).
  - Enforced strict Career Profile honesty: empty fields/sections are omitted from the published DOM, JSON-LD `Person` omits empty `jobTitle`/`worksFor`/`sameAs`, Send/Copy email buttons omit when no email is set, and Recruiter mode renders zero external JS from the exact same dataset.
- **Navigation, Motion & Mobile Menu (`packages/scenes/src/cinematic-runtime.ts`):**
  - Fixed full-width header with structural scroll-progress line, active section underline, and below-1100px focus-trapped Escape-closable full-screen menu.
  - Integrated `Lenis` smooth scrolling + `GSAP ScrollTrigger` masked heading reveals (`IntersectionObserver` + `gsap.fromTo` with `clearProps`), `<= 10%` scroll parallax, and full `prefers-reduced-motion` bypass.
- **Portrait Pipeline & WebGL2 Particle Stage (`apps/web/src/lib/portrait-processor.ts`, `PortraitUploadPanel.tsx`, `packages/scenes/src/cinematicParticles.ts`):**
  - Client-side portrait upload strips EXIF via canvas re-encoding, crops around a user-picked focal point, converts to high-contrast greyscale + static Bayer halftone WebP fallback (`<= 6,500` `[x, y, lum]` triples stored in `CareerProfile.portrait`).
  - Lazy WebGL2 `Points` shader (`sf-cinematic.js`) condenses portrait or first-name particles (`~30k` desktop / `~10k` mobile, DPR `<= 1.5`, auto-downgrades after `> 20ms` frame times for `2s`, pauses off-screen and on hidden tabs) behind a skippable first-visit stage loader (`<= 2.0s` cap, disabled on repeat visits and reduced motion, and scoped inside `#sf-particle-stage` so `<h1>` LCP text is never blocked).
- **Content Sections & Procedural Art:**
  - Alternating dual-row **Expertise** marquee (dense padded rows, category rollover, pause on hover/focus, static wrap on reduced motion) + numbered accordion (`01..n`) linked to verified Career Profile evidence.
  - **Featured Work** plates with deterministic seeded monochrome-plus-accent SVG art (`renderProceduralPlateSvg`, cycled per card index across halftone matrix, topographic contours, and dithering columns) or high-contrast user screenshots, pointer 3D tilt, `< 400ms` RGB-split hover/scroll glitch, fine-pointer `VIEW` badge, and focus-trapped Case Study `<dialog>`.
  - **Experience** scroll-drawn timeline spine, **Research & Recognition** award statements, and **Contact** 3-line stacked prompt + accessible `aria-live` Copy Email feedback.
- **Breakout Dot-Matrix Mini-Game (`packages/scenes/src/cinematic-game.ts`):**
  - Zero-dependency lazy chunk (`sf-game.js`, `2.95 KB` gzipped) with a 5x7 bitmap glyph renderer, custom user phrase (`max 24 chars`, sanitized), orange ball/paddle particle sparks, mouse/touch (`pan-y`)/keyboard/mobile button controls, `localStorage` best score (`try/catch`), visible `Skip game` link, off-screen auto-pause, and a reduced-motion static-pulse variant.
- **Editor, Auto-Build & Sample Portfolios:**
  - Made `'cinematic'` the default template for new portfolios, registration, and resume-to-portfolio auto-build (`recommendTemplateForRole`), while keeping `Constellation`, `Path`, and `Gallery` selectable.
  - Added Scene Inspector controls (4 AA-verified accent pairs, 3 font pairs, photo vs. name particle hero mode, loader/marquee/game toggles, Play phrase, 3-line Contact copy), prepublish warnings for missing portrait/email/game phrase, onboarding photo step, offline static ZIP assets, and 3 synthetic sample portfolios (`demo-cinematic`, `mateo-cinematic`, `priya-cinematic`).

---

## 2. Measured Performance vs. BLUEPRINT Section 12.1 Budgets

### Bundle & Asset Gates (`pnpm build` + `pnpm check:budgets`)

| Metric | BLUEPRINT Target | Measured | Status |
| --- | --- | --- | --- |
| Web SPA initial JS (`apps/web`) | `<= 200 KB` gzip | **`177.09 KB`** gzip | PASS |
| 3D standalone bundle (`sf-scene.js`) | `<= 500 KB` gzip | **`404.06 KB`** gzip (`1,831.83 KB` raw) | PASS |
| Cinematic runtime (`sf-cinematic.js`, lazy) | Pre-3D/lazy chunk budget | **`67.81 KB`** gzip (`216.45 KB` raw) | PASS |
| Breakout game chunk (`sf-game.js`, lazy) | Lazy interactive chunk | **`2.95 KB`** gzip (`8.60 KB` raw) | PASS |
| Self-hosted fonts (`sf-fonts/*`, 9 WOFF2s) | Local subset assets | **`151.35 KB`** total uncompressed | PASS |
| External 3D model files (`.glb/.gltf`) | `0` (procedural only) | **`0`** | PASS |

### Lighthouse Mobile Audits (3 Sample Cinematic Portfolios, Immersive & Recruiter)

From `docs/reports/cinematic/after-audit.json` (`verify-cinematic.mjs`):

| Sample (`?mode=`) | Perf | A11y | Best Practices | SEO | LCP (ms) | CLS | TBT (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `demo-cinematic` (`recruiter`) | **100** | **100** | **100** | 92* | 808 | 0.000 | 38 |
| `demo-cinematic` (`immersive`) | **90** | **100** | **100** | 92* | 3079 | 0.001 | 192 |
| `mateo-cinematic` (`recruiter`) | **100** | **100** | **100** | 92* | 846 | 0.000 | 0 |
| `mateo-cinematic` (`immersive`) | **100** | **100** | **100** | 92* | 1104 | 0.001 | 62 |
| `priya-cinematic` (`recruiter`) | **100** | **100** | **100** | 92* | 952 | 0.000 | 0 |
| `priya-cinematic` (`immersive`) | **98** | **100** | **100** | 92* | 1278 | 0.001 | 142 |

\* *Note on SEO `92` in Vite dev server:* `http://localhost:5173/robots.txt` returns Vite's SPA fallback HTML in dev mode instead of the API server's `/robots.txt` (`robots-txt` audit); subdomain serving via API returns `text/plain` `/robots.txt`.

### Existing 3D Template Regression (`scripts/e2e-and-audit.mjs`)

- `demo`, `priya`, and `mateo` Recruiter/Immersive checks: **100 Perf / 100 A11y / 100 Best Practices / 100 SEO**, CLS `0`, LCP `809–972ms`, `totalAxeViolations: 0`, `consoleErrors: []`, and `zip`/`docx`/`pdf`/`json` exports verified.

---

## 3. Quality & Visual QA Findings (Before vs. After)

Screenshots across `360px`, `390px`, `430px`, `768px`, `1024px`, `1280px`, `1440px`, and `1920px` plus edge modes are saved in `docs/reports/cinematic/`.

### Issues Discovered During Initial Inspection (`initial-*`) & Fixes Applied (`after-*`)

1. **Ultra-Wide Display Font (`Syne 800`) Clipping on 360px & Contact Column (`1440px`):**
   - *Before ([`initial-demo-cinematic-immersive-1440.png`](cinematic/initial-demo-cinematic-immersive-1440.png), [`initial-mateo-cinematic-immersive-390.png`](cinematic/initial-mateo-cinematic-immersive-390.png)):* `RECOGNITION`, `EXPERIENCE`, `EXPERTISE`, and `WORTH REMEMBERING.` clipped at `360px` and in the 7-column Contact grid; `"ABOUT"` visually crowded the summary card; `"JORDAN"` wrapped `"N"` mid-word when `overflow-wrap: break-word` interacted with narrow column widths.
   - *Fix:* Differentiated `isUltraWideDisplay` clamps for Syne (`sf-hero-word`, `sf-section-word`, `sf-contact-word`), expanded `.sf-hero-copy` to `grid-column: 1 / 10` (`min-width: 0` on grid tracks), verified `clipped_1920: []`, and re-screenshot-verified clean framing in [`after-demo-cinematic-immersive-1440.png`](cinematic/after-demo-cinematic-immersive-1440.png), [`after-demo-cinematic-immersive-360.png`](cinematic/after-demo-cinematic-immersive-360.png), and [`after-mateo-cinematic-immersive-1440.png`](cinematic/after-mateo-cinematic-immersive-1440.png).
2. **Invalid CSS `inset-x: 0` on Fixed Header:**
   - *Fix:* Replaced Tailwind-style `inset-x: 0` with `left: 0; right: 0;` in `render-cinematic.ts` so the header and scroll-progress line span `100%` of desktop viewports ([`after-e2e-play-game.png`](cinematic/after-e2e-play-game.png)).
3. **ARIA Prohibited Attributes on Particle Stage & Loader Wrapper:**
   - *Before:* Axe reported `aria-prohibited-attr` (`mateo-cinematic`, `priya-cinematic`) and Lighthouse Accessibility dropped to `92` due to `aria-label` attributes on bare `<div>` elements (`#sf-particle-stage`, `.sf-loader-letters`).
   - *Fix:* Removed `aria-label` from `#sf-particle-stage` and set `aria-hidden="true"` on `.sf-loader-letters`, raising Axe to **0 violations** and Lighthouse Accessibility to **100** across all 6 sample runs.
4. **GSAP Reveal Opacity & Loader LCP Blocking:**
   - *Before:* Full-viewport `fixed` loader delayed `<img>` paint timing (`3.23s` LCP on `demo-cinematic`) and `gsap.from` left some jumped-to sections unrevealed during full-page capture.
   - *Fix:* Scoped `.sf-loader` inside `#sf-particle-stage` (`rgba(5,5,6,0.84)`, `<= 2.0s` cap) so `<h1>` renders immediately, and replaced `gsap.from` with `IntersectionObserver` + `gsap.fromTo(..., clearProps: 'transform,opacity')`.
5. **Repetitive Procedural Project Plates:**
   - *Fix:* Added card index cycling in `renderProceduralPlateSvg(..., idx)` so consecutive project cards showcase distinct monochrome+accent styles (bars, halftone rings, topographic contours).
6. **Play Button Fast-Click Race & Recruiter Mobile Tap Targets:**
   - *Fix:* Tracked `mounted` vs. `loaded` in `setupLazyPlayGame` so clicking `Press to play` before `sf-game.js` resolves immediately starts gameplay; added `@media (max-width: 768px)` `min-height: 44px` tap rules in `render-html.ts`.

### Edge Modes, End-to-End Tests & Unit Verification

- **Unit & Integration Tests (`pnpm test`):** `25` test files passed, `46` tests passed (`100.0%` field accuracy across 25 synthetic resume fixtures).
- **Cinematic QA (`verify-cinematic.mjs`):**
  - `reducedMotionAndKeyboard`: `noLoaderShown: true`, `caseModalOpenedByEnter: true`, `caseModalClosedByEsc: true`.
  - `jsDisabled` ([`after-nojs-demo-cinematic-1440.png`](cinematic/after-nojs-demo-cinematic-1440.png)): hero text and static halftone portrait rendered cleanly.
  - `webglDisabledAndSlow3g` ([`after-webgl-disabled-1440.png`](cinematic/after-webgl-disabled-1440.png)): halftone fallback displayed cleanly.
  - E2E journey (`Sign up -> Resume import -> Portrait upload -> Auto-build Cinematic -> Inspector edit -> Pre-publish checklist -> Publish -> Immersive share link -> Play Breakout 'SHIP CLEAN' -> Recruiter toggle`): passed with `e2eRecruiterToggleOk: true` ([`after-prepublish-checklist.png`](cinematic/after-prepublish-checklist.png), [`after-e2e-play-game.png`](cinematic/after-e2e-play-game.png)).
- **Resume-to-Portfolio Wizard E2E (`scripts/verify-resume-wizard.mjs`):** Passed (`Auto template: cinematic`, `downloadedPdf: resume-ats.pdf`).

---

## 4. Known Issues / Remaining Notes

- On `demo-cinematic:immersive` under simulated mobile 4G CPU/network throttling in Lighthouse, the halftone portrait `<img>` registers LCP at `3079ms` (above the `2.0s` target defined for text-first Recruiter mode, while still scoring `90` Performance); Recruiter mode LCP is `808ms` (`100` Performance) and name-particle Cinematic pages (`mateo-cinematic`, `priya-cinematic`) register `1104–1278ms` LCP (`98–100` Performance).
- On localhost Vite dev (`localhost:5173`), `/robots.txt` falls through to Vite's SPA fallback (`SEO: 92`); published subdomain traffic through the Hono API serves the generated `/robots.txt` cleanly (`SEO: 100` on `e2e-and-audit.mjs` API route checks).
