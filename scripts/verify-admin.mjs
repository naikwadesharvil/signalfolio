import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'docs', 'reports', 'admin');
const webUrl = 'http://localhost:5173';

async function checkAxe(page, name) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  if (results.violations.length > 0) {
    throw new Error(
      `Axe violations on ${name}: ${JSON.stringify(
        results.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
      )}`,
    );
  }
  return results.violations.length;
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  // 1. Verify logged-out visitor & normal user get 404 on /admin (and zero admin UI/API calls)
  const userCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const userPage = await userCtx.newPage();

  const adminRequestsForNormalUser = [];
  userPage.on('request', (req) => {
    if (req.url().includes('/api/admin')) adminRequestsForNormalUser.push(req.url());
  });

  await userPage.goto(`${webUrl}/admin`, { waitUntil: 'networkidle' });
  await userPage.waitForSelector('text=404', { timeout: 10000 });
  const loggedOutAxe = await checkAxe(userPage, 'logged-out-admin-404');

  // Sign in as Demo user and verify /admin returns 404 & no Admin sidebar link
  await userPage.goto(webUrl, { waitUntil: 'networkidle' });
  await userPage.getByRole('button', { name: /Instant Demo Workspace/i }).click();
  await userPage.waitForSelector('text=Workspace Overview', { timeout: 15000 });
  const adminNavCount = await userPage.locator('nav button:has-text("Admin")').count();
  if (adminNavCount !== 0) {
    throw new Error('Normal user unexpectedly saw Admin sidebar item');
  }
  await userPage.goto(`${webUrl}/admin`, { waitUntil: 'networkidle' });
  await userPage.waitForSelector('text=404', { timeout: 10000 });
  if (adminRequestsForNormalUser.length > 0) {
    throw new Error(`Normal user fired admin API requests: ${adminRequestsForNormalUser.join(', ')}`);
  }

  // Test public "Report this portfolio" modal on /p/priya
  const uniqueDetails = `E2E moderation report check ${Date.now()}`;
  await userPage.goto(`${webUrl}/p/priya`, { waitUntil: 'networkidle' });
  await userPage.click('#sf-report-trigger');
  await userPage.selectOption('#sf-report-reason', 'other');
  await userPage.fill('#sf-report-details', uniqueDetails);
  await userPage.click('#sf-report-submit');
  await userPage.waitForSelector('text=Report submitted to moderators', { timeout: 10000 });
  await userCtx.close();

  // 2. Sign in as seeded admin (admin@signalfolio.local) & audit every /admin tab + screenshots
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminCtx.newPage();
  await adminPage.goto(webUrl, { waitUntil: 'networkidle' });
  await adminPage.getByRole('button', { name: /Sign in/i }).first().click();
  await adminPage.getByPlaceholder('you@example.com').fill('admin@signalfolio.local');
  await adminPage.getByPlaceholder('••••••••').fill('AdminPass2026!');
  await adminPage.getByRole('button', { name: /Sign in with email/i }).click();
  await adminPage.waitForSelector('text=Workspace Overview', { timeout: 15000 });

  // Open Admin console via sidebar link
  await adminPage.locator('nav button:has-text("Admin")').first().click();
  await adminPage.waitForSelector('text=Operations & Moderation', { timeout: 15000 });
  await adminPage.waitForSelector('text=Registered Users', { timeout: 10000 });
  const overviewAxe = await checkAxe(adminPage, 'admin-overview');
  await adminPage.screenshot({ path: path.join(outDir, 'admin-overview.png'), fullPage: true });

  // Users tab
  await adminPage.getByRole('button', { name: /^Users$/i }).click();
  await adminPage.waitForSelector('text=User Metadata Detail', { timeout: 10000 });
  const usersAxe = await checkAxe(adminPage, 'admin-users');
  await adminPage.screenshot({ path: path.join(outDir, 'admin-users.png'), fullPage: true });

  // Portfolios tab
  await adminPage.getByRole('button', { name: /^Portfolios$/i }).click();
  await adminPage.waitForSelector('text=/demo', { timeout: 10000 });
  const portAxe = await checkAxe(adminPage, 'admin-portfolios');
  await adminPage.screenshot({ path: path.join(outDir, 'admin-portfolios.png'), fullPage: true });

  // Reports tab + inspect our E2E report + open private content (audit logged) + dismiss
  await adminPage.getByRole('button', { name: /^Reports$/i }).click();
  await adminPage.waitForSelector(`text=${uniqueDetails}`, { timeout: 10000 });
  const reportsAxe = await checkAxe(adminPage, 'admin-reports');
  const openPrivBtn = adminPage.getByRole('button', { name: /Open private content/i }).first();
  await openPrivBtn.click();
  await adminPage.waitForSelector('text=AUDIT LOGGED:', { timeout: 10000 });
  await adminPage.screenshot({ path: path.join(outDir, 'admin-reports.png'), fullPage: true });

  // Dismiss the test report so queue stays clean
  const dismissBtn = adminPage.getByRole('button', { name: /^Dismiss$/i }).first();
  if (await dismissBtn.count()) {
    await dismissBtn.click();
    await adminPage.waitForTimeout(400);
  }

  // AI & System tab
  await adminPage.getByRole('button', { name: /AI & System/i }).click();
  await adminPage.waitForSelector('text=Feature Switches', { timeout: 10000 });
  const sysAxe = await checkAxe(adminPage, 'admin-system');
  await adminPage.screenshot({ path: path.join(outDir, 'admin-system.png'), fullPage: true });

  // Audit Log tab
  await adminPage.getByRole('button', { name: /Audit Log/i }).click();
  await adminPage.waitForSelector('text=admin.report.open_private', { timeout: 10000 });
  const auditAxe = await checkAxe(adminPage, 'admin-audit');
  await adminPage.screenshot({ path: path.join(outDir, 'admin-audit.png'), fullPage: true });

  await adminCtx.close();
  await browser.close();

  const totalAxe =
    loggedOutAxe + overviewAxe + usersAxe + portAxe + reportsAxe + sysAxe + auditAxe;
  console.log(
    JSON.stringify(
      {
        ok: true,
        totalAxeViolations: totalAxe,
        screenshotsDir: path.relative(root, outDir),
      },
      null,
      2,
    ),
  );
}

await main().catch((err) => {
  console.error('verify:admin failed:', err);
  process.exit(1);
});
