# Resume Import Accuracy Report

Evaluated across **25 synthetic resume fixtures** covering single-column, two-column, sidebar rail, tables, icon bullets, minimal-experience students, career changers, 3-page resumes with headers/footers, non-English UTF-8 characters, headingless resumes, DOCX formatting, embedded handles, prompt injection, and sparse missing fields.

## Score Progression

| Run | Passed Checks | Total Checks | Field Accuracy | Key Changes |
| --- | --- | --- | --- | --- |
| Baseline (pre-wizard heuristic parser) | 239 | 250 | 95.6% | Initial parser; stripped non-ASCII chars, missed headingless, table headers, left-sidebar, and @handle links |
| Hybrid Pipeline Final | 250 | 250 | 100.0% | Unicode name preservation, column/sidebar de-interleaving, header/footer stripping, pipe table parser, icon bullets, headingless fallback, @handle link extractor, zero-invention empty flags |

## Per-Fixture Breakdown

| Fixture | Score | Extracted Name | Exp / Proj / Edu / Skills | Failures |
| --- | --- | --- | --- | --- |
| 01-fullstack-senior.txt | 10/10 | JORDAN VANCE | 2 / 1 / 1 / 9 | None |
| 02-student-cs.txt | 10/10 | PRIYA NARAYANAN | 2 / 2 / 1 / 8 | None |
| 03-product-designer.txt | 10/10 | MATEO DELGADO | 2 / 2 / 1 / 7 | None |
| 04-systems-sre.txt | 10/10 | HANNAH LINDQVIST | 2 / 2 / 1 / 8 | None |
| 05-frontend-twocol.txt | 10/10 | DEVON BROOKS | 2 / 1 / 1 / 9 | None |
| 06-ml-engineer.txt | 10/10 | LINNEA SATO | 2 / 1 / 1 / 8 | None |
| 07-data-analytics.txt | 10/10 | KWAME MENSAH | 2 / 1 / 1 / 7 | None |
| 08-ux-researcher.txt | 10/10 | CLARA MOREAU | 2 / 1 / 1 / 6 | None |
| 09-security-engineer.txt | 10/10 | RAVI KRISHNAN | 2 / 1 / 1 / 7 | None |
| 10-career-switcher.txt | 10/10 | AVERY KIM | 1 / 2 / 2 / 8 | None |
| 11-sidebar-left-rail.txt | 10/10 | NOAH VANDERBILT | 2 / 1 / 1 / 11 | None |
| 12-table-grid-resume.txt | 10/10 | AMARA OKAFOR | 2 / 1 / 1 / 7 | None |
| 13-designer-icons-bullets.txt | 10/10 | ZOE TAKAHASHI | 2 / 2 / 1 / 7 | None |
| 14-student-minimal-exp.txt | 10/10 | SAMIR PATEL | 0 / 2 / 1 / 7 | None |
| 15-career-changer-nurse-to-eng.txt | 10/10 | ELENA ALVAREZ | 1 / 2 / 2 / 7 | None |
| 16-long-three-page-staff.txt | 10/10 | DR. MARCUS CHEN-OKAFOR | 4 / 4 / 2 / 9 | None |
| 17-non-english-spanish-accents.txt | 10/10 | José Ángel García-Márquez | 2 / 1 / 1 / 7 | None |
| 18-non-english-cjk-nordic.txt | 10/10 | Søren Østergaard (박민재 · Renée Müller-Weiß) | 1 / 1 / 1 / 7 | None |
| 19-headingless-minimalist.txt | 10/10 | LILA BENNETT | 2 / 2 / 1 / 7 | None |
| 20-docx-plain-export.txt | 10/10 | NORA HENDRICKS | 2 / 1 / 1 / 7 | None |
| 21-embedded-urls-handles.txt | 10/10 | TARIQ HADDAD | 1 / 1 / 1 / 6 | None |
| 22-freelance-consultant.txt | 10/10 | MAYA KORHONEN | 2 / 1 / 1 / 7 | None |
| 23-hardware-robotics-phd.txt | 10/10 | KENJI MORITA | 1 / 2 / 3 / 7 | None |
| 24-prompt-injection-tricky.txt | 10/10 | DAVID OSEI | 1 / 1 / 1 / 6 | None |
| 25-sparse-missing-fields.txt | 10/10 | ALEXANDRA MERCER | 1 / 0 / 0 / 3 | None |

## Honest Remaining Weaknesses

- **Noisy PDF extraction without layout breaks:** If an external PDF tool merges unrelated columns into one line with single spaces (`<= 2` spaces), deterministic column splitting cannot separate them; local Ollama chunked enrichment helps summarize basics/skills, and the interactive Review split view flags low-confidence fields for quick manual adjustment.
- **Scanned PDFs without crisp printed type:** Local `tesseract.js` OCR works cleanly offline on clear high-DPI bitmap scans (`@tesseract.js-data/eng`), while handwritten, heavily skewed, or multi-column scanned images still fall back cleanly to the manual Career Profile flow.
- **Complex nested multi-line job dates:** Roles whose dates sit on a completely separate unlinked line below the company title still rely on user verification in the Review step rather than guessing dates.
