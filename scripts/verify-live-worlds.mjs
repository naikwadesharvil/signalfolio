import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(path.resolve(import.meta.dirname, '../package.json'));
const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'docs/reports/live-worlds');
const WEB_URL = 'http://localhost:5173';
const API_URL = 'http://localhost:3001';

const PERSONAS = [
  { sub: 'maya-galaxy', world: 'galaxy', label: 'Maya Lin (Student Leader / Galaxy)', expectText: 'ACM Student Chapter President' },
  { sub: 'devon-journey', world: 'journey', label: 'Devon Brooks (Hackathon / Journey)', expectText: 'Endorsed by Hannah Sato' },
  { sub: 'arishta-hall', world: 'hall', label: 'Dr. Arishta Sen (Researcher / Hall)', expectText: 'Deterministic Quantization Bounds' },
  { sub: 'samira-campus', world: 'campus', label: 'Samira Patel (Volunteer / Campus)', expectText: 'Neighborhood STEM Saturday' },
];

async function measureFps(page, durationMs = 1200) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        let frames = 0;
        const start = performance.now();
        function step(now) {
          frames += 1;
          if (now - start >= ms) {
            const elapsedSec = (now - start) / 1000;
            resolve({
              fps: Math.round(frames / elapsedSec),
              avgFrameMs: Number(((now - start) / Math.max(1, frames)).toFixed(2)),
            });
          } else {
            requestAnimationFrame(step);
          }
        }
        requestAnimationFrame(step);
      }),
    durationMs,
  );
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  const consoleErrors = [];
  const attachErrorListener = (page, tag) => {
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(`[${tag}] console.error: ${m.text()}`);
    });
    page.on('pageerror', (e) => {
      consoleErrors.push(`[${tag}] pageerror: ${e.message}`);
    });
  };

  // -------------------------------------------------------------------------
  // 1. Audit 4 seeded persona portfolios (Immersive + World Explorer + Recruiter + Axe + Screenshots)
  // -------------------------------------------------------------------------
  const personaResults = [];
  const axeViolations = [];

  for (const p of PERSONAS) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    attachErrorListener(page, p.sub);

    await page.goto(`${API_URL}/p/${p.sub}`, { waitUntil: 'networkidle' });
    // Ensure interactive #explore loads cleanly when scrolled into view
    const explore = page.locator('#explore');
    if (await explore.count()) {
      await explore.scrollIntoViewIfNeeded();
      await page.waitForSelector('#sf-world-stage canvas', { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(900);
      await explore.screenshot({ path: path.join(outDir, `d9-persona-${p.sub}-explore-1440.png`) });
    }

    const domMirrorText = await page.locator('body').innerText();
    const hasExpected = domMirrorText.toLowerCase().includes(p.expectText.toLowerCase());
    const hasAdminMention = /\b\/admin\b/i.test(await page.content());

    // Keyboard navigation through WorldStage + focus drawer test
    const worldStage = page.locator('#sf-world-stage [tabindex="0"]').first();
    if (await worldStage.count()) {
      await worldStage.focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(250);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(250);
      await page.keyboard.press('Escape');
    }

    const axeImmersive = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    if (axeImmersive.violations.length > 0) {
      axeViolations.push({ target: `p/${p.sub}:immersive`, violations: axeImmersive.violations.map((v) => v.id) });
    }

    // Recruiter parity check
    await page.goto(`${API_URL}/p/${p.sub}?mode=recruiter`, { waitUntil: 'networkidle' });
    const recText = await page.locator('body').innerText();
    const recHasExpected = recText.toLowerCase().includes(p.expectText.toLowerCase());
    const axeRec = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    if (axeRec.violations.length > 0) {
      axeViolations.push({ target: `p/${p.sub}:recruiter`, violations: axeRec.violations.map((v) => v.id) });
    }

    // Reduced motion check
    const rmCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    const rmPage = await rmCtx.newPage();
    attachErrorListener(rmPage, `${p.sub}-rm`);
    await rmPage.goto(`${API_URL}/p/${p.sub}`, { waitUntil: 'networkidle' });
    const rmOk = (await rmPage.locator('body').innerText())
      .toLowerCase()
      .includes(p.expectText.toLowerCase());
    await rmCtx.close();

    personaResults.push({
      sub: p.sub,
      world: p.world,
      hasExpected,
      recHasExpected,
      hasAdminMention,
      reducedMotionOk: rmOk,
    });
    await ctx.close();
  }

  // -------------------------------------------------------------------------
  // 2. 10x World-Switch Memory Leak & Low/Medium/High FPS Benchmark
  // -------------------------------------------------------------------------
  const perfCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const perfPage = await perfCtx.newPage();
  attachErrorListener(perfPage, 'perf');
  await perfPage.goto(WEB_URL, { waitUntil: 'networkidle' });
  await perfPage.evaluate(async () => {
    await fetch('/api/auth/demo', { method: 'POST', credentials: 'include' });
  });
  await perfPage.reload({ waitUntil: 'networkidle' });
  await perfPage.getByRole('button', { name: /Templates/i }).first().click();
  await perfPage.getByRole('button', { name: 'Live World', exact: true }).click();
  await perfPage.waitForSelector('[data-testid="live-world-stage"]', { timeout: 15000 });

  const tierMetrics = {};
  for (const tier of ['low', 'medium', 'high']) {
    await perfPage.getByLabel('World quality tier').selectOption(tier);
    await perfPage.waitForTimeout(450);
    tierMetrics[tier] = await measureFps(perfPage, 1000);
  }
  await perfPage.getByLabel('World quality tier').selectOption('auto');

  const getHeapMb = () =>
    perfPage.evaluate(() => {
      const m = performance.memory;
      return m ? Number((m.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null;
    });

  const heapBeforeMb = await getHeapMb();
  const worldBtns = ['Skill Galaxy', 'Career Journey', 'Achievement Hall', 'Campus', 'Hub Portals'];
  for (let i = 0; i < 10; i += 1) {
    await perfPage.getByRole('button', { name: worldBtns[i % worldBtns.length], exact: true }).click();
    await perfPage.waitForTimeout(240);
  }
  const heapAfterMb = await getHeapMb();
  await perfCtx.close();

  // -------------------------------------------------------------------------
  // 3. Full Live Multi-Tab End-to-End Flow
  // -------------------------------------------------------------------------
  const email = `e2e-live-${Date.now()}@example.invalid`;
  const contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const tab1 = await contextA.newPage(); // Owner main workspace
  const tab2 = await contextA.newPage(); // Owner secondary live tab (Career Profile)
  attachErrorListener(tab1, 'e2e-tab1');
  attachErrorListener(tab2, 'e2e-tab2');

  await tab1.goto(WEB_URL, { waitUntil: 'networkidle' });
  const regStatus = await tab1.evaluate(async (userEmail) => {
    const r = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        email: userEmail,
        password: 'Password1234!',
        name: 'Jordan E2E Live',
        intakeRole: 'developer',
      }),
    });
    return r.status;
  }, email);
  if (regStatus !== 201 && regStatus !== 200) {
    throw new Error(`Registration failed with ${regStatus}`);
  }

  await tab1.reload({ waitUntil: 'networkidle' });
  await tab1.waitForSelector('text=Workspace Overview', { timeout: 15000 });

  // Confirm no /admin link appears for normal user
  const userNavHasAdmin = await tab1.locator('a[href*="/admin"], button:has-text("Admin")').count();

  // Upload fixture 27-extracurricular-leader.txt (has extracurriculars)
  await tab1.getByRole('button', { name: /Import/i }).first().click();
  await tab1.setInputFiles('input[type="file"]', path.join(root, 'fixtures/resumes/27-extracurricular-leader.txt'));
  await tab1.waitForSelector('[data-testid="wizard-review"]', { timeout: 45000 });

  await tab1.getByRole('button', { name: /Confirm & Build Portfolio/i }).click();
  await tab1.waitForSelector('button:has-text("Live 3D Editor")', { timeout: 45000 });

  // Open Tab 2 to Career Profile -> Extras & Activities (to observe real-time SSE update)
  await tab2.goto(WEB_URL, { waitUntil: 'networkidle' });
  await tab2.getByRole('button', { name: /Career Profile/i }).first().click();
  await tab2.getByRole('button', { name: /Extras & Activities/i }).first().click();

  // Switch Tab 1 into Live 3D Editor, add an activity inside 3D World, and sync!
  await tab1.getByRole('button', { name: 'Live 3D Editor', exact: true }).click();
  await tab1.getByRole('button', { name: /Add item to world/i }).click();
  const uniqueActTitle = `Live World Robotics Hack ${Date.now().toString().slice(-4)}`;
  await tab1.getByPlaceholder(/Title \(e\.g\. Global Hack Finalist\)/i).fill(uniqueActTitle);
  await tab1.getByRole('button', { name: 'Add', exact: true }).click();

  // Assert Tab 2 receives SSE update automatically within 3s without reloading!
  await tab2.waitForSelector(`text=${uniqueActTitle}`, { timeout: 5000 });
  const tab2ReceivedLive = true;

  // Publish Tab 1 first so visitor Tab 3 opens public portfolio, then edit & republish -> Tab 3 sees "Updated just now"!
  await tab1.getByRole('button', { name: 'Publish snapshot', exact: true }).click();
  await tab1.getByRole('button', { name: /Confirm & publish/i }).click();
  await tab1.waitForSelector('text=Snapshot v1 Live', { timeout: 15000 });
  await tab1.getByLabel('Close publish dialog').click();

  // Read portfolio subdomain via API
  const portInfo = await tab1.evaluate(async () => {
    const r = await fetch('/api/portfolios', { credentials: 'include' });
    const j = await r.json();
    return j.portfolios[0];
  });

  // Tab 3: anonymous visitor opens published portfolio -> waits for v2 publish SSE toast
  const visitorCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const tab3 = await visitorCtx.newPage();
  attachErrorListener(tab3, 'visitor-tab3');
  await tab3.goto(`${API_URL}/p/${portInfo.subdomain}`, { waitUntil: 'networkidle' });
  await tab3.waitForTimeout(450);

  // Trigger another publish in Tab 1 while Visitor keeps Tab 3 open
  await tab1.evaluate(async (pid) => {
    await fetch(`/api/portfolios/${pid}/publish`, { method: 'POST', credentials: 'include' });
  }, portInfo.id);

  await tab3.waitForSelector('#sf-live-update-toast', { timeout: 6000 });
  const visitorSawLiveUpdateBanner = true;

  // Confirm Analytics -> Live now shows the visitor event!
  const liveAnalytics = await tab1.evaluate(async (pid) => {
    const r = await fetch(`/api/analytics/live-now?portfolioId=${pid}`, { credentials: 'include' });
    return r.json();
  }, portInfo.id);

  // Create live Review Link in Tab 1 -> Tab 4 anonymous reviewer posts comment -> Tab 1 sees live unread feedback!
  const { reviewPath } = await tab1.evaluate(async (pid) => {
    const r = await fetch(`/api/portfolios/${pid}/review-links`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ label: 'E2E Reviewer', role: 'comment', expiresDays: 7 }),
    });
    return r.json();
  }, portInfo.id);

  await tab1.getByRole('button', { name: 'review', exact: true }).click();
  await tab1.waitForTimeout(300);

  const tab4 = await visitorCtx.newPage();
  attachErrorListener(tab4, 'reviewer-tab4');
  await tab4.goto(`${WEB_URL}${reviewPath}`, { waitUntil: 'networkidle' });
  await tab4.getByLabel('Reviewer display name').fill('Coach Reviewer');
  const reviewCommentBody = `Sharp extracurricular framing ${Date.now().toString().slice(-4)}`;
  await tab4.getByLabel('Feedback comment').fill(reviewCommentBody);
  await tab4.getByRole('button', { name: /Post Comment/i }).click();

  await tab1.waitForSelector(`text=${reviewCommentBody}`, { timeout: 5000 });
  const ownerReceivedLiveComment = true;

  // Re-import Merge Diff Check: upload resume via /api/import/text & verify Diff preserves custom 3D activity
  const diffRes = await tab1.evaluate(async () => {
    const imp = await fetch('/api/import/text', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        text: 'Jordan E2E Live\ne2e@example.invalid\n\nPROJECTS\nVectorBench\nFast SIMD math benchmark.\n\nSKILLS\nTypeScript, Rust',
      }),
    });
    const { documentId } = await imp.json();
    const d = await fetch(`/api/import/${documentId}/diff`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({}),
    });
    const diffJson = await d.json();
    const m = await fetch(`/api/import/${documentId}/merge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ decisions: {} }),
    });
    const mergeJson = await m.json();
    return {
      opsCount: diffJson.ops?.length ?? 0,
      hasRemovedOp: diffJson.ops?.some((o) => o.changeType === 'removed'),
      preservedActivityTitles: (mergeJson.careerProfile?.doc?.activities ?? []).map((a) => a.title),
    };
  });

  await visitorCtx.close();
  await contextA.close();
  await browser.close();

  const report = {
    ok:
      consoleErrors.length === 0 &&
      axeViolations.length === 0 &&
      personaResults.every((r) => r.hasExpected && r.recHasExpected && !r.hasAdminMention && r.reducedMotionOk) &&
      userNavHasAdmin === 0 &&
      tab2ReceivedLive &&
      visitorSawLiveUpdateBanner &&
      ownerReceivedLiveComment &&
      diffRes.preservedActivityTitles.includes(uniqueActTitle),
    personaResults,
    axeViolations,
    tierMetrics,
    memoryLeakCheck: {
      switches: 10,
      heapBeforeMb,
      heapAfterMb,
      deltaMb: heapBeforeMb !== null && heapAfterMb !== null ? Number((heapAfterMb - heapBeforeMb).toFixed(2)) : null,
    },
    e2e: {
      userNavHasAdmin,
      tab2ReceivedLive,
      visitorSawLiveUpdateBanner,
      liveAnalyticsViewersNow: liveAnalytics.viewersNow,
      liveAnalyticsRecentCount: liveAnalytics.recentEvents?.length ?? 0,
      ownerReceivedLiveComment,
      mergeDiff: diffRes,
    },
    consoleErrors,
  };

  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}

await main();
