# ADR-002: Monorepo Tooling, Delivery Split, and Node/pnpm Toolchain

- **Date:** 2026-12-15
- **Status:** Accepted

## Context
BLUEPRINT sections 10.1 and 10.2 require strict separation between the interactive SPA (`apps/web`) and pre-rendered static HTML published portfolios (`packages/renderer` served via `apps/api`), plus shared contracts in `packages/schema`.

## Decision
1. Organize as a pnpm workspace monorepo with `apps/{web,api}` and `packages/{schema,renderer,scenes,ai,exporters,ui}`.
2. Use Vite + React 19 + TypeScript strict + Tailwind CSS v4 (`@tailwindcss/vite`) with CSS-variable design tokens ("Obsidian and Signal").
3. Serve published portfolios from `apps/api` as pre-rendered static HTML (supporting `http://<subdomain>.localhost:<port>` and `/p/<subdomain>`) with `apps/web` Vite dev server proxying subdomain/API traffic during local dev so the two delivery models never mix.

## Consequences
- Published pages ship minimal HTML/CSS and lazy-load the 3D bundle only when device/motion capabilities allow.
- Shared Zod schemas in `packages/schema` act as the single contract across all layers.
