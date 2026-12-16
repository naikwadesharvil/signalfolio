# End-to-End Resume-to-Portfolio Flow Report

## 1. Continuous Wizard Flow

Uploading a resume and receiving a finished, editable, publishable 3D portfolio is the primary flow across three entry points:

1. **Landing Page Hero Drop Zone** ([LandingPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/LandingPage.tsx)) — Visitors can drop a PDF/DOCX or paste resume text directly from the hero; after free signup or Demo sign-in, the staged resume launches automatically into processing.
2. **Dashboard Overview Empty State** ([OverviewPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/OverviewPage.tsx)) — New accounts without profile entries see the full drop zone and paste-text switcher immediately.
3. **"New portfolio" Sidebar CTA** ([AppShell.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/components/AppShell.tsx)) — Opens the continuous Resume-to-Portfolio Wizard ([ImportPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/ImportPage.tsx)).

### Real Wizard Stages & Refresh Survival

1. **Uploading** — Immediate client and server validation for empty files, `> 10 MB` size limit, unsupported extensions, spoofed magic bytes, password-protected PDFs, corrupt archives, and `> 15`-page PDFs, each paired with an actionable next step. Raw uploads are purged immediately after parsing by default.
2. **Reading** — Coordinate-aware PDF layout reconstruction (`unpdf` / `pdfjs-dist` horizontal gutter & column de-interleaving + multi-page header/footer deduplication) and DOCX table/list HTML extraction (`mammoth`). Scanned/image-only PDFs trigger clear recovery UI offering optional 100% local offline OCR (`tesseract.js` + `@tesseract.js-data/eng`), pasted text, or manual profile entry.
3. **Understanding** — Hybrid deterministic extraction (Unicode-safe names, emails, international phones, URLs, `@handle` GitHub/LinkedIn links, icon bullets, pipe tables, multi-format date ranges, headingless fallback) plus section-chunked enrichment via local Ollama (`llama3.2`) or Mock fallback with Zod repair/retry and prompt-injection isolation.
4. **Checking & Split-View Review** — Original extracted text on the left with span `<mark>` highlighting; editable fields on the right with low-confidence flags (`< 75%` or missing required values left empty rather than guessed), inline edit, add, remove, and keyboard-accessible reorder controls. Nothing writes to Career Profile until confirmed.
5. **Building & Live Editor** — Automatic role detection (`detectCandidateRole` -> `developer` to `Constellation`, `designer` to `Gallery`, `student` / `career_changer` to `Path`), grounded section copy generation with `ClaimRecord` provenance, and direct handoff into [EditorPage.tsx](file:///c:/Users/sharv/3D%20website/apps/web/src/pages/EditorPage.tsx) live preview.
6. **One-Click Publish & Success Modal** — Pre-publish checklist gate followed by live portfolio URL, real offline-generated scannable QR code (`qrcode`), **"Copy recruiter link"**, **"Copy 3D link"**, and **ATS PDF** download.

All in-flight processing stages (`GET /api/import/active`, `GET /api/import/:id/status`) and unsaved Review edits persist across browser refreshes and closed tabs; **Cancel** (`POST /api/import/:id/cancel`) aborts jobs cleanly and removes temporary files.

---

## 2. Parsing Accuracy & Known Weaknesses

Full per-fixture breakdown lives in [docs/reports/import-accuracy.md](import-accuracy.md).

- **Baseline parser across 25 synthetic resumes:** `239 / 250` checks (**95.6%**). Initial gaps: stripped non-ASCII names/diacritics, missed headingless structures, parsed pipe-table headers as experience entries, missed asymmetric sidebar headers, and missed `@handle` / `/in/...` contact labels.
- **Upgraded Hybrid Pipeline across 25 synthetic resumes + scanned PDF fixture:** `250 / 250` checks (**100.0%**).

### Honest Known Weaknesses
- **Tightly merged PDF columns without whitespace gaps:** PDF exporters that flatten unrelated columns with `<= 2` spaces and matching vertical baselines can still interleave lines; Review highlights let users fix those rows before saving.
- **Handwritten or degraded image scans:** Offline `tesseract.js` (`@tesseract.js-data/eng`) targets crisp printed scans; low-contrast or handwritten scans gracefully prompt manual entry or paste-text.
- **Completely unanchored dates on a separate line:** If an employment date sits several lines away from its role/company without clear delimiters, it stays blank and flagged in Review instead of guessing dates.

---

## 3. Verified Quality & End-to-End Checks

- `pnpm typecheck` & `pnpm lint`: 0 errors across all 8 built workspace packages.
- `pnpm test`: 25 test files, 45 tests passed (`apps/api/src/import/extract.test.ts`, `apps/api/src/import.test.ts`, `packages/ai/src/eval.test.ts` included).
- `pnpm build` & `pnpm check:budgets`: Passed (`web_initial_js_gz_kb: 171.61 <= 200`, `scene_bundle_gz_kb: 399.75 <= 500`, `0` model files).
- `node scripts/verify-resume-wizard.mjs`: End-to-end Playwright test passing (Landing wrong/empty file checks -> Signup -> Dashboard empty dropzone -> corrupt PDF -> `26-scanned-empty.pdf` -> Paste & Discard -> Reload-during-processing recovery -> Review edit/add/reorder + 0 Axe violations -> Auto-build Gallery -> Publish checklist -> Success QR + Copy recruiter link + ATS PDF download).
- `node scripts/e2e-and-audit.mjs`: Passed with `0` WCAG 2 AA Axe violations across all 12 audited surfaces and Lighthouse `100/100/100/100` on `demo`, `priya`, and `mateo`.
