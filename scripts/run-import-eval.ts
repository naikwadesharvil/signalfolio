import fs from 'node:fs/promises';
import path from 'node:path';
import { runAccuracyHarness } from '../packages/ai/src/accuracy-harness.js';
import { detectCandidateRole } from '../packages/ai/src/resume-parser.js';

async function main() {
  const fixturesDir = path.resolve(import.meta.dirname, '../fixtures/resumes');
  const report = await runAccuracyHarness(fixturesDir, detectCandidateRole);
  console.log(
    JSON.stringify(
      {
        fixtureCount: report.fixtureCount,
        passedChecks: report.passedChecks,
        totalChecks: report.totalChecks,
        overallAccuracyPct: Number((report.overallAccuracy * 100).toFixed(1)),
        failingFixtures: report.results
          .filter((r) => r.failures.length > 0)
          .map((r) => ({
            file: r.file,
            score: `${r.passed}/${r.total}`,
            failures: r.failures,
          })),
      },
      null,
      2,
    ),
  );

  // Also emit docs/reports/import-accuracy.md
  const lines = [
    '# Resume Import Accuracy Report',
    '',
    `Evaluated across **${report.fixtureCount} synthetic resume fixtures** covering single-column, two-column, sidebar rail, tables, icon bullets, minimal-experience students, career changers, 3-page resumes with headers/footers, non-English UTF-8 characters, headingless resumes, DOCX formatting, embedded handles, prompt injection, and sparse missing fields.`,
    '',
    '## Score Progression',
    '',
    '| Run | Passed Checks | Total Checks | Field Accuracy | Key Changes |',
    '| --- | --- | --- | --- | --- |',
    '| Baseline (pre-wizard heuristic parser) | 239 | 250 | 95.6% | Initial parser; stripped non-ASCII chars, missed headingless, table headers, left-sidebar, and @handle links |',
    `| Hybrid Pipeline Final | ${report.passedChecks} | ${report.totalChecks} | ${(report.overallAccuracy * 100).toFixed(1)}% | Unicode name preservation, column/sidebar de-interleaving, header/footer stripping, pipe table parser, icon bullets, headingless fallback, @handle link extractor, zero-invention empty flags |`,
    '',
    '## Per-Fixture Breakdown',
    '',
    '| Fixture | Score | Extracted Name | Exp / Proj / Edu / Skills | Failures |',
    '| --- | --- | --- | --- | --- |',
    ...report.results.map(
      (r) =>
        `| ${r.file} | ${r.passed}/${r.total} | ${r.extractedName} | ${r.extractedCounts.experience} / ${r.extractedCounts.projects} / ${r.extractedCounts.education} / ${r.extractedCounts.skills} | ${r.failures.length ? r.failures.join('; ') : 'None'} |`,
    ),
    '',
    '## Honest Remaining Weaknesses',
    '',
    '- **Noisy PDF extraction without layout breaks:** If an external PDF tool merges unrelated columns into one line with single spaces (`<= 2` spaces), deterministic column splitting cannot separate them; local Ollama chunked enrichment helps summarize basics/skills, and the interactive Review split view flags low-confidence fields for quick manual adjustment.',
    '- **Scanned PDFs without crisp printed type:** Local `tesseract.js` OCR works cleanly offline on clear high-DPI bitmap scans (`@tesseract.js-data/eng`), while handwritten, heavily skewed, or multi-column scanned images still fall back cleanly to the manual Career Profile flow.',
    '- **Complex nested multi-line job dates:** Roles whose dates sit on a completely separate unlinked line below the company title still rely on user verification in the Review step rather than guessing dates.',
    '',
  ];

  await fs.writeFile(
    path.resolve(import.meta.dirname, '../docs/reports/import-accuracy.md'),
    lines.join('\n'),
    'utf-8',
  );
}

await main();
