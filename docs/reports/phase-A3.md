# Phase A3 Report — Import Pipeline

## Built
- Implemented AI provider abstraction in `packages/ai/src/provider.ts`: `MockAiProvider` (deterministic local default), `OllamaAiProvider` (activates only when reachable at `OLLAMA_BASE_URL`), and `HostedAiProvider` (remains disabled without `HOSTED_AI_API_KEY`).
- Implemented schema-validated structured resume parser in `packages/ai/src/resume-parser.ts` supporting single-column and two-column layouts, source spans, field confidence, deterministic skill-to-evidence linking, and prompt-injection neutralization.
- Implemented secure local upload & text extraction in `apps/api/src/import/`:
  - Magic-byte checks (`%PDF-`, `PK\x03\x04`, UTF-8 text), 10 MB / 15-page caps, SHA-256 deduplication in `source_documents`.
  - PDF extraction via `unpdf`, DOCX extraction via `mammoth`, and scanned-PDF detection (`422 scanned_pdf` with manual-entry fallback).
  - Confirmation endpoint (`POST /api/import/:id/confirm`) that merges reviewed profile, records `'import'` revision, and purges raw upload from `StorageAdapter`.
  - Read-only GitHub repository importer (`POST /api/import/github`) that degrades cleanly to deterministic mock repos when offline or without an OAuth token.
- Built `ImportPage` (`apps/web/src/pages/ImportPage.tsx`) featuring drag-and-drop upload, multi-step progress indicator, scanned-PDF fallback, split-view Review screen with live source-span highlighting, and GitHub import preview/merge.

## Verified
- `packages/ai/src/eval.test.ts`: **100.0% (70/70)** field accuracy across all 10 synthetic resume fixtures (`fixtures/resumes/01..10`) plus prompt-injection safety test.
- `apps/api/src/import.test.ts`: magic-byte rejection, scanned-PDF detection, no-mutation-before-confirm, cross-user confirm isolation (`404`), raw file deletion after confirm, and GitHub mock import.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (11/11), `pnpm build`: all passed.
- Browser check (`verify-a3.mjs` via Playwright Chromium): uploaded synthetic resume, verified split-view Review screen with highlighted source span, confirmed merge into Career Profile with toast feedback and 0 console/page errors; inspected `phase-A3-review.png`.

## Issues & Resolutions
- Added `zod` to `packages/ai/package.json` dependencies so workspace typecheck resolves cleanly.
- Simplified `unpdf` return type handling in `apps/api/src/import/extract.ts`.

## Decisions
- Used `unpdf` + `mammoth` for local-first extraction before structuring so raw resume bytes never leave the local machine without explicit user opt-in.
- Enforced immediate deletion of raw uploaded resume files in `StorageAdapter` once the user confirms the import review.
