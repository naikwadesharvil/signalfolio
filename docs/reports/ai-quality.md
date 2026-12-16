# AI Quality & Local Ollama Evaluation Report (`llama3.2`)

## Summary

Ollama (`llama3.2:latest`, 3.2B Q4_K_M at `http://127.0.0.1:11434`) is now the default active AI provider whenever reachable (`SIGNALFOLIO_AI_MODE=auto`), automatically falling back to `MockAiProvider` (`Demo AI (mock)`) when offline, unreachable, or during deterministic unit tests (`VITEST=true`).

- **UI Visibility:** Workspace header badge (`AppShell`) and AI Studio display **`Local AI: llama3.2`** (emerald dot) when connected, or **`Demo AI (mock)`** when offline.
- **Reliability Upgrades (`packages/ai/src/provider.ts`):**
  - Enforced `format: 'json'`, `temperature: 0.1`, markdown fence stripping (`stripJsonFences`), `22s` request timeout (`AbortSignal.timeout`), and automatic **schema-error repair retries** (feeding Zod validation errors back on attempt 1 before falling back).
  - Client UI calls use `25s–30s` `AbortSignal.timeout` guards with explicit loading text, timeout error notices, and fallback toasts.
  - Strict evidence grounding (`verifyClaimGrounding`) runs on all model outputs; `improveBullet` retries once if `llama3.2` introduces numbers absent from the input, and `tailorProfileForJob` filters out any non-existent IDs while strictly reordering only existing profile entries.

---

## Live Fixture Benchmark (`scripts/benchmark-ollama.mjs` on `llama3.2`)

Executed directly against `http://127.0.0.1:11434` (`llama3.2`) across the synthetic fixtures in `fixtures/resumes/`:

| Feature | Sample Size | Pass Rate | Fallbacks Triggered | Avg Latency | Min–Max Latency |
| --- | --- | --- | --- | --- | --- |
| **Resume Parsing (`parseResumeWithAi`)** | 10 fixtures | **10 / 10 (100%)** | 0 | **7,586 ms** | 5,922–13,059 ms |
| **Bullet Improvement (`improveBullet`)** | 10 bullets | **10 / 10 (100%)** | 0 | **5,894 ms** | 3,418–11,105 ms |
| **Ask-Me-Three-Questions (`draftFromGapAnswers`)** | 5 projects | **5 / 5 (100%)** | 0 | **3,890 ms** | 3,585–4,188 ms |
| **Repo-to-Case-Study (`draftRepoCaseStudy`)** | 5 repos | **5 / 5 (100%)** | 0 | **3,707 ms** | 2,809–4,610 ms |
| **Job-Tailored Views (`tailorProfileForJob`)** | 5 roles/JDs | **5 / 5 (100%)** | 0 | **7,179 ms** | 5,233–8,000 ms |
| **Portfolio Critic (`critiquePortfolio`)** | 5 portfolios | **5 / 5 (100%)** | 0 | **4,576 ms** | 4,030–5,282 ms |

---

## Observed Strengths & Weaknesses of `llama3.2` (3.2B)

### Strengths
1. **100% JSON Schema Compliance:** With `format: 'json'`, explicit key examples, `temperature: 0.1`, and the 1-retry Zod validation feedback loop, all 40 live calls returned valid schema-conforming JSON with zero deterministic fallbacks.
2. **Evidence Grounding:** Combining `llama3.2` with `verifyClaimGrounding` and strict ID whitelisting in `tailorProfileForJob` kept invented metrics/entities at `0` across all evaluated outputs.
3. **Speed on Short Tasks:** Gap-filler drafts (`~3.9s`), repo case studies (`~3.7s`), and portfolio critiques (`~4.6s`) feel interactive locally with zero API cost.

### Known Weaknesses of the 3.2B Model
1. **Repetitive Opening Phrasing:** Across bullet rewrites (`02`, `03`, `04`, `06`, `07`), `llama3.2` frequently defaults to `"Designed and implemented..."` when upgrading already-strong verbs like `"Built"` or `"Architected"`. Users can inspect the before/after diff before accepting.
2. **Occasional Numeric Omission on Long Bullets:** On `10-career-switcher.txt`, the rewrite omitted `"150+"` while retaining `"AP CS pass rate"` (latency `10.6s`, vs `~3.4–6.5s` on single-clause bullets). Our diff view makes dropped metrics easy to catch before saving.
3. **Tailoring & Parsing Latency (~7–13s):** Ranking multi-project arrays and enriching long resumes takes `7–13s` locally on CPU/4-bit quantization (`01-fullstack-senior.txt` took `13,059 ms`). Adding `22–30s` timeouts and explicit loading indicators prevents premature aborts while keeping the UI responsive.
4. **Prompt Injection Hygiene:** Small models can be distracted by adversarial strings inside resumes; keeping deterministic line-span extraction (`parseResumeText`) as the structural anchor and running `INJECTION_PATTERNS` checks ensures untrusted directives are flagged and isolated.
