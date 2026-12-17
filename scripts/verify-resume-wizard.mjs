import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const root = path.resolve(import.meta.dirname, '..');
const webUrl = 'http://localhost:5173';
const outDir = path.join(root, 'docs', 'reports', 'polish');

async function checkAxe(page, label) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  if (results.violations.length > 0) {
    throw new Error(
      `Axe violations on ${label}: ${JSON.stringify(
        results.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
      )}`,
    );
  }
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();

  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  // 1. Landing Page drop zone & instant client validation checks
  await page.goto(webUrl, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Drop your resume (PDF or DOCX)', { timeout: 10000 });
  await page.waitForSelector('text=Raw file deleted after parsing by default', { timeout: 5000 });

  // Wrong file extension check
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from([137, 80, 78, 71]),
  });
  await page.waitForSelector('text=Unsupported file type', { timeout: 5000 });

  // Empty 0-byte file check
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'empty.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(0),
  });
  await page.waitForSelector('text=is empty (0 bytes)', { timeout: 5000 });

  // 2. Sign up fresh user -> lands on Dashboard Empty State drop zone
  const testEmail = `wizard-${Date.now()}@example.invalid`;
  await page.getByRole('button', { name: /Upload your resume, free/i }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type="text"]').first().fill('Wizard Test Candidate');
  await dialog.locator('input[type="email"]').fill(testEmail);
  await dialog.locator('input[type="password"]').fill('WizardPass2026!');
  await dialog.locator('form button[type="submit"]').click();
  await page.waitForSelector('text=Drop your resume to build your Career Profile', {
    timeout: 15000,
  });

  // 3. Edge cases: spoofed PDF magic bytes + scanned empty PDF + cancel flow
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'corrupt.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('NOT_A_REAL_PDF_FILE'),
  });
  await page.waitForSelector('text=File contents do not match declared PDF format', { timeout: 10000 });

  // Upload scanned empty PDF -> Scanned recovery UI appears
  const scannedPdfPath = path.join(root, 'fixtures', 'resumes', '26-scanned-empty.pdf');
  await page.locator('input[type="file"]').first().setInputFiles(scannedPdfPath);
  await page.waitForSelector('text=Scanned / image-only PDF detected', { timeout: 15000 });
  await page.getByRole('button', { name: /Upload another file or paste text/i }).click();

  // Test Paste text -> Cancel / Discard flow
  await page.getByRole('button', { name: /Paste text/i }).click();
  await page.locator('textarea').fill(
    'AVERY KIM\navery@example.invalid\nEXPERIENCE\nEngineer, Acme Co (2023 - Present)\n- Built web apps.\nSKILLS\nTypeScript, React, Node.js',
  );
  await page.getByRole('button', { name: /Parse resume text/i }).click();
  await page.waitForSelector('[data-testid="wizard-review"]', { timeout: 15000 });
  await page.getByRole('button', { name: /^Discard$/i }).click();
  await page.waitForSelector('text=Drop your resume (PDF or DOCX)', { timeout: 10000 });

  // 4. Test Upload -> Page Refresh mid-processing / review recovery
  const designerFixturePath = path.join(root, 'fixtures', 'resumes', '03-product-designer.txt');
  await page.locator('input[type="file"]').first().setInputFiles(designerFixturePath);
  // Wait briefly during Reading/Understanding or Review, then refresh the page!
  await page.waitForSelector('[data-testid="wizard-progress"], [data-testid="wizard-review"]', {
    timeout: 15000,
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="wizard-review"]', { timeout: 25000 });
  await page.screenshot({ path: path.join(outDir, 'wizard-review.png'), fullPage: true });
  await checkAxe(page, 'wizard-review');

  // 5. Interactive Review: verify role-based template recommendation + edit + reorder + add
  await page.waitForSelector('text=Auto template: cinematic', { timeout: 5000 });
  await page.getByRole('button', { name: /Add project/i }).click();
  await page.getByRole('button', { name: /Move experience 2 up/i }).click();

  // 6. Confirm & Auto-Build -> opens Editor directly with live preview & gallery selected
  await page.getByRole('button', { name: /Confirm & Build Portfolio/i }).click();
  await page.waitForSelector('button:has-text("Publish snapshot")', { timeout: 20000 });
  await page.screenshot({ path: path.join(outDir, 'wizard-editor.png'), fullPage: true });

  // 7. One-click Publish -> Pre-publish checklist -> Publish Success (Link + QR + Copy + ATS PDF)
  await page.getByRole('button', { name: /Publish snapshot/i }).click();
  await page.waitForSelector('role=dialog[name="Pre-publish checklist"]', { timeout: 10000 });
  await page.getByRole('button', { name: /Publish now|Confirm & publish/i }).click();
  await page.waitForSelector('text=Your portfolio is live.', { timeout: 15000 });
  await page.waitForSelector('img[alt="QR code for published portfolio"]', { timeout: 10000 });
  await checkAxe(page, 'wizard-publish-success');
  await page.screenshot({ path: path.join(outDir, 'wizard-publish-success.png'), fullPage: true });

  await page.getByRole('button', { name: /Copy recruiter link/i }).click();
  const [pdfDl] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('a[download="resume-ats.pdf"]').click(),
  ]);

  await page.getByRole('button', { name: /Close publish dialog/i }).click();

  // Clean up synthetic test account
  await page.getByRole('button', { name: /Settings/i }).click();
  await page.getByRole('button', { name: /Delete account/i }).click();
  await page.getByRole('button', { name: /Confirm permanent deletion/i }).click();
  await page.waitForSelector('text=Build 3D portfolios', { timeout: 15000 }).catch(() => {});

  await ctx.close();
  await browser.close();

  console.log(
    JSON.stringify(
      {
        ok: true,
        downloadedPdf: pdfDl.suggestedFilename(),
        consoleErrors,
      },
      null,
      2,
    ),
  );
}

await main().catch((err) => {
  console.error('verify:wizard failed:', err);
  process.exit(1);
});
