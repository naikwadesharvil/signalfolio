# Phase B12 Report — Polish, Performance Budgets, Accessibility & Full E2E

## Built
- **Bundle-Size & Asset Gates (`scripts/check-budgets.mjs`, `package.json`, `.github/workflows/ci.yml`)**:
  - Added `pnpm check:budgets` verifying `apps/web` initial JS `< 200 KB` gzipped, standalone 3D bundle `packages/scenes/dist-bundle/sf-scene.js` `< 500 KB` gzipped, and `0` external `.glb`/`.gltf`/`.obj`/`.fbx` model assets.
  - Added `packages/renderer/src/renderer.test.ts` budget check across all 3 templates (`constellation`, `path`, `gallery`) asserting `< 25 KB` gzipped Recruiter HTML and `< 2 KB` inline JS.
- **Automated Accessibility + Lighthouse + Full-Journey E2E (`scripts/e2e-and-audit.mjs`, `lighthouse` devDependency)**:
  - Runs `@axe-core/playwright` (`wcag2a`, `wcag2aa`) across Landing, Overview, Career Profile, Templates, AI Studio, Settings, and all 3 seeded sample portfolios (`demo`, `priya`, `mateo`) in both Recruiter mode and `?mode=immersive&quality=low`.
  - Runs Lighthouse Mobile simulated-4G audits across `demo.localhost`, `priya.localhost`, and `mateo.localhost`.
  - Runs the full Playwright E2E user journey: registration -> resume upload -> split-view review & confirm -> template picker & theme apply -> editor share link & publish -> public `/s/:token` visit -> Static ZIP / DOCX / ATS PDF / JSON Resume exports -> account cleanup.

## Verified Numbers
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (23 files, 37 tests), `pnpm build`: all passed.
- `pnpm check:budgets`:
  - `web_initial_js_gz_kb`: **162.34 KB** (budget `<= 200 KB`)
  - `scene_bundle_gz_kb`: **399.29 KB** (budget `<= 500 KB`)
  - `procedural_only_0_model_files`: **0**
- `@axe-core/playwright` (`scripts/e2e-and-audit.mjs`): **0 violations** across all 12 audited views/modes.
- Lighthouse (Mobile simulated-4G, Recruiter mode):
  - `demo.localhost`: **100** Perf / **100** A11y / **100** Best Practices / **100** SEO · LCP **827 ms** · CLS **0** · TBT **0 ms**
  - `priya.localhost`: **100** Perf / **100** A11y / **100** Best Practices / **100** SEO · LCP **670 ms** · CLS **0** · TBT **0 ms**
  - `mateo.localhost`: **100** Perf / **100** A11y / **100** Best Practices / **100** SEO · LCP **670 ms** · CLS **0** · TBT **0 ms**
- Full E2E Journey exports verified: `e2e-candidate-nhci-static-site.zip`, `resume-ats.docx`, `resume-ats.pdf`, `career-profile.json`; **0 console/page errors**.

## Issues & Decisions
- Attached Lighthouse CLI directly to Playwright Chromium's `--remote-debugging-port` so no separate system Chrome installation was required on Windows.
