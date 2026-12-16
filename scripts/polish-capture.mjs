import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(path.resolve(import.meta.dirname, '../package.json'));
const { chromium } = require('playwright');

const phaseArg = process.argv.find((a) => a.startsWith('--phase='))?.split('=')[1] ?? 'before';
const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'docs/reports/polish', phaseArg);
await fs.mkdir(outDir, { recursive: true });

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '768', width: 768, height: 1024 },
  { name: '390', width: 390, height: 844 },
];

const report = [];

const browser = await chromium.launch({ headless: true });

try {
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    async function snap(slug, fn) {
      await fn();
      await page.waitForTimeout(450);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflowPx: document.documentElement.scrollWidth - window.innerWidth,
      }));
      const file = `${slug}-${vp.name}.png`;
      await page.screenshot({ path: path.join(outDir, file), fullPage: false });
      report.push({ viewport: vp.width, slug, file, ...metrics, errors: [...errors] });
      errors.length = 0;
    }

    // 1. Landing & Sign-in
    await snap('01-landing', async () => {
      await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
    });

    await snap('02-signin', async () => {
      await page.getByRole('button', { name: /Sign in/i }).first().click();
      await page.waitForSelector('[role="dialog"]', { timeout: 10000 });
    });

    // Demo login
    await page.getByRole('button', { name: /Continue with Demo account/i }).click();
    await page.waitForSelector('text=Workspace Overview', { timeout: 15000 });

    // 2. Dashboard + Health Score
    await snap('03-dashboard', async () => {
      await page.waitForSelector('[data-testid="health-score-badge"]', { timeout: 15000 });
    });

    await snap('04-health-score', async () => {
      await page.getByTestId('health-score-badge').scrollIntoViewIfNeeded();
    });

    // 3. Career Profile
    await snap('05-career-profile', async () => {
      await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: /Career Profile|Profile/i }).first().click();
      await page.waitForSelector('text=Career Profile · Resume Studio', { timeout: 10000 });
    });

    // 4. Import + Split-view Review (run on 1440px and also check responsive 768/390)
    await snap('06-import-review', async () => {
      if (vp.width < 768) {
        await page.getByRole('button', { name: /Import/i }).last().click();
      } else {
        await page.getByRole('button', { name: /Import Resume/i }).first().click();
      }
      await page.waitForSelector('input[type="file"]', { state: 'attached', timeout: 10000 });
      await page
        .locator('input[type="file"]')
        .setInputFiles(path.join(root, 'fixtures/resumes/02-student-cs.txt'));
      await page.waitForSelector('button:has-text("Confirm")', { timeout: 25000 });
    });

    // 5. Template Picker
    await snap('07-templates', async () => {
      if (vp.width < 768) {
        await page.getByRole('button', { name: /3D|Templates/i }).last().click();
      } else {
        await page.getByRole('button', { name: /Templates/i }).first().click();
      }
      await page.waitForSelector('[data-testid="live-template-stage"]', { timeout: 15000 });
      await page.waitForTimeout(600);
    });

    // 6. Editor
    await snap('08-editor', async () => {
      await page.getByRole('button', { name: /Open editor/i }).first().click();
      await page.waitForSelector('button:has-text("Publish snapshot")', { timeout: 15000 });
    });

    // 7. Analytics & Settings/Exports
    await snap('09-analytics', async () => {
      await page.keyboard.press('Control+k');
      await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
      await page.locator('[role="dialog"] button:has-text("Analytics")').first().click();
      await page.waitForSelector('main h1', { timeout: 10000 });
      await page.waitForTimeout(500);
    });

    await snap('10-exports-settings', async () => {
      await page.keyboard.press('Control+k');
      await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
      await page.locator('[role="dialog"] button:has-text("Account & export settings")').first().click();
      await page.waitForSelector('main h1:has-text("Account & Data Portability")', { timeout: 10000 });
    });

    // 8. Published 3D Portfolios in Immersive + Recruiter modes
    for (const sub of ['demo', 'priya', 'mateo']) {
      await snap(`11-pub-${sub}-immersive`, async () => {
        await page.goto(`http://${sub}.localhost:5173/?mode=immersive`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(900);
      });
      await snap(`12-pub-${sub}-recruiter`, async () => {
        await page.goto(`http://${sub}.localhost:5173/?mode=recruiter`, { waitUntil: 'networkidle' });
      });
    }

    await ctx.close();
  }
} finally {
  await browser.close();
}

await fs.writeFile(path.join(outDir, 'metrics.json'), JSON.stringify(report, null, 2));
const overflows = report.filter((r) => r.overflowPx > 0);
console.log(
  JSON.stringify(
    {
      phase: phaseArg,
      totalShots: report.length,
      overflowCount: overflows.length,
      overflows: overflows.map((o) => ({ viewport: o.viewport, slug: o.slug, overflowPx: o.overflowPx })),
    },
    null,
    2,
  ),
);
