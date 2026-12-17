import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(path.resolve(import.meta.dirname, '../package.json'));
const { chromium } = require('playwright');

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'docs/reports/live-worlds');
const tag = process.argv[2] || 'v1';

const WORLDS = [
  { key: 'galaxy', label: 'Skill Galaxy' },
  { key: 'journey', label: 'Career Journey' },
  { key: 'hall', label: 'Achievement Hall' },
  { key: 'campus', label: 'Campus' },
  { key: 'hub', label: 'Hub Portals' },
];

const WIDTHS = [360, 768, 1440, 1920];
const TIERS = ['low', 'medium', 'high'];

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  const consoleErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => consoleErrors.push(e.message));

  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    await fetch('/api/auth/demo', { method: 'POST', credentials: 'include' });
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('text=Workspace Overview', { timeout: 15000 });
  await page.getByRole('button', { name: /Templates/i }).first().click();
  await page.waitForSelector('button:has-text("Live World")', { timeout: 15000 });
  await page.getByRole('button', { name: 'Live World', exact: true }).click();
  await page.waitForSelector('[data-testid="live-world-stage"]', { timeout: 15000 });

  for (const w of WORLDS) {
    await page.getByRole('button', { name: w.label, exact: true }).click();
    await page.waitForTimeout(850);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await page.waitForTimeout(300);
      await page.locator('[data-testid="live-world-stage"]').screenshot({
        path: path.join(outDir, `${tag}-world-${w.key}-${width}.png`),
      });
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    for (const tier of TIERS) {
      await page.getByLabel('World quality tier').selectOption(tier);
      await page.waitForTimeout(350);
      if (tier === 'low' || (w.key === 'hall' && tier === 'high')) {
        await page.locator('[data-testid="live-world-stage"]').screenshot({
          path: path.join(outDir, `${tag}-world-${w.key}-tier-${tier}.png`),
        });
      }
    }
    await page.getByLabel('World quality tier').selectOption('auto');
  }

  await browser.close();
  console.log(JSON.stringify({ ok: consoleErrors.length === 0, tag, consoleErrors }, null, 2));
  if (consoleErrors.length > 0) process.exit(1);
}

await main();
