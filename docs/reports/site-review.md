# SignalFolio User-Facing Site Review & Fix Report

**Scope:** Public landing page, sign-up/sign-in, resume-to-portfolio upload/progress/review flow, templates studio, portfolio editor, publish flow, published portfolios (`demo`, `priya`, `mateo` in Immersive 3D and Recruiter 2D modes), account settings, billing/custom-domain previews, and exports at **1440px**, **768px**, and **390px** viewports. `/admin` was excluded from testing, screenshots, and changes.

---

## Executive Summary & Measured Metrics

| Metric | Before | After | Gate / Target |
|---|---:|---:|---:|
| Time to first page (`/` desktop) | 1,008 ms | **955 ms** | < 1,500 ms |
| Upload resume to published portfolio (`llama3.2`) | 26,116 ms (26.1s) | **15,177 ms (15.2s)** | < 120,000 ms (2m) |
| Runtime browser console errors (public + flow) | 0 | **0** | 0 |
| Automated layout / navigation defects (`review-user-site.mjs`) | 2 | **0** | 0 |
| Web initial JS bundle (gzipped) | — | **173.35 KB** | ≤ 200 KB |
| 3D scene bundle (gzipped) | — | **400.02 KB** | ≤ 500 KB |
| Procedural-only asset gate (`.glb`/`.gltf`/`.obj`) | — | **0** | 0 |
| Axe accessibility violations (12 screens) | — | **0** | 0 |
| Lighthouse (`demo` / `priya` / `mateo`) | — | **100 / 100 / 100** (Perf, A11y, BP, SEO; LCP 812–848 ms) | ≥ 90 |

---

## Admin Zero-Exposure Verification

Checked across the landing page, sign-up/sign-in modals, public published portfolios (`demo`, `priya`, `mateo`), 404 fallback page (`NotFound404Page`), workspace sidebar/mobile navigation, header, footer, and command palette for logged-out visitors and standard `user` accounts:
- **Zero admin links or mentions in rendered UI/DOM:** Confirmed by `scripts/review-user-site.mjs` (`issues: []`) and DOM link/text checks (`adminDomMentions.hasAdminLink: false`, `hasAdminNavText: false`).
- **404 isolation:** Visiting `/admin` while signed out or signed in as a normal `user` renders `NotFound404Page` (`"404 · Not Found"` / `"This page does not exist."`) with no reference to administrative routes.
- **Entry bundle note (transparently reported):** The SPA entry router in `apps/web/src/App.tsx` gates the lazy `import('./pages/AdminPage.js')` chunk specifier and `/admin` path check on `me?.user?.role === 'admin'`; removed verbose developer wording (`"Admin operations console"`, `"Loading Admin Console..."`) from the main bundle.

---

## Findings & Fixes (Ranked by Impact)

### High Impact

1. **Unreachable destinations & missing Sign Out on mobile (`390px`)**
   - **Problem found:** `AppShell.tsx` sliced only `NAV_ITEMS.slice(0, 5)` into the `grid-cols-5` bottom bar on `< 768px` screens. Because the desktop sidebar (`<aside className="hidden md:flex">`) was hidden on mobile, phone users had **no path** to **AI Studio**, **Analytics**, **Settings**, **Command Palette**, or **Sign Out**.
   - **Fix applied (`apps/web/src/components/AppShell.tsx`):** Converted the 5th mobile tab into a **"More"** drawer trigger (`aria-label="More workspace pages"`) opening a focus/Escape-accessible bottom sheet containing **Templates**, **AI Studio**, **Analytics**, **Settings**, **Quick Search**, and **Sign Out** (plus `Admin` strictly when `user.role === 'admin'`).
   - **Before / After:** Verified reachable in `review-user-site.mjs after` (`automatedIssueCount: 0`).

2. **Developer jargon (`"stub"`, `"fake"`, `"mock"`, `"verified"`) visible across user screens**
   - **Problem found:** Normal user-facing screens contained internal implementation labels: `"LOCAL STUBS"`, `"Fake Payment Stub"`, `"Simulate Pro upgrade ($0)"`, `"Local DNS Checker Stub"`, `"Add domain stub"`, `"Run fake DNS check"`, `"Email check (local stub)"`, `"Send email confirm stub"`, `"Pro (Local Stub)"` on public pricing, `"GitHub: Mock mode"` in sign-in, `"Demo AI (mock)"`, and `"VERIFIED SOURCE SPAN"` on LandingPage (violating `AGENTS.md` Rule 11 `"Never display 'verified' for anything the system does not verify"`).
   - **Fix applied:** Replaced all internal developer terms with clear product wording across [LandingPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/LandingPage.tsx), [BillingDomainsPanel.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/components/BillingDomainsPanel.tsx), [SecondaryPages.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/SecondaryPages.tsx), [AuthModal.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/components/AuthModal.tsx), [AiStudioPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/AiStudioPage.tsx), [ImportPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/ImportPage.tsx), [ClaimsLedgerPanel.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/components/ClaimsLedgerPanel.tsx), [EditorPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/EditorPage.tsx), [App.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/App.tsx), and [routes.ts](file:///c:/Users/sharv/3D%20website/apps/api/src/ai/routes.ts). Changed `"VERIFIED SOURCE SPAN"` to `"GROUNDED SOURCE SPAN"`, removed `DEMO WORKSPACE` header badge noise from active sessions, while preserving Demo login locally (`ALLOW_DEMO_LOGIN=true`).

3. **Landing template gallery used identical placeholder `<Box />` icons**
   - **Problem found (`before-01-landing-1440.png`):** All three template cards (**Constellation**, **Path**, **Gallery**) rendered an identical flat dark rectangle with a single lime cube icon, making the core templates look unfinished.
   - **Fix applied ([TemplateMiniaturePreview.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/components/TemplateMiniaturePreview.tsx), [LandingPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/LandingPage.tsx), [TemplatesPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/TemplatesPage.tsx)):** Built bespoke obsidian-and-signal SVG architectural previews illustrating Constellation's radial star filaments, Path's ascending spline & milestone pylons, and Gallery's illuminated exhibition monoliths across both the landing page and template studio.

4. **3D scene visual depth and low-tier contrast (`Constellation`, `Path`, `Gallery`)**
   - **Problem found (`before-09-pub-*.png`):** Under `Auto (low)` WebGL tier on headless Chromium, project octahedra and monolith faces looked flat against `#07080B`, and Constellation had empty negative space at origin without an anchor core or depth fog.
   - **Fix applied ([ConstellationScene.tsx](file:///c:/Users/sharv/3D%20website/packages/scenes/src/ConstellationScene.tsx), [PathScene.tsx](file:///c:/Users/sharv/3D%20website/packages/scenes/src/PathScene.tsx), [GalleryScene.tsx](file:///c:/Users/sharv/3D%20website/packages/scenes/src/GalleryScene.tsx)):** Added scene depth fog, dual orthogonal orbital rings & central obsidian beacon core in Constellation, inner emissive cores inside project octahedra, brighter ground beacon discs & curved spline radiance in Path, and architectural recessed mullions & floor reflection runners in Gallery — while keeping `scene_bundle_gz_kb` at `400.02 KB` (`< 500 KB` budget).

### Medium Impact

5. **Horizontal overflow (`5px`) on Templates page at `390px` viewport**
   - **Problem found (`before-07-templates-390.png`):** The target portfolio `<select>` expanded to fit long portfolio titles (`Target: JORDAN VANCE (elena-review-3sna.localhost)`), pushing document `scrollWidth` to `395px` on `390px` mobile screens.
   - **Fix applied ([TemplatesPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/TemplatesPage.tsx)):** Added `w-full sm:w-auto max-w-full min-w-0 truncate` on the selector and `min-w-0` on parent flex containers. Verified `0px` horizontal overflow in `after-audit.json`.

6. **Toast notifications overlapping mobile bottom navigation (`390px`)**
   - **Problem found (`before-05-editor-390.png`):** Toasts positioned with `bottom-16 right-4 w-full` overlapped or crowded the fixed `56px` mobile tab bar and skewed horizontally on narrow screens.
   - **Fix applied ([toast.tsx](file:///c:/Users/sharv/3D%20website/packages/ui/src/toast.tsx)):** Switched mobile toast viewport to `bottom-20 md:bottom-4 inset-x-4 md:inset-x-auto md:right-4` for clean clearance above the bottom bar.

7. **Landing hero two-column vertical asymmetry (`1440px`)**
   - **Problem found (`before-01-landing-1440.png`):** Left 5/12 column (headline, CTAs, and DropZone) exceeded the height of the right 7/12 3D showcase box (`420px`), leaving empty dark vertical void beneath the 3D stage.
   - **Fix applied ([LandingPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/LandingPage.tsx)):** Increased hero 3D stage / Recruiter preview container to `460px` and added an interactive caption bar (`Drag to orbit · Click any node to trace evidence` / `Zero external 3D assets · 60fps procedural WebGL`) beneath the stage to balance both columns.

---

## Remaining Limitations (Honest Assessment)

1. **Simulated Billing & DNS Preview Backend Routes:** Although user-facing `"stub"` / `"fake"` jargon was removed from Settings UI strings and labels, the backend preview endpoints (`/api/billing/checkout-stub`, `/api/domains/:id/check-stub`) still execute local simulation (by project design, no Stripe or live DNS writes occur in this environment), so Settings still displays a calm `"PREVIEW SANDBOX"` banner explaining no real card charges or external DNS edits happen.
2. **Backend JSON error/message fields:** Server JSON messages returned inside toast descriptions (`apps/api/src/billing-domains.ts`) still mention `local preview` / `simulated`; no real charges or external checks occur.
3. **Sample `example.invalid` placeholder addresses:** Synthetic sample portfolios (`jordan.vance@example.invalid`, `priya.narayanan@example.invalid`, `mateo.delgado@example.invalid`) intentionally use `.invalid` TLDs per `AGENTS.md` Rule 6 (synthetic data only).

---

## Before & After Visual Archive

Saved in `docs/reports/review/` and tracked in Git:
- Landing Page (`1440px`, `768px`, `390px`): `before-01-landing-*.png` vs `after-01-landing-*.png`
- Auth Sign-up (`1440px`, `390px`): `before-02-signup-modal-*.png` vs `after-02-signup-modal-*.png`
- Dashboard Empty State (`1440px`, `390px`): `before-03-dashboard-empty-*.png` vs `after-03-dashboard-empty-*.png`
- Resume Review Split Screen (`1440px`, `768px`, `390px`): `before-04-review-screen-*.png` vs `after-04-review-screen-*.png`
- Portfolio Editor (`1440px`, `768px`, `390px`): `before-05-editor-*.png` vs `after-05-editor-*.png`
- Publish Success Modal (`1440px`): `before-06-publish-success-1440.png` vs `after-06-publish-success-1440.png`
- Templates Studio (`1440px`, `390px`): `before-07-templates-*.png` vs `after-07-templates-*.png`
- Account Settings & Exports (`1440px`, `390px`): `before-08-settings-*.png` vs `after-08-settings-*.png`
- Published Portfolios (`demo`, `priya`, `mateo` in Immersive 3D & Recruiter 2D at `1440px` & `390px`): `before-09-pub-*.png` vs `after-09-pub-*.png`
