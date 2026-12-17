# ADR-003: Cinematic Template Self-Hosted Fonts, Lenis/GSAP Lazy Runtime, and WebGL2 Portrait Points

- **Date:** 2026-12-17
- **Status:** Accepted

## Context
The new "Cinematic" flagship template requires:
1. Self-hosted WOFF2 typography under open licenses (display grotesque pairs, italic serif accent, geometric sans body) working strictly under `font-src 'self'` CSP and in offline static-site ZIP exports.
2. Smooth scrolling and scroll-triggered reveals via Lenis + GSAP ScrollTrigger while preserving `BLUEPRINT.md` section 12 budgets:
   - `web_initial_js_gz_kb <= 200 KB` (SPA editor/dashboard)
   - Published page pre-3D/pre-enhancement JS budget `<= 100 KB` gzipped
   - `scene_bundle_gz_kb <= 500 KB` (`packages/scenes/dist-bundle/sf-scene.js`)
   - Zero JS / Lighthouse 90+ in Recruiter mode
3. A 30k-desktop / 8-12k-mobile WebGL2 `Points` portrait particle renderer + static halftone WebP fallback + lazy zero-dependency Breakout game.

## Decisions

### 1. Self-Hosted Subset WOFF2 Fonts
Add open-licensed `@fontsource` Latin WOFF2 font packages:
- `@fontsource/syne` (SIL OFL 1.1) — Display heavy wide grotesque (default pair with `@fontsource/plus-jakarta-sans` + `@fontsource/instrument-serif` italic)
- `@fontsource/bricolage-grotesque` (SIL OFL 1.1) — Optional Display pair 2
- `@fontsource/space-grotesk` (SIL OFL 1.1) — Optional Display pair 3 (paired with already-installed `@fontsource/inter`)
- `@fontsource/plus-jakarta-sans` (SIL OFL 1.1) — Clean geometric body sans (15-17px, line-height 1.65)
Subset Latin WOFF2 files are copied at build/package time into `packages/renderer/assets/fonts/` and served from `/sf-fonts/*` on `apps/api` and packaged under `sf-fonts/` inside static-site ZIP exports (`packages/exporters`) so zero external requests occur.

### 2. Smooth Scroll & Animation (`lenis` + `gsap`)
- **Packages justified:** `lenis` (`^1.2`, MIT license, ~5 KB gz) and `gsap` (`^3.13`, Standard GSAP No-Charge License including ScrollTrigger, ~27 KB gz).
- **Bundle isolation:** `lenis` and `gsap` are imported ONLY inside the dedicated Cinematic runtime bundle (`packages/scenes/dist-bundle/sf-cinematic.js`), loaded `defer` after first paint on published `templateKey === 'cinematic'` Immersive pages (and inside Editor/Templates preview iframes). They are never pulled into `apps/web`'s initial `index-*.js` entry bundle or Recruiter mode HTML.

### 3. Particle Pipeline, Portrait Encoding & Lazy Game Chunk
- **Portrait encoding:** Uploaded user photos are processed strictly client-side in an HTML5 canvas (inherently stripping all EXIF metadata), cropped around user-picked `(focusX, focusY)`, greyscaled, and encoded into a compact base64 `Uint8Array` of normalized `[x, y, luminance]` bytes (up to 7,500 anchor samples, ~10-20 KB gz) plus a static monochrome halftone `.webp` data URL fallback.
- **WebGL2 Points Shader (`packages/scenes`):** Rendered via pure raw WebGL2 (`gl.POINTS` + GLSL instanced/jittered particle buffer expanding anchors to 30k desktop / 10k mobile points), adding < 5 KB gz to `sf-scene.js` so `sf-scene.js` remains well under the 500 KB budget while supporting live preview inside `PortfolioStage`.
- **Breakout Game (`sf-game.js`):** Pure TypeScript + HTML5 2D Canvas with built-in `5x7` bitmap font renderer (zero third-party libraries), dynamically imported in a separate lazy chunk (~4 KB gz) on demand.

## Consequences
- `web_initial_js_gz_kb` remains under 200 KB gz, `sf-scene.js` remains under 500 KB gz, pre-JS published Cinematic HTML stays under 40 KB gz, and Recruiter mode stays near 0 KB JS.
- Published Cinematic portfolios work completely offline inside exported static-site ZIPs and degrade cleanly when JS, WebGL, or motion are disabled.
