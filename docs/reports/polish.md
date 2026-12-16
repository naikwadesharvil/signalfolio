# Senior Product Design Review & Polish Report

Audited all **16 core screens & published routes** across desktop (**1440px**), tablet (**768px**), and mobile (**390px**) viewports (**48 Playwright captures** saved in `docs/reports/polish/before/` and `docs/reports/polish/after/`).

---

## 1. Issues Found in Baseline Audit (`before/`)

1. **Mobile Landing Hero Fold Inversion (`01-landing-390.png`):** The 3D hero canvas rendered above the headline and primary CTA (`Upload your resume, free`), pushing both below the mobile fold. Also, the `"Recruiter view (2D)"` toggle wrapped onto two lines and the badge incorrectly read `"LIVE THESIS DEMO"`.
2. **Dark/Flat PBR 3D Silhouettes Across All 3 Scenes (`11-pub-*-immersive-1440.png`):** High `metalness` (`0.75–0.78`) without an environment map turned project polyhedra (`Constellation`), timeline columns (`Path`), and exhibition bays (`Gallery`) nearly pure black (`#000000`) against the `#07080B` canvas.
3. **3D Bottom Node Toolbar Clipping (`01-landing-1440.png`, `11-pub-demo-immersive-1440.png`):** Single-row `overflowX: auto` clipped the last project pill (`PgSen...`) cleanly off the right edge.
4. **Tablet 768px Horizontal Overflow (`07-templates-768.png`):** `md:grid-cols-3` squeezed the 3 template cards alongside the 240px desktop sidebar, causing **`6px` horizontal overflow**, overflowing `"Standard 3D"` / `"Cinematic 3D"` badges, overlapping `"Best for:"` with `"PREVIEWING"`, and truncating the header to `"Templ..."`.
5. **Editor Header & Inspector Tab Cramping (`08-editor-1440.png`, `08-editor-390.png`):** Opening Editor from another tab kept the stale parent header title (`"Templates"` instead of `"Portfolio Editor"`); `grid-cols-6` squeezed `"ContentStyle"` together with zero gap; `"Crimson Pulse"` truncated to `"Crimson Pu..."`.
6. **Mobile Toast Collision (`03-dashboard-390.png`):** `bottom-4` toasts sat on top of the `h-14` mobile bottom navigation bar.
7. **Import Review Field Labels (`06-import-review-1440.png`):** `"Name & Email"` labeled inputs that actually edited `name` and `headline`, leaving `email` uneditable on that card.
8. **Sparse Overview Portfolio Card (`03-dashboard-1440.png`):** Lacked quick template/section metadata chips and split `2D` / `3D` launch links.

---

## 2. Changes Applied (`after/`)

- **Landing Hero (`apps/web/src/pages/LandingPage.tsx`):**
  - Reordered mobile grid (`order-1` headline + CTAs, `order-2` 3D showcase) so `"Your career, rendered."` and primary CTAs sit above the fold at 390px.
  - Added subtle radial Obsidian & Signal ambient glow behind the hero stage, updated copy to `"LIVE PORTFOLIO DEMO · JORDAN VANCE"`, and prevented wrapping (`whitespace-nowrap`) on `"Recruiter view (2D)"`.
- **3D Scenes Overhaul (`packages/scenes/src/{types,ConstellationScene,PathScene,GalleryScene,PortfolioStage}.tsx`):**
  - Calibrated matte obsidian slate base colors (`#1B2232`) with lower `metalness` (`0.25–0.28`) + `<hemisphereLight>` + `<directionalLight>` fill so facets catch Studio lighting cleanly without requiring external HDR downloads.
  - Added wireframe edge bezels, Constellation orbital guide ring, Path glowing milestone base rings + floor grid, and Gallery recessed illuminated glass display panels + top light rails + stepped plinths.
  - Switched `PortfolioStage` node pills to `flexWrap: 'wrap'` so zero pills clip at the edge.
- **Responsive Dashboard, Templates, Editor, Import & Toasts:**
  - `TemplatesPage.tsx`: changed template card grid to `grid-cols-1 lg:grid-cols-3` with `min-w-0` + `flex-wrap`, reducing tablet `768px` horizontal overflow from **`6px` -> `0px`** (`overflowCount: 0` across all 48 captures).
  - `AppShell.tsx` & `App.tsx`: added `headerTitle` override (`"Portfolio Editor"`) and hid wide `"Command palette"` label / `"DEMO WORKSPACE"` below `lg:` so header route titles stay untruncated at `768px`.
  - `EditorPage.tsx`: moved inspector tabs to `grid-cols-3` breathable pills and unwrapped palette labels cleanly (`Crimson Pulse`).
  - `Toast.tsx`: shifted mobile toast anchor (`bottom-16 md:bottom-4`) cleanly above the mobile tab bar.
  - `ImportPage.tsx`: separated labeled `Full name`, `Headline`, and `Email` fields in Split-View Review.
  - `OverviewPage.tsx`: upgraded Portfolio cards with template, section count, palette chips, primary `"Open editor ->"` button, and direct `2D` / `3D` links.

---

## 3. Verified Non-Regression Metrics

| Gate / Audit | Before Polish | After Polish |
| --- | --- | --- |
| **Responsive Overflow (`1440` / `768` / `390`, 48 shots)** | 1 overflow (`768px` Templates: `6px`) | **0 overflows (`0px` on all 48 shots)** |
| **`pnpm typecheck` / `pnpm lint`** | Pass | **Pass (0 errors)** |
| **`pnpm test`** | 23 files, 37 tests pass | **23 files, 37 tests pass** |
| **`pnpm check:budgets` (initial JS / 3D bundle / models)** | `163.0 KB` / `399.3 KB` / `0` | **`163.39 KB` / `399.75 KB` / `0`** |
| **`@axe-core/playwright` (12 routes/modes)** | 0 violations | **0 violations** |
| **Lighthouse Mobile 4G (`demo`, `priya`, `mateo`)** | `100` across all 4 categories | **`100` Perf / `100` A11y / `100` BP / `100` SEO** (LCP `684–882 ms`, CLS `0`) |

---

## 4. What Remains

- Standalone 3D typography labels inside the WebGL canvas were intentionally kept as lightweight DOM overlay pills + inspection card (`PortfolioStage`) rather than bundling heavy 3D font glyphs, keeping `sf-scene.js` at `399.75 KB` gzipped (well under the `500 KB` budget).
- Ollama `llama3.2` remains optional at runtime and degrades gracefully to `Demo AI (mock)` if stopped.
