# Phase B1 Report — Path and Gallery 3D Templates

## Built
- Implemented two additional procedural 3D templates in `packages/scenes`:
  - **Path** (`PathScene.tsx` + `computePathLayout`): renders experience and projects chronologically along a `CatmullRomCurve3` + `TubeGeometry` route with obsidian milestone pillars and glowing beacons.
  - **Gallery** (`GalleryScene.tsx` + `computeGalleryLayout`): renders projects as framed matte-obsidian exhibition monoliths on an architectural grid floor with signal light plinths scaled by impact.
- Integrated `PathScene` and `GalleryScene` into `PortfolioStage.tsx` with shared quality tiers, FPS watchdog, `prefers-reduced-motion`, WebGL ErrorBoundary fallback, and keyboard-accessible DOM mirror toolbars.

## Verified
- `packages/scenes/src/scenes.test.ts`: verified deterministic layouts and triangle/particle budgets (`<= 40,000` tris, `<= 5,000` particles) for all 3 templates (`constellation`, `path`, `gallery`) plus `sf-scene.js` gzipped bundle size (**399.3 KB**, under 500 KB budget).
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` (24/24): all passed.
- Browser verification (`verify-b1.mjs` via Playwright Chromium with WebGL): verified `http://priya.localhost:5173/?mode=immersive` (Path) and `http://mateo.localhost:5173/?mode=immersive` (Gallery) hydrated cleanly, landmark/room selection updated status pills, 0 console/page errors; inspected `phase-B1-path.png` and `phase-B1-gallery.png`.

## Issues & Resolutions
- None.

## Decisions
- Shared `OrbitControls`, instanced background starfield, and FPS watchdog across all 3 procedural scenes so adding `Path` and `Gallery` increased `sf-scene.js` by only 1.5 KB gzipped.
