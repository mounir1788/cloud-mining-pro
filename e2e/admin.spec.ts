import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Browser, Page, TestInfo } from "@playwright/test";
import {
  test, expect, emailVerificationPath, expectNoHorizontalOverflow, expectToast, login, registerUser, resetIpRateLimits, uniqueEmail, withDb, PASSWORD,
} from "./support";

/**
 * Administrator flows. Uses the account created by the seed (ADMIN_EMAIL / ADMIN_PASSWORD in .env)
 * or E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD. Skipped when no credentials are available or when the
 * account has 2FA enabled (a TOTP secret cannot be read from the browser).
 */
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? process.env.ADMIN_EMAIL ?? "";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? process.env.ADMIN_PASSWORD ?? "";

let skipReason = "";
let adminState = "";
let autoConfirmToRestore = false;

function contextOptions(testInfo: TestInfo) {
  const u = testInfo.project.use;
  return { baseURL: u.baseURL, viewport: u.viewport, isMobile: u.isMobile, hasTouch: u.hasTouch, deviceScaleFactor: u.deviceScaleFactor, userAgent: u.userAgent, locale: "en-US", timezoneId: "UTC" };
}

const adminErrors = new WeakMap<Page, string[]>();

/** A separate, logged-in administrator browser (confirm dialogs are accepted automatically). */
async function openAdmin(browser: Browser, testInfo: TestInfo): Promise<Page> {
  const ctx = await browser.newContext({ ...contextOptions(testInfo), storageState: adminState });
  const page = await ctx.newPage();
  const errors: string[] = [];
  adminErrors.set(page, errors);
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  page.on("dialog", (d) => d.accept());
  return page;
}

async function closeAdmin(admin: Page) {
  const errors = adminErrors.get(admin) ?? [];
  await admin.context().close();
  expect(errors, "admin browser console errors").toEqual([]);
}

test.beforeAll(async ({ browser }, testInfo) => {
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    skipReason = "set E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD (or ADMIN_EMAIL / ADMIN_PASSWORD in .env)";
    return;
  }
  await resetIpRateLimits();
  await withDb((c) => c.query("DELETE FROM rate_limits WHERE key = $1", [`login:email:${ADMIN_EMAIL.toLowerCase()}`]));
  const ctx = await browser.newContext(contextOptions(testInfo));
  const page = await ctx.newPage();
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  if (new URL(page.url()).pathname === "/login/2fa") {
    skipReason = "the admin account has 2FA enabled";
  } else {
    await page.goto("/admin");
    if (new URL(page.url()).pathname !== "/admin") skipReason = `admin panel not reachable (redirected to ${page.url()}; is security.adminRequire2fa on?)`;
  }
  adminState = path.join(testInfo.project.outputDir, ".auth", `admin-${testInfo.project.name}.json`);
  mkdirSync(path.dirname(adminState), { recursive: true });
  await ctx.storageState({ path: adminState });
  await ctx.close();
});

test.afterAll(async () => {
  // Safety net if the review test failed after switching auto-confirmation off.
  if (autoConfirmToRestore) {
    await withDb((c) => c.query(`UPDATE platform_settings SET value = 'true'::jsonb WHERE key = 'deposits.autoConfirm'`));
  }
});

test.beforeEach(() => {
  test.skip(Boolean(skipReason), skipReason);
});

const ADMIN_PAGES = [
  "/admin", "/admin/users", "/admin/deposits", "/admin/withdrawals", "/admin/plans", "/admin/simulation", "/admin/settings",
  "/admin/logs", "/admin/logs?tab=system", "/admin/faq", "/admin/content", "/admin/announcements", "/admin/support", "/admin/emails",
];

test("every admin page loads and fits the viewport", async ({ browser }, testInfo) => {
  const admin = await openAdmin(browser, testInfo);
  for (const p of ADMIN_PAGES) {
    const res = await admin.goto(p);
    expect(res?.status(), p).toBe(200);
    expect(admin.url()).toContain(p);
    await expect(admin.getByTestId("demo-banner")).toBeVisible();
    await expectNoHorizontalOverflow(admin);
  }
  await admin.goto("/admin");
  await expect(admin.getByText("All wallets match their ledger.")).toBeVisible();
  await closeAdmin(admin);
});

async function saveSetting(admin: Page, key: string, checked: boolean) {
  const box = admin.getByTestId(`setting-${key}`);
  if ((await box.isChecked()) === checked) return false;
  await box.setChecked(checked);
  await box.locator("xpath=ancestor::form").locator('button[type="submit"]').click();
  await expectToast(admin, "Setting saved and recorded in the audit log.");
  return true;
}

test("deposits and withdrawals are reviewed by an administrator", async ({ page, browser }, testInfo) => {
  const admin = await openAdmin(browser, testInfo);
  const email = uniqueEmail("review");

  await admin.goto("/admin/settings");
  autoConfirmToRestore = await saveSetting(admin, "deposits.autoConfirm", false);
  try {
    // The user creates a demo deposit, which now waits for review.
    await registerUser(page, email);
    await page.goto(await emailVerificationPath(email));
    await page.goto("/dashboard/deposit");
    await page.fill('input[name="amount"]', "75");
    await page.getByTestId("deposit-submit").click();
    const receipt = page.getByTestId("deposit-receipt");
    await expect(receipt).toContainText("Pending");
    const txId = (await receipt.locator("dd").first().innerText()).trim();

    // The administrator confirms it.
    await admin.goto("/admin/deposits?status=PENDING");
    await admin.getByTestId(`confirm-${txId}`).click();
    await expectToast(admin, "Done.");
    await admin.goto("/admin/deposits");
    await expect(admin.getByTestId("admin-deposits").locator("tr", { hasText: txId })).toContainText("Confirmed");

    await page.goto("/dashboard");
    await expect(page.getByTestId("balance-deposits")).toContainText("75.00");
    await expect(page.getByTestId("balance-total")).toContainText("575.00");

    // Withdrawal: Pending → Approved → Completed (simulation only).
    await page.goto("/dashboard/withdraw");
    await page.fill('input[name="amount"]', "25");
    await page.getByTestId("withdraw-submit").click();
    await expect(page.getByTestId("withdraw-history").locator("tbody tr").first()).toContainText("Pending");

    await admin.goto("/admin/withdrawals?status=PENDING");
    const pendingRow = admin.getByTestId("admin-withdrawals").locator("tr", { hasText: email });
    await pendingRow.locator('[data-testid^="approve-"]').click();
    await expectToast(admin, "Done.");
    await admin.goto("/admin/withdrawals?status=APPROVED");
    await admin.getByTestId("admin-withdrawals").locator("tr", { hasText: email }).locator('[data-testid^="complete-"]').click();
    await expectToast(admin, "Done.");

    await page.goto("/dashboard/withdraw");
    await expect(page.getByTestId("withdraw-history").locator("tbody tr").first()).toContainText("Completed (simulation only)");
    await page.goto("/dashboard");
    await expect(page.getByTestId("balance-withdrawals")).toContainText("25.00");
    await expect(page.getByTestId("balance-total")).toContainText("550.00");
  } finally {
    if (autoConfirmToRestore) {
      await admin.goto("/admin/settings");
      await saveSetting(admin, "deposits.autoConfirm", true);
      autoConfirmToRestore = false;
    }
    await closeAdmin(admin);
  }
});

test("the simulation engine can be run, paused and resumed", async ({ browser }, testInfo) => {
  const admin = await openAdmin(browser, testInfo);
  await admin.goto("/admin/simulation");
  await admin.getByTestId("run-engine").click();
  await expectToast(admin, /^Run finished: \d+ rewards credited/);

  await admin.getByTestId("pause-sim").click();
  await expect(admin.getByTestId("engine-state")).toContainText("Paused");
  await admin.getByTestId("resume-sim").click();
  await expect(admin.getByTestId("engine-state")).toContainText("Running");

  await admin.goto("/admin/logs");
  await expect(admin.getByTestId("audit-table").locator("tbody tr").first()).toContainText("setting.update");
  await admin.goto("/admin/logs?tab=system");
  await expect(admin.getByTestId("system-table")).toContainText("Simulation RESUMED by administrator");
  await closeAdmin(admin);
});

test("a suspended user is signed out and cannot sign in again", async ({ page, browser }, testInfo) => {
  const email = uniqueEmail("suspend");
  await registerUser(page, email);

  const admin = await openAdmin(browser, testInfo);
  await admin.goto(`/admin/users?q=${encodeURIComponent(email)}`);
  await admin.getByTestId("users-table").locator("tbody tr", { hasText: email }).getByRole("link").click();
  await admin.waitForURL(/\/admin\/users\/[^/?]+$/);
  await admin.getByLabel("Reason").fill("E2E suspension test");
  await admin.getByTestId("suspend-user").click();
  await expectToast(admin, "Done.");
  await closeAdmin(admin);

  // Sessions were revoked: the next request lands on the login page…
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  // …and signing in again is refused.
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expectToast(page, "This account is suspended. Please contact support.");
  await expect(page).toHaveURL(/\/login$/);
});
