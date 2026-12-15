# Phase A8 Report — Publish and Share

## Built
- Implemented subdomain claiming & reserved-word protection (`PUT /api/portfolios/:id/subdomain`), pre-publish deterministic checklist (`GET /api/portfolios/:id/prepublish`), and hashed Share Links CRUD (`GET/POST /api/portfolios/:id/share-links`, `POST /api/share-links/:id/revoke`) in `apps/api/src/routes/share-links.ts`.
- Added public Share Link serving (`GET/POST /s/:token`) in `apps/api/src/routes/public-portfolio.ts` supporting `recruiter` / `immersive` modes, expiration checks (`410`), revocation (`410`), and password-protected link unlocking (`scrypt` verification).
- Enhanced `apps/web/src/pages/EditorPage.tsx` with:
  - Pre-publish Checklist modal (blocking publish if unconfirmed claims or invalid URLs exist).
  - Confetti-free Publish Success modal featuring live URL, deterministic inline SVG QR code, "Copy recruiter link", and "Copy 3D link".
  - Subdomain claiming and Share Links manager inside the `SEO` Inspector tab.

## Verified
- `apps/api/src/share.test.ts`: verified reserved subdomain rejection (`400`), pre-publish checklist, hashed share link creation, password protection (`200` gate -> `401` wrong password -> `200` correct password), and revocation (`410`).
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (22/22), `pnpm build`: all passed.
- Browser verification (`verify-a8.mjs` via Playwright Chromium): ran Pre-publish check -> Confirm & publish -> verified Publish Success modal with QR SVG -> created Share Link in SEO tab with 0 console/page errors; inspected `phase-A8-publish-success.png`.

## Issues & Resolutions
- Fixed Vite dev proxy prefix matching (`'/s/'`, `'/p/'`, `'/sf-scene/'`, `'/api/'` instead of `'/s'`) in `apps/web/vite.config.ts` so `/src/main.tsx` is not intercepted by the `/s` share-link proxy.

## Decisions
- Share link tokens (`sf_...`) are returned once on creation and stored only as SHA-256 hashes (`tokenHash`) in `share_links`, matching BLUEPRINT section 12.3.
