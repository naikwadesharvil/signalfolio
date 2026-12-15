# Phase A7 Report — Evidence-Bound AI

## Built
- Implemented grounded AI assist tools in `packages/ai/src/assist.ts`:
  - `improveBullet()`: strengthens weak verbs while checking every numeric metric against the supplied source corpus (`verifyClaimGrounding()`) so ungrounded numbers are automatically flagged `unsupported`.
  - `getGapQuestions()` & `draftFromGapAnswers()`: asks 3 targeted questions (goal, role, outcome) and builds project copy strictly from user answers.
  - `draftRepoCaseStudy()`: structures engineering case studies grounded in repository README highlights and metadata.
- Implemented AI API & quota/cost tracking in `apps/api/src/ai/routes.ts`:
  - `GET /api/ai/status`, `POST /api/ai/improve`, `POST /api/ai/ask-questions`, `POST /api/ai/case-study`, `POST /api/ai/accept`.
  - Per-user monthly quotas (Free: 25/mo -> HTTP `429 quota_exceeded`, Pro: 250/mo) and `ai_runs` token/cost logging without storing raw prompts.
- Added inline **AI Diff** (before/after + source span + Accept/Reject) and **Ask me 3 questions** gap filler in `apps/web/src/pages/CareerProfilePage.tsx`, plus a **Claims** Inspector tab in `apps/web/src/pages/EditorPage.tsx` that blocks publishing on `unsupported` claims until confirmed or removed.

## Verified
- `packages/ai/src/assist.test.ts`: verified verb strengthening, numeric hallucination detection (`350%`, `99` flagged `unsupported`), and grounded gap/case-study drafts.
- `apps/api/src/ai.test.ts`: verified `ai_runs` cost logging, `429 quota_exceeded` enforcement at 25 calls on free plan, and publish gate blocking `unsupported` claims until confirmed.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (21/21), `pnpm build`: all passed.
- Browser verification (`verify-a7.mjs` via Playwright Chromium): triggered bullet improvement in Career Profile, accepted diff (`AI-accepted` chip), tested Claims Inspector + Publish in Editor with 0 console/page errors; inspected `phase-A7-ai-diff.png`.

## Issues & Resolutions
- Fixed trailing `\b` regex in `verifyClaimGrounding` (`/\b\d+(?:\.\d+)?(?:[%xkm+]|\b)/gi`) so percentage tokens like `350%` are captured properly.

## Decisions
- All AI runs default to `MockAiProvider` when Ollama is offline/unreachable and `HOSTED_AI_API_KEY` is unset, ensuring zero external cost in tests and demos while keeping `OllamaAiProvider` ready to activate automatically when reachable.
