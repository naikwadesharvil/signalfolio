# Project: 3D Portfolio Platform

Source of truth: docs/BLUEPRINT.md. Read it in full before planning any task.
If you disagree with it, or it is ambiguous, stop and ask. Do not deviate silently.

## Stack (do not change without written justification in the plan)
- pnpm workspaces monorepo: apps/web, apps/api, packages/schema, packages/renderer,
  packages/scenes, packages/ai, packages/exporters, packages/ui
- React + Vite + TypeScript (strict) + Tailwind (CSS-variable tokens) + Framer Motion
- Three.js via React Three Fiber + drei (procedural scenes in MVP, no model files)
- Hono API; PostgreSQL with Row Level Security; local stack via Docker
- Zod schemas in packages/schema are the single contract for all data

## Rules
1. One vertical slice per task. Small, focused commits.
2. Before writing code, produce an implementation plan (implementation_plan.md).
3. Every task ends with: typecheck, lint, unit tests passing. UI work also needs a
   browser check with a screenshot.
4. No new dependency without a one-line reason in the plan.
5. Never commit secrets. Use .env.example with placeholders. Never call paid APIs in
   tests; use fixtures and mocks.
6. Use synthetic data only. Never put real personal data in fixtures.
7. Performance and accessibility budgets in BLUEPRINT section 12 are failing tests.
8. Published portfolios are pre-rendered static HTML with a lazy 3D layer; the
   editor/dashboard is the SPA. Never mix the two delivery models.
9. Any AI-generated user-facing text must carry provenance (BLUEPRINT section 8).
10. Do not build features marked V2/V3 or "rejected" in BLUEPRINT section 7.
11. Never display "verified" in the product for anything the system does not verify.

## Definition of done
Plan approved; tests added; typecheck/lint/tests green; budgets unchanged or better;
walkthrough lists what changed and what was verified in the browser.
