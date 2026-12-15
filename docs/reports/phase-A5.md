# Phase A5 Report — 3D Constellation

## Built
- Built procedural **Constellation** 3D scene in `packages/scenes`:
  - `layout.ts`: deterministic data-driven layout placing skill stars scaled by evidence count (`evidenceIds.length`), matte obsidian project polyhedra, and connecting filaments (`BufferGeometry` `LineSegments`).
  - `ConstellationScene.tsx`: React Three Fiber scene with instanced starfield (`InstancedMesh`, 120–1,100 particles), hover/click lighting of connected nodes, `OrbitControls` (`guided` auto-rotate, `orbit`, `fixed`), and FPS watchdog auto-downgrading quality when rolling FPS drops below 40 for 2 seconds.
  - `quality.ts`: `detect-gpu` initial tiering (`high` / `medium` / `low`), `prefers-reduced-motion` listener (`frameloop="demand"` and static pose), and WebGL availability guard.
  - `PortfolioStage.tsx`: resilient WebGL ErrorBoundary + fallback UI, quality tier switcher (`Auto / High / Medium / Low`), active node inspection pill, and keyboard-accessible toolbar synced with the semantic DOM mirror.
  - `hydrate.tsx` + `vite.bundle.config.ts`: standalone lazy hydration bundle (`dist-bundle/sf-scene.js`) mounted via `requestIdleCallback` after first paint.
- Served `/sf-scene/sf-scene.js` in `apps/api/src/routes/public-portfolio.ts` for Immersive mode static HTML pages.

## Verified
- `packages/scenes/src/scenes.test.ts`: verified deterministic layout, triangle/particle counts (`<= 40,000` tris and `<= 5,000` particles across all tiers), and standalone bundle size (**397.8 KB gzipped**, well under the 500 KB budget).
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` (15/15): all passed.
- Browser verification (`verify-a5.mjs` via Playwright Chromium with WebGL): opened `http://demo.localhost:5173`, switched to Immersive mode, verified lazy WebGL `<canvas>` hydration, selected `★ TypeScript` star via toolbar (confirming status pill), switched quality tier to `low`, 0 console/page errors; inspected `phase-A5-constellation.png`.

## Issues & Resolutions
- Kept `PortfolioStage` HUD/toolbar layout styles self-contained with inline styles so the standalone static HTML portfolio page renders identically without requiring Tailwind CSS on published sites.
- Imported `OrbitControls` directly from `three/examples/jsm/controls/OrbitControls.js` to avoid unnecessary bundle bloat and keep `sf-scene.js` at 397.8 KB gzipped.

## Decisions
- Pre-rendered Immersive HTML renders `#sf-scene-data` + semantic DOM mirror immediately on load and defers loading `/sf-scene/sf-scene.js` until after `load` + `requestIdleCallback`.
