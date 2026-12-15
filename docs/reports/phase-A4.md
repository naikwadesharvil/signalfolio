# Phase A4 Report — Renderer and Recruiter Mode

## Built
- Implemented static HTML renderer in `packages/renderer`:
  - `renderPortfolioHtml()` emitting semantic, accessible HTML with skip-to-content link, `prefers-reduced-motion`, print CSS, and two coherent modes: light paper Recruiter mode (`#FAFAF7` / `#14161A`, zero required JS) and dark Obsidian Immersive mode with semantic DOM mirror.
  - Strict XSS escaping (`escapeHtml`, `safeJsonForScript`) and URL sanitization (`sanitizeUrl` rejecting `javascript:` and non-HTTP/mailto schemes).
  - SEO metadata (`<title>`, description, Open Graph, Twitter card), Schema.org `ProfilePage` JSON-LD, `renderOgSvg()` (1200×630 Obsidian & Signal SVG card), `renderSitemapXml()`, and `renderRobotsTxt()`.
- Implemented ATS-safe single-column PDF export in `packages/exporters`:
  - `renderAtsResumeHtml()` + `exportResumePdfBuffer()` via serialized Playwright Chromium queue.
  - Exposed `GET /api/career-profile/export/pdf` in `apps/api/src/routes/protected.ts`.
- Implemented static published portfolio serving in `apps/api/src/routes/public-portfolio.ts` for both `http://<subdomain>.localhost` and `/p/<subdomain>` (plus `/og.svg`, `/sitemap.xml`, `/robots.txt`) with strict CSP, `X-Content-Type-Options: nosniff`, and `Referrer-Policy` headers.
- Added Vite dev server subdomain proxy (`apps/web/vite.config.ts`) so `http://demo.localhost:5173` serves the pre-rendered static HTML from `apps/api` without mixing the SPA and static delivery models.

## Verified
- `packages/renderer/src/renderer.test.ts`: verified XSS escaping, `javascript:` URL blocking, JSON-LD, Recruiter mode HTML < 20 KB gzipped, OG SVG, sitemap, and robots.txt.
- `packages/exporters/src/exporters.test.ts`: generated real ATS PDF and verified `unpdf` extracts Jordan Vance, Northwind Telemetry, and TraceLite cleanly.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (13/13), `pnpm build`: all passed.
- Browser verification (`verify-a4.mjs` via Playwright Chromium on `http://demo.localhost:5173`): rendered pre-rendered Recruiter mode portfolio with 0 console/page errors and verified `/p/demo/og.svg` + `/p/demo/sitemap.xml`; inspected `phase-A4-recruiter.png`.

## Issues & Resolutions
- Resolved Vite 6 host rejection for `demo.localhost` by configuring `allowedHosts: true` and a custom `subdomainStaticProxyPlugin` in `apps/web/vite.config.ts`.
- Added inline SVG favicon in `renderPortfolioHtml` and `apps/web/index.html` to eliminate `/favicon.ico` 404 console errors.

## Decisions
- Kept Recruiter mode HTML strictly zero-JS and under ~5 KB gzipped so hiring managers on 4G mobile get instant first paint.
