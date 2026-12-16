# Role-Based Access Control & Admin Operations Report

## Overview

SignalFolio enforces server-side role-based access control (**User** vs **Admin**) and account status controls (`active` vs `suspended`) across all API endpoints and application views, backed by an append-only `audit_log`.

---

## 1. Role & Status Model

| Field | Values | Default | Enforcement |
| --- | --- | --- | --- |
| `profiles.role` | `'user'` \| `'admin'` | `'user'` | Verified server-side via `requireAdmin(c)` on all `/api/admin/*` routes (`401` logged-out, `403` non-admin). Public signup always creates `'user'`. |
| `profiles.status` | `'active'` \| `'suspended'` | `'active'` | `suspended` blocks `/api/auth/login` (`403`), blocks all `requireAuth` routes (AI, publishing, editing), revokes active sessions, unpublishes all owned portfolios (`status: 'draft', currentSnapshotId: null`), and hides public snapshots/share links (`404`). |
| `profiles.email_confirmed_at` | `TIMESTAMPTZ \| NULL` | `NULL` | Updated via local confirmation stub (`/api/auth/request-email-confirm-stub` -> dev console link -> `/api/auth/confirm-email-stub`). Never labeled `"verified"`. |

---

## 2. How to Create an Admin

Admins are **never** created via `/api/auth/register`. Create or promote an admin exclusively via CLI or database seed:

- **Default Seeded Local Admin:**
  - **Email:** `admin@signalfolio.local`
  - **Password:** `AdminPass2026!`
  - Seeded idempotently during `pnpm db:seed` (and first API startup via `ensureSeeded`).
- **Admin CLI (`pnpm admin:create`):**
  ```bash
  pnpm admin:create <email> [--password <password>] [--name "<Display Name>"]
  ```
  - If `<email>` does not exist, creates the user, Career Profile shell, and `role: 'admin'` profile.
  - If `<email>` already exists, promotes that account to `role: 'admin'`, `status: 'active'` (and updates password if `--password` is supplied).

---

## 3. Privacy & Anti-Impersonation Guarantees

1. **No User Impersonation:** There is no impersonation token, session swap, or admin-as-user mode anywhere in the API or SPA.
2. **Metadata-Only Admin User Lookup (`GET /api/admin/users`):** Returns account metadata (`email`, `name`, `handle`, `plan`, `role`, `status`, signup date, portfolio counts, AI run counts) and excludes `careerProfiles`, uploaded `sourceDocuments`, and portfolio draft content.
3. **Public-First Report Moderation (`GET /api/admin/reports`):**
   - Visitors submit abuse reports (`spam`, `impersonation`, `offensive`, `other`) via the `"Report this portfolio"` control on any published portfolio (`POST /api/public/reports`).
   - Admins review reported portfolios via their public snapshot URL only (`/p/:subdomain`).
   - Viewing private draft or Career Profile data requires explicitly clicking **"Open private content"** (`POST /api/admin/reports/:id/open-private`), which writes an immutable `admin.report.open_private` event to `audit_log` and displays an explicit audit warning banner.
4. **Forced Unpublish Accountability:** Unpublishing via `POST /api/admin/portfolios/:id/unpublish` requires a moderation reason (`>= 3` chars) recorded in both `audit_log` and `portfolios.unpublish_reason`, surfaced to the owner in Overview and Portfolios views.
5. **Demo Login & Rate Limiting:**
   - One-click Demo sign-in (`POST /api/auth/demo`) is disabled unless `NODE_ENV !== 'production'` and `ALLOW_DEMO_LOGIN === 'true'`.
   - Rate limiters protect `/api/auth/login`, `/api/auth/register`, `/api/auth/demo`, `/api/auth/forgot-password`, `/api/auth/reset-password`, `/api/public/reports`, and all `/api/admin/*` endpoints.

---

## 4. Admin Console Screenshots (`docs/reports/admin/`)

- [Overview (`admin-overview.png`)](admin/admin-overview.png) — User/portfolio/report KPIs, 7-day Signups & AI runs chart, Top Error Types.
- [Users (`admin-users.png`)](admin/admin-users.png) — Searchable metadata-only table, plan/status filters, metadata detail drawer, Suspend / Reactivate / Plan controls.
- [Portfolios (`admin-portfolios.png`)](admin/admin-portfolios.png) — Published/draft filter and Unpublish with required moderation reason.
- [Reports (`admin-reports.png`)](admin/admin-reports.png) — Moderation queue with public snapshot view, explicit audit-logged `"Open private content"` warning gate, and Dismiss / Action & Unpublish resolution.
- [AI & System (`admin-system.png`)](admin/admin-system.png) — Active AI provider health, Free/Pro monthly quota limits, local queue status, recent failures, and feature switches (signups, AI, 3D templates).
- [Audit Log (`admin-audit.png`)](admin/admin-audit.png) — Searchable read-only ledger of user and admin actions.

---

## 5. Verified Checks

- **`pnpm typecheck` & `pnpm lint`:** Passed across all workspace packages with 0 errors.
- **`pnpm test`:** 24 test files, 41 tests passed — including `apps/api/src/rbac.test.ts` (all 13 `/api/admin/*` endpoints rejecting anonymous `401`, normal user `403`, and suspended `403`; suspend/reactivate + auto-unpublish; required unpublish reason + owner display; public report -> explicit audit-logged `open-private` -> resolution; `NODE_ENV=production` / `ALLOW_DEMO_LOGIN=false` demo login block; password reset & email confirmation stubs).
- **`pnpm build` & `pnpm check:budgets`:** Passed (`web_initial_js_gz_kb: 166.59 <= 200`, `scene_bundle_gz_kb: 399.75 <= 500`, `0` model files).
- **Playwright Admin Audit (`node scripts/verify-admin.mjs`):** `0` WCAG 2 AA Axe violations across logged-out `/admin` 404, normal-user `/admin` 404 (`0` `/api/admin` requests), public `"Report this portfolio"` submission, and all 6 `/admin` tabs.
- **Full E2E, Axe & Lighthouse (`node scripts/e2e-and-audit.mjs`):** `0` Axe violations across all 12 audited pages/portfolios, `0` console errors, Lighthouse `100/100/100/100` on `demo`, `priya`, and `mateo`.

