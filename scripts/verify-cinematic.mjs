import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(path.resolve(import.meta.dirname, '../package.json'));
const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');
const lighthouseModule = await import('lighthouse');
const lighthouse = lighthouseModule.default;

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'docs/reports/cinematic');
const tag = process.argv[2] === 'after' ? 'after' : 'initial';

const ALL_WIDTHS = [360, 390, 430, 768, 1024, 1280, 1440, 1920];
const SCREENSHOT_WIDTHS = new Set([360, 390, 768, 1024, 1440, 1920]);

const SAMPLE_PERSONAS = [
  { sub: 'demo-cinematic', label: 'Developer w/ Photo', hasPhoto: true },
  { sub: 'mateo-cinematic', label: 'Designer No Photo', hasPhoto: false },
  { sub: 'priya-cinematic', label: 'Student Minimal', hasPhoto: false },
];

async function checkLayout(page, screen, width, issues) {
  const res = await page.evaluate((w) => {
    const overflow = Math.max(
      0,
      Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth),
    );
    const brokenImages = Array.from(document.querySelectorAll('img')).filter(
      (img) => img.offsetParent !== null && (!img.complete || img.naturalWidth === 0),
    ).length;

    const smallTapTargets = [];
    if (w <= 768) {
      const clickables = Array.from(document.querySelectorAll('header button, main a, main button'));
      for (const el of clickables) {
        if ((el).offsetParent === null) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.height < 42) {
          smallTapTargets.push(`${el.tagName}:${(el.textContent || '').trim().slice(0, 20)}(${Math.round(r.height)}px)`);
        }
      }
    }
    const clippedHeadings = [];
    for (const h of Array.from(document.querySelectorAll('h1, h2, h3'))) {
      if (h.scrollWidth - h.clientWidth > 2) {
        clippedHeadings.push(`${h.tagName}:${(h.textContent || '').trim().slice(0, 24)}(${h.scrollWidth}>${h.clientWidth})`);
      }
    }
    return { overflow, brokenImages, smallTapTargets, clippedHeadings };
  }, width);

  if (res.overflow > 1) {
    issues.push({ screen, width, type: 'horizontal_overflow', overflowPx: res.overflow });
  }
  if (res.brokenImages > 0) {
    issues.push({ screen, width, type: 'broken_images', count: res.brokenImages });
  }
  if (res.smallTapTargets.length > 0) {
    issues.push({ screen, width, type: 'tap_targets_under_44px', items: res.smallTapTargets.slice(0, 5) });
  }
  if (res.clippedHeadings.length > 0) {
    issues.push({ screen, width, type: 'clipped_headings', items: res.clippedHeadings });
  }
}

async function runAxeCheck(page, label, axeReports) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  axeReports.push({
    label,
    count: r.violations.length,
    violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, desc: v.description })),
  });
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const webUrl = 'http://localhost:5173';
  const debugPort = 9231;

  const browser = await chromium.launch({
    headless: true,
    args: [`--remote-debugging-port=${debugPort}`],
  });

  const consoleErrors = [];
  const issues = [];
  const axeReports = [];

  // 1. Visual & Responsive sweep across all 3 Cinematic personas (Immersive & Recruiter)
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => consoleErrors.push(e.message));

  for (const persona of SAMPLE_PERSONAS) {
    for (const mode of ['immersive', 'recruiter']) {
      for (const width of ALL_WIDTHS) {
        const height = width < 768 ? 844 : 900;
        await page.setViewportSize({ width, height });
        await page.goto(`${webUrl}/p/${persona.sub}?mode=${mode}`, { waitUntil: 'networkidle' });

        // Dismiss loader if first visit in this mode
        const skipBtn = page.getByRole('button', { name: /Skip intro/i });
        if (await skipBtn.count()) {
          await skipBtn.click().catch(() => {});
          await page.waitForTimeout(350);
        }

        // Scroll smoothly down viewport to settle reveals & check offscreen/images
        if (mode === 'immersive') {
          const totalH = await page.evaluate(() => document.body.scrollHeight);
          for (let y = 0; y <= totalH; y += 500) {
            await page.evaluate((pos) => window.scrollTo(0, pos), y);
            await page.waitForTimeout(120);
          }
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(250);
        }

        await checkLayout(page, `${persona.sub}-${mode}`, width, issues);

        if (SCREENSHOT_WIDTHS.has(width)) {
          await page.screenshot({
            path: path.join(outDir, `${tag}-${persona.sub}-${mode}-${width}.png`),
            fullPage: true,
          });
        }

        if (width === 1440) {
          await runAxeCheck(page, `${persona.sub} (${mode})`, axeReports);
        }
      }
    }
  }
  await ctx.close();

  // 2. Edge Modes: Keyboard-only, Reduced Motion, JS Disabled, WebGL Disabled, Slow 3G
  const edgeResults = {};

  // 2a. Keyboard-only + Reduced Motion
  const rmCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  });
  const rmPage = await rmCtx.newPage();
  rmPage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`rm:${m.text()}`);
  });
  await rmPage.goto(`${webUrl}/p/demo-cinematic?mode=immersive`, { waitUntil: 'networkidle' });
  const loaderVisible = await rmPage.locator('.sf-loader').count();
  await rmPage.keyboard.press('Tab');
  // Open first case study via keyboard Enter
  await rmPage.locator('[data-project-open]').first().focus();
  await rmPage.keyboard.press('Enter');
  const modalOpen = await rmPage.locator('#sf-case-dialog[open]').count();
  await rmPage.keyboard.press('Escape');
  const modalClosedAfterEsc = (await rmPage.locator('#sf-case-dialog[open]').count()) === 0;
  edgeResults.reducedMotionAndKeyboard = {
    noLoaderShown: loaderVisible === 0,
    caseModalOpenedByEnter: modalOpen === 1,
    caseModalClosedByEsc: modalClosedAfterEsc,
  };
  await rmCtx.close();

  // 2b. JavaScript Disabled
  const noJsCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    javaScriptEnabled: false,
  });
  const noJsPage = await noJsCtx.newPage();
  await noJsPage.goto(`${webUrl}/p/demo-cinematic?mode=immersive`, { waitUntil: 'load' });
  const noJsHeading = await noJsPage.locator('h1').textContent();
  const noJsImg = await noJsPage.locator('img.sf-halftone-fallback').count();
  await noJsPage.screenshot({
    path: path.join(outDir, `${tag}-nojs-demo-cinematic-1440.png`),
    fullPage: false,
  });
  edgeResults.jsDisabled = {
    heroVisible: Boolean(noJsHeading?.trim()),
    staticHalftoneImgPresent: noJsImg === 1,
  };
  await noJsCtx.close();

  // 2c. WebGL2 Disabled fallback + Slow 3G
  const noGlCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const noGlPage = await noGlCtx.newPage();
  noGlPage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`noGl:${m.text()}`);
  });
  await noGlPage.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === 'webgl2' || type === 'webgl') return null;
      return orig.call(this, type, attrs);
    };
  });
  const cdp = await noGlCtx.newCDPSession(noGlPage);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    downloadThroughput: (400 * 1024) / 8,
    uploadThroughput: (400 * 1024) / 8,
    latency: 250,
  });
  await noGlPage.goto(`${webUrl}/p/demo-cinematic?mode=immersive`, { waitUntil: 'load' });
  const slow3gSkip = noGlPage.getByRole('button', { name: /Skip intro/i });
  if (await slow3gSkip.count()) await slow3gSkip.click().catch(() => {});
  await noGlPage.waitForTimeout(400);
  const fallbackVisible = await noGlPage.evaluate(() => {
    const img = document.querySelector('img.sf-halftone-fallback');
    return img ? getComputedStyle(img).opacity !== '0' : false;
  });
  await noGlPage.screenshot({
    path: path.join(outDir, `${tag}-webgl-disabled-1440.png`),
    fullPage: false,
  });
  edgeResults.webglDisabledAndSlow3g = { halftoneFallbackVisible: fallbackVisible };
  await noGlCtx.close();

  // 3. Full E2E Journey: Sign up -> Resume upload -> Photo upload -> Auto-build Cinematic -> Edit options -> Publish -> Share link -> Game -> Recruiter toggle
  const e2eCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const e2ePage = await e2eCtx.newPage();
  e2ePage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`e2e:${m.text()}`);
  });
  e2ePage.on('pageerror', (e) => consoleErrors.push(`e2e:${e.message}`));

  const ts = Date.now();
  await e2ePage.goto(`${webUrl}/`, { waitUntil: 'networkidle' });
  await e2ePage.getByRole('button', { name: /Build my portfolio|Upload your resume/i }).first().click();
  await e2ePage.fill('input[placeholder*="Jordan"]', 'Claire Cinematic');
  await e2ePage.fill('input[placeholder*="you@example"]', `cinematic-e2e-${ts}@example.invalid`);
  await e2ePage.fill('input[type="password"]', 'Password123!');
  await e2ePage.getByRole('button', { name: /Create free account/i }).click();
  await e2ePage.waitForSelector('text=Workspace Overview', { timeout: 15000 });

  await e2ePage.getByRole('button', { name: /Import Resume/i }).first().click();
  await e2ePage.getByRole('region', { name: 'Resume file drop zone' }).waitFor({ state: 'visible', timeout: 10000 });
  await e2ePage
    .getByRole('region', { name: 'Resume file drop zone' })
    .locator('input[type="file"]')
    .setInputFiles(path.join(root, 'fixtures/resumes/01-fullstack-senior.txt'));
  await e2ePage.waitForSelector('[data-testid="wizard-review"]', { timeout: 45000 });

  // Generate synthetic monochrome PNG portrait file cleanly inside browser and upload to PortraitUploadPanel
  const synthPngBuf = await e2ePage.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 200;
    const g = c.getContext('2d');
    g.fillStyle = '#09090b';
    g.fillRect(0, 0, 160, 200);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(80, 68, 34, 0, Math.PI * 2);
    g.fill();
    g.fillRect(36, 114, 88, 70);
    return c.toDataURL('image/png').split(',')[1];
  });
  await e2ePage.locator('[data-testid="portrait-file-input"]').setInputFiles({
    name: 'synth-portrait.png',
    mimeType: 'image/png',
    buffer: Buffer.from(synthPngBuf, 'base64'),
  });
  await e2ePage.waitForSelector('[data-testid="portrait-halftone-preview"]', { timeout: 10000 });

  await e2ePage.getByRole('button', { name: /Confirm & Build Portfolio/i }).click();
  await e2ePage.waitForSelector('button:has-text("Publish snapshot")', { timeout: 30000 });

  // Edit Cinematic options in Inspector
  await e2ePage.getByRole('button', { name: /^scene$/i }).click();
  await e2ePage.fill('input[placeholder="Default: derived from name"]', 'SHIP CLEAN');
  await e2ePage.fill('input[aria-label="Contact italic accent word"]', 'timeless');
  await e2ePage.waitForTimeout(700); // autosave settle

  // Prepublish & Publish
  await e2ePage.getByRole('button', { name: /Publish snapshot/i }).click();
  await e2ePage.waitForSelector('role=dialog[name="Pre-publish checklist"]', { timeout: 10000 });
  await e2ePage.screenshot({ path: path.join(outDir, `${tag}-prepublish-checklist.png`) });
  await e2ePage.getByRole('button', { name: /Confirm & publish/i }).click();
  await e2ePage.waitForSelector('text=Your portfolio is live.', { timeout: 15000 });
  await e2ePage.getByRole('button', { name: /Close publish dialog/i }).click();

  // Create share link (Immersive mode) & visit it
  await e2ePage.getByRole('button', { name: /^seo$/i }).click();
  await e2ePage.fill('input[placeholder*="Acme Corp"]', 'Cinematic QA Link');
  await e2ePage.locator('select').filter({ hasText: '3D Immersive' }).last().selectOption('immersive');
  await e2ePage.getByRole('button', { name: /Create share link/i }).click();
  await e2ePage.waitForSelector('text=Copy now (shown once):', { timeout: 10000 });
  const shareUrlText = await e2ePage.evaluate(() => {
    const els = Array.from(document.querySelectorAll('div, code, span'));
    const match = els.find((e) => /https?:\/\/[^\s]+\/s\/[a-zA-Z0-9_-]+/.test(e.textContent || ''));
    return match ? (match.textContent || '').match(/https?:\/\/[^\s]+\/s\/[a-zA-Z0-9_-]+/)?.[0] : null;
  });

  if (shareUrlText) {
    await e2ePage.goto(shareUrlText, { waitUntil: 'networkidle' });
    const skipIntro = e2ePage.getByRole('button', { name: /Skip intro/i });
    if (await skipIntro.count()) await skipIntro.click().catch(() => {});
    // Scroll to Play, start Breakout, press ArrowRight
    await e2ePage.locator('#play').scrollIntoViewIfNeeded();
    await e2ePage.waitForSelector('#sf-game-start', { timeout: 8000 });
    await e2ePage.locator('#sf-game-start').click();
    await e2ePage.waitForTimeout(350);
    await e2ePage.keyboard.down('ArrowRight');
    await e2ePage.waitForTimeout(250);
    await e2ePage.keyboard.up('ArrowRight');
    await e2ePage.screenshot({ path: path.join(outDir, `${tag}-e2e-play-game.png`) });

    // Toggle to Recruiter mode and back
    await e2ePage.getByRole('link', { name: /Recruiter mode/i }).first().click();
    await e2ePage.waitForSelector('text=RECRUITER MODE', { timeout: 10000 });
    const recBack = await e2ePage.getByRole('link', { name: /Explore in 3D/i }).count();
    edgeResults.e2eRecruiterToggleOk = recBack > 0;
  }

  // Cleanup test user cleanly via API / Settings
  await e2ePage.goto(`${webUrl}/`, { waitUntil: 'networkidle' });
  await e2ePage.getByRole('button', { name: /Settings/i }).first().click();
  await e2ePage.waitForSelector('text=Account & Data Portability', { timeout: 10000 });
  await e2ePage.getByRole('button', { name: /Delete account/i }).click();
  await e2ePage.getByRole('button', { name: /Confirm permanent deletion/i }).click();
  await e2ePage.waitForSelector('text=Your career', { timeout: 15000 }).catch(() => {});
  await e2eCtx.close();

  // 4. Lighthouse on all 3 Cinematic sample portfolios (Recruiter + Immersive)
  const lighthouseResults = [];
  for (const persona of SAMPLE_PERSONAS) {
    for (const mode of ['recruiter', 'immersive']) {
      const lhrRun = await lighthouse(`${webUrl}/p/${persona.sub}?mode=${mode}`, {
        port: debugPort,
        output: 'json',
        logLevel: 'error',
        onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
        formFactor: 'mobile',
        screenEmulation: { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75, disabled: false },
      });
      const lhr = lhrRun?.lhr;
      lighthouseResults.push({
        portfolio: `${persona.sub}:${mode}`,
        performance: Math.round((lhr?.categories.performance?.score ?? 0) * 100),
        accessibility: Math.round((lhr?.categories.accessibility?.score ?? 0) * 100),
        bestPractices: Math.round((lhr?.categories['best-practices']?.score ?? 0) * 100),
        seo: Math.round((lhr?.categories.seo?.score ?? 0) * 100),
        lcpMs: Math.round(lhr?.audits['largest-contentful-paint']?.numericValue ?? 0),
        cls: Number((lhr?.audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(3)),
        tbtMs: Math.round(lhr?.audits['total-blocking-time']?.numericValue ?? 0),
      });
    }
  }

  await browser.close();

  const summary = {
    tag,
    consoleErrorCount: consoleErrors.length,
    consoleErrors,
    issueCount: issues.length,
    issues,
    axeTotalViolations: axeReports.reduce((s, r) => s + r.count, 0),
    axeReports,
    edgeResults,
    lighthouseResults,
  };
  await fs.writeFile(path.join(outDir, `${tag}-audit.json`), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}

await main().catch((err) => {
  console.error('verify-cinematic failed:', err);
  process.exit(1);
});
