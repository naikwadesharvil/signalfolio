# Phase A9 Report — Landing Page and Onboarding

## Built
- Built the complete Obsidian & Signal Landing Page (`apps/web/src/pages/LandingPage.tsx`) following BLUEPRINT section 4:
  - Scroll-reactive sticky navigation (`Templates`, `How it works`, `Pricing`, `Docs & FAQ`, `Sign in`, `Build my portfolio`).
  - 5/12 + 7/12 Hero with lazy-loaded 3D Constellation (`React.lazy`) and live **Recruiter view (2D) ⇄ Explore in 3D** toggle.
  - All 12 BLUEPRINT sections: Hero, Trust strip (genuinely supported formats, zero fake logos), Resume-to-Portfolio interactive step viewer (`Raw`, `Structured`, `Spatial`), Recruiter Mode comparison, Evidence-Bound AI hover-traceable source-span demo, Template Gallery linking to seeded live examples (`demo`, `priya`, `mateo`), 3-step *Import → Review → Publish*, interactive *For you* audience tabs (`Students`, `Developers`, `Designers`, `Job seekers`), *Own your work* portability promise, Pricing table, accessible FAQ accordion, and Footer.
- Built `AuthModal` (`apps/web/src/components/AuthModal.tsx`) with 2-tap onboarding role intake (`Developer`, `Student`, `Designer`, `Job seeker`), email sign-in/sign-up, one-click Demo workspace login, and graceful GitHub status.
- Code-split `PortfolioStage` and `EditorPage` via `React.lazy` in `apps/web/src/App.tsx`, keeping the initial main JS bundle at **153.36 KB gzipped**.

## Verified
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (22/22), `pnpm build`: all passed.
- Browser verification (`verify-a9.mjs` via Playwright Chromium on desktop `1400×900` and mobile `390×844`): verified 3D Hero canvas rendering, Hero `Recruiter view (2D)` toggle, *For you* tab switching, mobile responsive layout, `AuthModal` intake role selector, and Demo login with 0 console/page errors; inspected `phase-A9-landing-desktop.png` and `phase-A9-landing-mobile.png`.

## Issues & Resolutions
- Fixed `AuthModal` `mode` state not syncing when `initialMode` changed while mounted by adding a `useEffect` reset on `open`.

## Decisions
- Lazy-loaded `@signalfolio/scenes` and `EditorPage` via `React.lazy` so visitors on the landing page only download the 3D WebGL chunk asynchronously after first paint.
