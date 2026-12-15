# Phase A2 Report — App Shell and Career Profile

## Built
- Built `@signalfolio/ui` primitives: `CommandPalette` (`Ctrl+K` / `⌘K` with fuzzy search & keyboard navigation), `ToastProvider` / `useToast`, `Skeleton`, `EmptyState`, `ErrorState`, and `SourceChip` (`Imported`, `Typed`, `GitHub`, `AI-accepted`, `AI-unconfirmed`, `Journal`).
- Self-hosted `@fontsource/inter`, `@fontsource/jetbrains-mono`, and `@fontsource/instrument-serif` in `apps/web` and wired Tailwind v4 `@source` scanning across workspace packages.
- Built `AppShell` (`apps/web/src/components/AppShell.tsx`) with 240px collapsible sidebar, 5-item mobile bottom tab bar, top bar with Command Palette trigger, `G + key` keyboard shortcuts, and Framer Motion page transitions respecting `prefers-reduced-motion`.
- Implemented `OverviewPage` (`apps/web/src/pages/OverviewPage.tsx`) backed by `GET /api/overview` (dynamic next-step CTA, portfolio cards, deterministic completeness gaps, *Ready for recruiters* checklist, empty/loading/error states).
- Implemented `CareerProfilePage` ("Resume Studio", `apps/web/src/pages/CareerProfilePage.tsx`) with 3-pane layout (section nav, structured CRUD editors with source chips, live paper-style ATS resume preview), revision history & 1-click restore (`POST /api/career-profile/revisions/:id/restore`), and JSON Resume export (`GET /api/career-profile/export/json`).

## Verified
- `pnpm typecheck`, `pnpm lint`, `pnpm build`: passed cleanly across all packages.
- `pnpm test`: 7/7 tests passed (`apps/api/src/profile.test.ts` verifies CareerProfile updates, revision restore, and valid JSON Resume export).
- Browser verification (`verify-a2.mjs` via Playwright Chromium): verified Demo login, Overview dashboard, `Ctrl+K` Command Palette navigation to Career Profile · Resume Studio, live ATS preview, and saving changes with toast feedback (0 console/page errors; inspected `phase-A2-overview.png` and `phase-A2-studio.png`).

## Issues & Resolutions
- Discovered Tailwind v4 did not scan `packages/ui/src` by default, causing modal/floating utility classes to be omitted; fixed by adding `@source "../../../packages/ui/src";` and `@source "../../../packages/scenes/src";` in `apps/web/src/index.css`.

## Decisions
- Used `@fontsource/inter` + `@fontsource/jetbrains-mono` + `@fontsource/instrument-serif` for guaranteed offline/static self-hosted typography with `font-display: swap`.
