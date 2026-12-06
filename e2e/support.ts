import { test as base, expect, type Page } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import pg from "pg";

/**
 * Shared E2E helpers.
 *
 * The browser drives the real application. The database is only touched for
 * things a test cannot do through the UI: e-mail links are redacted in the
 * outbox (by design, see docs/SECURITY.md), so a fresh verification token is
 * issued here exactly as the app does it (random token, SHA-256 hash stored).
 * Never point E2E runs at a production database.
 */

export const PASSWORD = "E2e-Demo-Pass-2026";

/** Fails the test on uncaught page errors and console errors (CSP violations, hydration errors…). */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
      page.on("console", (m) => {
        if (m.type() !== "error") return;
        const text = m.text();
        // The intentional 404 test produces this browser-level message.
        if (/Failed to load resource: the server responded with a status of 404/.test(text)) return;
        errors.push(`console: ${text}`);
      });
      await use(errors);
      expect(errors, "browser console errors").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export function uniqueEmail(prefix = "e2e") {
  return `${prefix}.${Date.now()}.${randomBytes(3).toString("hex")}@example.com`;
}

function databaseUrl() {
  const url = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("E2E helpers need DATABASE_URL (or E2E_DATABASE_URL) pointing at the database of the server under test.");
  return url.split("?")[0]; // node-postgres does not understand Prisma's ?schema= parameter
}

export async function withDb<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Issues an e-mail verification token for `email` and returns the verification path. */
export async function emailVerificationPath(email: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await withDb(async (c) => {
    const { rows } = await c.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email.toLowerCase()]);
    if (!rows[0]) throw new Error(`No user with e-mail ${email}`);
    await c.query(
      `INSERT INTO verification_tokens (id, "userId", type, "tokenHash", "expiresAt")
       VALUES ($1, $2, 'EMAIL_VERIFY', $3, now() + interval '1 hour')`,
      [`e2e${randomBytes(10).toString("hex")}`, rows[0].id, createHash("sha256").update(token).digest("hex")],
    );
  });
  return `/verify-email?token=${encodeURIComponent(token)}`;
}

/** Repeated local runs register many accounts from 127.0.0.1; clear the per-IP registration/login counters. */
export async function resetIpRateLimits() {
  await withDb((c) => c.query(`DELETE FROM rate_limits WHERE key LIKE 'register:ip:%' OR key LIKE 'login:ip:%'`));
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `horizontal overflow on ${page.url()}`).toBeLessThanOrEqual(1);
}

export async function registerUser(page: Page, email: string, fullName = "E2E Demo User") {
  await page.goto("/register");
  await page.fill('input[name="fullName"]', fullName);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.fill('input[name="confirmPassword"]', PASSWORD);
  await page.check('input[name="acceptTerms"]');
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/dashboard\?welcome=1/);
}

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login") || url.pathname === "/login/2fa");
}

/** Waits for a sonner toast containing `text`. */
export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}
