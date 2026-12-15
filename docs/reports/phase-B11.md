# Phase B11 Report — Local Stubs: Pro Billing & Custom Domains

## Built
- **`apps/api/src/routes/billing-domains.ts` + `app.ts`**:
  - Added `/api/billing/status` and `/api/billing/checkout-stub` updating `profiles.plan` and `subscriptions` locally (with optional `simulateFailure: true` -> `402` testing path).
  - Added `/api/domains`, `/api/domains/:id/check-stub`, and `DELETE /api/domains/:id` storing custom hostname CNAME/TXT instructions and running a simulated DNS check (`status: 'stub_passed'` / `'pending'`, never `"verified"`).
- **Pro Tier Plan Gating (`apps/api/src/routes/protected.ts` & `billing-domains.ts`)**:
  - Enforced Free tier limits (`max 2 portfolios`, `constellation` & `path` only; `gallery` template & custom domain stubs require `'pro'`, returning `403 pro_plan_required` with upgrade guidance).
- **`apps/web/src/components/BillingDomainsPanel.tsx` + `SecondaryPages.tsx` + `App.tsx`**:
  - Built clearly-marked `LOCAL STUBS` UI in Settings for plan switching (`Free` / `Pro ($0)` / `Simulate card decline`) and custom domain DNS stub workflows (`Stub check passed (simulated DNS)`, strictly zero occurrences of the word `"verified"`).

## Verified
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (23 files, 37 tests — including `apps/api/src/billing-domains.test.ts`), and `pnpm build` passed.
- Browser check (`verify-b11.mjs`): added `jordan-vance.example.invalid`, ran simulated DNS check, confirmed `hasVerifiedWord: false`, cleaned up stub domain, 0 console/page errors; inspected `phase-B11-stubs.png`.

## Issues & Decisions
- Adjusted helper copy inside `BillingDomainsPanel.tsx` so `"verified"` never appears anywhere in the custom-domain UI (strict compliance with `AGENTS.md` Rule 11).
