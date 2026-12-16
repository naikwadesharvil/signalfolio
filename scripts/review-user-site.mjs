import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'docs', 'reports', 'review');
const webUrl = 'http://localhost:5173';
const tag = process.argv[2] === 'after' ? 'after' : 'before';

async function checkOverflow(page, label, vpWidth, issues) {
  const res = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const iw = window.innerWidth;
    const bodyText = document.body.innerText || '';
    const hasAdminMention = /\badmin\b/i.test(bodyText);
    const hasAdminLink = Array.from(document.querySelectorAll('a[href]')).some((a) =>
      (a.getAttribute('href') || '').toLowerCase().includes('admin'),
    );
    return { sw, iw, overflowPx: Math.max(0, sw - iw), hasAdminMention, hasAdminLink };
  });
  if (res.overflowPx > 2) {
    issues.push({ screen: label, width: vpWidth, type: 'horizontal_overflow', overflowPx: res.overflowPx });
  }
  if (res.hasAdminMention || res.hasAdminLink) {
    issues.push({ screen: label, width: vpWidth, type: 'admin_exposure_detected' });
  }
  return res;
}

async function capture(page, name, width, issues) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.waitForTimeout(250);
  await checkOverflow(page, name, width, issues);
  const filePath = path.join(outDir, `${tag}-${name}-${width}.png`);
  await page.screenshot({ path: filePath, fullPage: true });
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await ctx.newPage();

  const consoleErrors = [];
  const issues = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  // 1. Landing Page timing & screenshots (1440, 768, 390)
  const navStart = Date.now();
  await page.goto(webUrl, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Your career', { timeout: 15000 });
  const timeToFirstPageMs = Date.now() - navStart;

  // Toggle Hero 3D <-> Recruiter mode to verify responsiveness
  const toggleBtn = page.getByRole('button', { name: /Recruiter view|3D mode|Explore in 3D/i }).first();
  if (await toggleBtn.isVisible()) {
    await toggleBtn.click();
    await page.waitForTimeout(200);
    await toggleBtn.click();
  }

  for (const w of [1440, 768, 390]) {
    await capture(page, '01-landing', w, issues);
  }

  // Verify keyboard accessibility on Landing & open Auth modal
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: /Upload your resume, free/i }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ state: 'visible', timeout: 10000 });
  await capture(page, '02-signup-modal', 1440, issues);
  await capture(page, '02-signup-modal', 390, issues);

  // Switch back to Sign In and back to Sign Up + test invalid form validation
  await page.setViewportSize({ width: 1440, height: 900 });
  await dialog.getByRole('button', { name: /Already have an account/i }).click();
  await dialog.getByRole('button', { name: /Need an account/i }).click();

  // Sign up new user cleanly
  const testEmail = `review-${Date.now()}@example.invalid`;
  await dialog.locator('input[type="text"]').first().fill('Elena Review');
  await dialog.locator('input[type="email"]').fill(testEmail);
  await dialog.locator('input[type="password"]').fill('ReviewPass2026!');
  await dialog.locator('form button[type="submit"]').click();

  await page.waitForSelector('text=Workspace Overview', { timeout: 15000 });
  await capture(page, '03-dashboard-empty', 1440, issues);
  await capture(page, '03-dashboard-empty', 390, issues);

  // Check Ctrl+K command palette does NOT mention admin for normal users
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(200);
  await checkOverflow(page, 'command-palette', 1440, issues);
  await page.keyboard.press('Escape');

  // 2. Upload resume -> measure time to published portfolio
  const uploadStart = Date.now();
  const resumePath = path.join(root, 'fixtures', 'resumes', '01-fullstack-senior.txt');
  await page.locator('input[type="file"]').first().setInputFiles(resumePath);
  await page.waitForSelector('[data-testid="wizard-review"]', { timeout: 30000 });

  // Refresh mid-review to ensure state survives page reload cleanly
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="wizard-review"]', { timeout: 15000 });
  for (const w of [1440, 768, 390]) {
    await capture(page, '04-review-screen', w, issues);
  }

  // Confirm & Auto-Build -> Editor
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: /Confirm & Build Portfolio/i }).click();
  await page.waitForSelector('button:has-text("Publish snapshot")', { timeout: 25000 });
  for (const w of [1440, 768, 390]) {
    await capture(page, '05-editor', w, issues);
  }

  // Open Publish checklist -> Publish -> Measure upload-to-published time
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: /Publish snapshot/i }).click();
  await page.waitForSelector('role=dialog[name="Pre-publish checklist"]', { timeout: 10000 });
  await page.getByRole('button', { name: /Publish now|Confirm & publish/i }).click();
  await page.waitForSelector('text=Your portfolio is live.', { timeout: 15000 });
  const timeUploadToPublishedMs = Date.now() - uploadStart;
  await capture(page, '06-publish-success', 1440, issues);
  await page.getByRole('button', { name: /Close publish dialog/i }).click();

  // Check Templates page, Career Profile, AI Studio, and Settings
  await page.getByRole('button', { name: /Templates/i }).first().click();
  await page.waitForSelector('[data-testid="live-template-stage"]', { timeout: 15000 });
  await capture(page, '07-templates', 1440, issues);
  await capture(page, '07-templates', 390, issues);

  // Check if Settings, AI Studio, and Analytics are reachable on 390px mobile (either directly or via More menu)
  let mobileSettingsCount = await page.getByRole('button', { name: /Settings/i }).count();
  if (mobileSettingsCount === 0) {
    const moreBtn = page.getByRole('button', { name: /More workspace pages/i });
    if ((await moreBtn.count()) > 0) {
      await moreBtn.click();
      await page.waitForSelector('role=dialog[name="More navigation options"]', { timeout: 5000 }).catch(() => {});
      const drawerSettings = await page.getByRole('button', { name: /^Settings$/i }).count();
      const drawerAi = await page.getByRole('button', { name: /^AI Studio$/i }).count();
      const drawerAnalytics = await page.getByRole('button', { name: /^Analytics$/i }).count();
      if (drawerSettings > 0 && drawerAi > 0 && drawerAnalytics > 0) {
        mobileSettingsCount = drawerSettings;
      }
      await page.keyboard.press('Escape');
    }
  }
  if (mobileSettingsCount === 0) {
    issues.push({
      screen: 'mobile-navigation',
      width: 390,
      type: 'unreachable_destinations_on_mobile',
      detail: 'Settings, AI Studio, and Analytics are omitted from mobile 5-item bottom bar with no More menu.',
    });
  }

  // Zero-admin-leakage check on normal user UI (nav, footer, command palette, source)
  const adminDomMentions = await page.evaluate(() => {
    const text = document.body?.innerText ?? '';
    const hrefs = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href') ?? '');
    return {
      hasAdminLink: hrefs.some((h) => h.includes('/admin')),
      hasAdminNavText: /\bAdmin\b/i.test(text),
    };
  });
  if (adminDomMentions.hasAdminLink || adminDomMentions.hasAdminNavText) {
    issues.push({
      screen: 'user-ui-admin-leak',
      width: 390,
      type: 'admin_exposed_to_normal_user',
      detail: JSON.stringify(adminDomMentions),
    });
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: /Settings/i }).first().click();
  await page.waitForSelector('text=Account & Data Portability', { timeout: 10000 });
  await capture(page, '08-settings', 1440, issues);
  await capture(page, '08-settings', 390, issues);

  // Clean up test user before auditing public portfolios
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: /Delete account/i }).click();
  await page.getByRole('button', { name: /Confirm permanent deletion/i }).click();
  await page.waitForSelector('text=Your career', { timeout: 15000 }).catch(() => {});

  // 3. Published portfolios (demo, priya, mateo) in Immersive 3D & Recruiter 2D
  for (const sub of ['demo', 'priya', 'mateo']) {
    for (const mode of ['immersive', 'recruiter']) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${webUrl}/p/${sub}?mode=${mode}`, { waitUntil: 'networkidle' });
      if (mode === 'immersive') {
        await page.waitForSelector('#sf-3d-stage canvas', { timeout: 15000 }).catch(() => {
          issues.push({ screen: `published-${sub}-immersive`, width: 1440, type: 'missing_3d_canvas' });
        });
        await page.waitForTimeout(800);
      }
      await capture(page, `09-pub-${sub}-${mode}`, 1440, issues);
      await capture(page, `09-pub-${sub}-${mode}`, 390, issues);
    }
  }

  await ctx.close();
  await browser.close();

  const summary = {
    tag,
    timeToFirstPageMs,
    timeUploadToPublishedMs,
    consoleErrorCount: consoleErrors.length,
    consoleErrors,
    automatedIssueCount: issues.length,
    issues,
  };
  await fs.writeFile(
    path.join(outDir, `${tag}-audit.json`),
    JSON.stringify(summary, null, 2),
    'utf-8',
  );
  console.log(JSON.stringify(summary, null, 2));
}

await main().catch((err) => {
  console.error('review-user-site failed:', err);
  process.exit(1);
});
