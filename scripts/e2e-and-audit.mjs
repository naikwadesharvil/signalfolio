import { createRequire } from 'node:module';
import { execSync, spawn } from 'node:child_process';
import path from 'node:path';

const require = createRequire(path.resolve(import.meta.dirname, '../package.json'));
const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');
const lighthouseModule = await import('lighthouse');
const lighthouse = lighthouseModule.default;

const root = path.resolve(import.meta.dirname, '..');
const pathPrefix = `${process.env.LOCALAPPDATA}\\Programs\\nodejs;`;
const env = { ...process.env, PATH: pathPrefix + (process.env.PATH ?? '') };

const api = spawn('pnpm', ['--filter', '@signalfolio/api', 'dev'], { cwd: root, env, shell: true });
const web = spawn('pnpm', ['--filter', '@signalfolio/web', 'dev'], { cwd: root, env, shell: true });

function killTree(pid) {
  if (!pid) return;
  try {
    execSync(`taskkill /pid ${pid} /t /f`, { stdio: 'ignore' });
  } catch {
    // ignore
  }
}

async function waitForHttp(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function checkAxe(page, label) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  return {
    label,
    violations: results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
    })),
  };
}

let exitCode = 0;
try {
  await Promise.all([
    waitForHttp('http://127.0.0.1:3001/api/health'),
    waitForHttp('http://127.0.0.1:5173/'),
  ]);

  const debugPort = 9229;
  const browser = await chromium.launch({
    headless: true,
    args: [`--remote-debugging-port=${debugPort}`],
  });

  const consoleErrors = [];
  const axeReports = [];

  // 1. Axe + Low-quality 3D smoke + Lighthouse on 3 sample portfolios
  const samplePortfolios = [
    { name: 'demo', url: 'http://demo.localhost:5173' },
    { name: 'priya', url: 'http://priya.localhost:5173' },
    { name: 'mateo', url: 'http://mateo.localhost:5173' },
  ];

  const auditCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const auditPage = await auditCtx.newPage();
  auditPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`audit:${msg.text()}`);
  });
  auditPage.on('pageerror', (err) => consoleErrors.push(`audit:${err.message}`));

  // Landing axe
  await auditPage.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
  axeReports.push(await checkAxe(auditPage, 'Landing'));

  // Demo workspace views axe
  await auditPage.getByRole('button', { name: /Demo/i }).first().click();
  await auditPage.waitForSelector('text=Workspace Overview', { timeout: 15000 });
  axeReports.push(await checkAxe(auditPage, 'Workspace: Overview'));

  for (const [navLabel, waitText] of [
    ['Career Profile', 'Career Profile · Resume Studio'],
    ['Templates', '3D Templates & Scene Studio'],
    ['AI Studio', 'Evidence-Bound AI Studio'],
    ['Settings', 'Account & Data Portability'],
  ]) {
    await auditPage.getByRole('button', { name: new RegExp(navLabel, 'i') }).click();
    await auditPage.waitForSelector(`text=${waitText}`, { timeout: 10000 });
    axeReports.push(await checkAxe(auditPage, `Workspace: ${navLabel}`));
  }

  // 3 sample portfolios: Recruiter Axe + Immersive low-quality smoke
  for (const sample of samplePortfolios) {
    await auditPage.goto(`${sample.url}/?mode=recruiter`, { waitUntil: 'networkidle' });
    axeReports.push(await checkAxe(auditPage, `Sample ${sample.name} (Recruiter)`));

    await auditPage.goto(`${sample.url}/?mode=immersive&quality=low`, { waitUntil: 'networkidle' });
    await auditPage.waitForTimeout(800);
    axeReports.push(await checkAxe(auditPage, `Sample ${sample.name} (Immersive Low)`));
  }
  await auditCtx.close();

  // 2. Lighthouse on all 3 sample portfolios (Recruiter mode, mobile Moto G Power / simulated 4G)
  const lighthouseResults = [];
  for (const sample of samplePortfolios) {
    const lhrRun = await lighthouse(`${sample.url}/?mode=recruiter`, {
      port: debugPort,
      output: 'json',
      logLevel: 'error',
      onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
      formFactor: 'mobile',
      screenEmulation: { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75, disabled: false },
    });
    const lhr = lhrRun?.lhr;
    lighthouseResults.push({
      portfolio: sample.name,
      performance: Math.round((lhr?.categories.performance?.score ?? 0) * 100),
      accessibility: Math.round((lhr?.categories.accessibility?.score ?? 0) * 100),
      bestPractices: Math.round((lhr?.categories['best-practices']?.score ?? 0) * 100),
      seo: Math.round((lhr?.categories.seo?.score ?? 0) * 100),
      lcpMs: Math.round(lhr?.audits['largest-contentful-paint']?.numericValue ?? 0),
      cls: Number((lhr?.audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(3)),
      tbtMs: Math.round(lhr?.audits['total-blocking-time']?.numericValue ?? 0),
    });
  }

  // 3. Full User Journey E2E: sign up -> import -> review -> template -> edit -> publish -> share -> exports -> cleanup
  const e2eCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const e2ePage = await e2eCtx.newPage();
  e2ePage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`e2e:${msg.text()}`);
  });
  e2ePage.on('pageerror', (err) => consoleErrors.push(`e2e:${err.message}`));

  const ts = Date.now();
  const testEmail = `e2e-${ts}@example.invalid`;

  // 3a. Register
  await e2ePage.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
  await e2ePage.getByRole('button', { name: /Start free|Sign up|Get started/i }).first().click();
  await e2ePage.waitForSelector('[role="dialog"]', { timeout: 10000 });
  const dialog = e2ePage.locator('[role="dialog"]');
  if (await dialog.getByRole('button', { name: /Sign up|Create account/i }).count()) {
    await dialog.getByRole('button', { name: /Sign up|Create account/i }).first().click().catch(() => {});
  }
  await dialog.locator('input[type="email"]').fill(testEmail);
  await dialog.locator('input[type="password"]').fill('JourneyPass2026!');
  const nameInput = dialog.locator('input[type="text"]').first();
  if (await nameInput.isVisible()) {
    await nameInput.fill('E2E Candidate');
  }
  await dialog.locator('form button[type="submit"]').click();
  await e2ePage.waitForSelector('text=Workspace Overview', { timeout: 15000 });

  // 3b. Import resume -> review -> confirm
  await e2ePage.getByRole('button', { name: /Import Resume/i }).click();
  await e2ePage.waitForSelector('input[type="file"]', { state: 'attached', timeout: 10000 });
  const fixturePath = path.join(root, 'fixtures/resumes/01-fullstack-senior.txt');
  await e2ePage.locator('input[type="file"]').setInputFiles(fixturePath);
  await e2ePage.waitForSelector('button:has-text("Save to Profile only")', { timeout: 30000 });
  await e2ePage.getByRole('button', { name: /Save to Profile only/i }).first().click();
  await e2ePage.waitForSelector('text=Career Profile · Resume Studio', { timeout: 15000 });

  // 3c. Pick template + theme & apply
  await e2ePage.getByRole('button', { name: /Templates/i }).click();
  await e2ePage.waitForSelector('[data-testid="live-template-stage"]', { timeout: 15000 });
  await e2ePage.getByTestId('template-card-path').click();
  await e2ePage.getByTestId('palette-opt-electric-cool').click();
  await e2ePage.getByTestId('apply-template-btn').click();
  await e2ePage.waitForSelector('text=Applied "path"', { timeout: 10000 });

  // 3d. Open Editor -> Edit title -> Publish snapshot -> Create Share Link
  await e2ePage.getByRole('button', { name: /Open editor/i }).click();
  await e2ePage.waitForSelector('button:has-text("Publish snapshot")', { timeout: 15000 });
  await e2ePage.getByRole('button', { name: /^seo$/i }).click();
  await e2ePage.locator('input[placeholder*="Acme"]').fill('Acme E2E Reviewer');
  await e2ePage.getByRole('button', { name: /Create share link/i }).click();
  await e2ePage.waitForSelector('text=Share link created', { timeout: 10000 });
  const shareUrlText = await e2ePage.locator('text=/\\/s\\/[A-Za-z0-9_-]+/').first().innerText().catch(() => '');

  await e2ePage.getByRole('button', { name: /Publish snapshot/i }).click();
  await e2ePage.waitForSelector('role=dialog[name="Pre-publish checklist"]', { timeout: 10000 });
  await e2ePage.getByRole('button', { name: /Publish now|Confirm & publish/i }).click();
  await e2ePage.waitForSelector('text=Live', { timeout: 10000 });
  // Close publish success modal if open
  await e2ePage.keyboard.press('Escape');
  const closeModalBtn = e2ePage.locator('[role="dialog"] button[aria-label*="Close"]').first();
  if (await closeModalBtn.isVisible().catch(() => false)) await closeModalBtn.click();

  // 3e. Visit Share Link URL directly if displayed
  if (shareUrlText) {
    const tokenMatch = shareUrlText.match(/\/s\/[A-Za-z0-9_-]+/);
    if (tokenMatch) {
      const shareCheck = await e2eCtx.newPage();
      const sRes = await shareCheck.goto(`http://localhost:5173${tokenMatch[0]}`, {
        waitUntil: 'networkidle',
      });
      if (!sRes || !sRes.ok()) throw new Error(`Share link failed: ${sRes?.status()}`);
      await shareCheck.close();
    }
  }

  // 3f. Export JSON, ATS PDF, DOCX, Static ZIP
  await e2ePage.getByRole('button', { name: /Back/i }).first().click().catch(async () => {
    await e2ePage.getByRole('button', { name: /Portfolios/i }).first().click();
  });
  await e2ePage.waitForSelector('a[href*="/export/zip"]', { timeout: 10000 });
  const [zipDl] = await Promise.all([
    e2ePage.waitForEvent('download'),
    e2ePage.locator('a[href*="/export/zip"]').first().click(),
  ]);

  await e2ePage.getByRole('button', { name: /Settings/i }).click();
  await e2ePage.waitForSelector('a[download="resume-ats.docx"]', { timeout: 10000 });
  const [docxDl] = await Promise.all([
    e2ePage.waitForEvent('download'),
    e2ePage.locator('a[download="resume-ats.docx"]').click(),
  ]);
  const [pdfDl] = await Promise.all([
    e2ePage.waitForEvent('download'),
    e2ePage.locator('a[download="resume-ats.pdf"]').click(),
  ]);
  const [jsonDl] = await Promise.all([
    e2ePage.waitForEvent('download'),
    e2ePage.locator('a[download="career-profile.json"]').click(),
  ]);

  // 3g. Clean up E2E account
  await e2ePage.getByRole('button', { name: /Delete account/i }).click();
  await e2ePage.getByRole('button', { name: /Confirm permanent deletion/i }).click();
  await e2ePage.waitForSelector('text=Build 3D portfolios', { timeout: 15000 }).catch(() => {});

  await e2eCtx.close();
  await browser.close();

  const totalAxeViolations = axeReports.reduce((s, r) => s + r.violations.length, 0);
  const minPerf = Math.min(...lighthouseResults.map((r) => r.performance));

  console.log(
    JSON.stringify(
      {
        axeSummary: axeReports.map((r) => ({ label: r.label, count: r.violations.length, violations: r.violations })),
        totalAxeViolations,
        lighthouseResults,
        e2eExports: {
          zip: zipDl.suggestedFilename(),
          docx: docxDl.suggestedFilename(),
          pdf: pdfDl.suggestedFilename(),
          json: jsonDl.suggestedFilename(),
        },
        consoleErrors,
      },
      null,
      2,
    ),
  );

  if (totalAxeViolations > 0 || minPerf < 90 || consoleErrors.length > 0) {
    exitCode = 1;
  }
} catch (err) {
  console.error('E2E AUDIT ERROR:', err);
  exitCode = 1;
} finally {
  killTree(api.pid);
  killTree(web.pid);
  process.exit(exitCode);
}
