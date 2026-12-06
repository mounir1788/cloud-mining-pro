import { test, expect, emailVerificationPath, expectNoHorizontalOverflow, expectToast, registerUser, resetIpRateLimits, uniqueEmail } from "./support";

test.beforeAll(async () => {
  await resetIpRateLimits();
});

test("a new user registers, verifies the e-mail and uses the demo wallet", async ({ page, isMobile }) => {
  const email = uniqueEmail("journey");

  await test.step("registration opens the dashboard with the demo credit", async () => {
    await registerUser(page, email);
    await expect(page.getByTestId("verify-banner")).toBeVisible();
    await expect(page.getByTestId("balance-total")).toContainText("500.00");
    await expect(page.getByTestId("sim-status")).toBeVisible();
    await expect(page.getByTestId("hashrate")).toContainText("0.5"); // free welcome hashrate
    for (const id of ["chart-balance", "chart-rewards", "chart-activity", "chart-transactions"]) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
  });

  await test.step("wallet operations are blocked until the e-mail is verified", async () => {
    await page.goto("/dashboard/deposit");
    await page.fill('input[name="amount"]', "150");
    await page.getByTestId("deposit-submit").click();
    await expectToast(page, "Please verify your e-mail address first.");
  });

  await test.step("the verification link verifies the account", async () => {
    await page.goto(await emailVerificationPath(email));
    await expect(page.getByText("Your e-mail is verified. Thank you!")).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByTestId("verify-banner")).toHaveCount(0);
  });

  await test.step("a demo deposit shows the simulated-transaction receipt", async () => {
    await page.goto("/dashboard/deposit");
    await page.fill('input[name="amount"]', "150");
    await page.getByTestId("deposit-submit").click();
    const receipt = page.getByTestId("deposit-receipt");
    await expect(receipt).toBeVisible();
    await expect(receipt).toContainText("150.00");
    await expect(page.getByTestId("sim-notice")).toHaveText("This is a simulated transaction. No USDT has been transferred.");
    await expect(page.getByTestId("deposit-history")).toContainText("150.00");
    await expectNoHorizontalOverflow(page);
  });

  await test.step("activating the $20 Mini plan creates a simulated contract", async () => {
    await page.goto("/dashboard/plans");
    page.once("dialog", (d) => d.accept());
    await expect(page.getByTestId("contracts-table")).toContainText("Welcome Bonus");
    await expect(page.getByTestId("activate-Welcome Bonus")).toHaveCount(0); // the gift is never sold
    await page.getByTestId("activate-Mini").click();
    await expect(page.getByTestId("contracts-table")).toContainText("Mini");
    await expectNoHorizontalOverflow(page);
  });

  await test.step("a demo withdrawal request starts as Pending", async () => {
    await page.goto("/dashboard/withdraw");
    await page.fill('input[name="amount"]', "20");
    await page.getByTestId("withdraw-submit").click();
    const firstRow = page.getByTestId("withdraw-history").locator("tbody tr").first();
    await expect(firstRow).toContainText("20.00");
    await expect(firstRow).toContainText("Pending");
  });

  await test.step("the ledger lists every movement", async () => {
    await page.goto("/dashboard/transactions");
    const ledger = page.getByTestId("ledger-table");
    for (const label of ["Demo starter credit", "Plan activation", "Withdrawal (on hold)"]) {
      await expect(ledger).toContainText(label);
    }
    await expectNoHorizontalOverflow(page);
  });

  await test.step("a regular user cannot open the admin panel", async () => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/admin/users");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  await test.step("logout ends the session", async () => {
    await page.goto("/dashboard");
    if (isMobile) {
      await page.getByTestId("mobile-menu-button").click();
      await page.getByTestId("logout-mobile").click();
    } else {
      await page.getByTestId("logout").click();
    }
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  });
});

test("registration rejects mismatching passwords without creating an account", async ({ page }) => {
  await page.goto("/register");
  await page.fill('input[name="fullName"]', "Mismatch User");
  await page.fill('input[name="email"]', uniqueEmail("mismatch"));
  await page.fill('input[name="password"]', "E2e-Demo-Pass-2026");
  await page.fill('input[name="confirmPassword"]', "E2e-Demo-Pass-2027");
  await page.check('input[name="acceptTerms"]');
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByText("Passwords do not match.")).toBeVisible();
  await expect(page).toHaveURL(/\/register$/);
});

test("login with a wrong password is refused", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[name="email"]', uniqueEmail("nobody"));
  await page.fill('input[name="password"]', "Wrong-Password-123");
  await page.locator('form button[type="submit"]').click();
  await expectToast(page, /Invalid e-mail or password/i);
  await expect(page).toHaveURL(/\/login$/);
});
