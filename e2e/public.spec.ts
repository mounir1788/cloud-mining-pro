import { test, expect, expectNoHorizontalOverflow } from "./support";

const PUBLIC_PAGES = ["/", "/about", "/how-it-works", "/plans", "/faq", "/contact", "/login", "/register", "/terms", "/privacy"];

test.describe("public website", () => {
  for (const path of PUBLIC_PAGES) {
    test(`${path} renders with the permanent demo notice and fits the viewport`, async ({ page }) => {
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      const banner = page.getByTestId("demo-banner");
      await expect(banner).toBeVisible();
      await expect(banner).toContainText("No real cryptocurrency is generated or transferred");
      await expect(page.locator("h1").first()).toBeVisible();
      await expectNoHorizontalOverflow(page);
    });
  }

  test("the free welcome hashrate is advertised to visitors", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("welcome-offer")).toContainText("TH/s of free simulated hashrate");
    await page.goto("/register");
    await expect(page.getByText(/Welcome gift: .* TH\/s of free simulated hashrate/)).toBeVisible();
  });

  test("plans are labelled as simulation only", async ({ page }) => {
    await page.goto("/plans");
    const catalogue = { Mini: "20.00", Basic: "45.00", Standard: "105.00", Pro: "500.00", Elite: "1,100.00" };
    for (const [name, price] of Object.entries(catalogue)) {
      const card = page.getByTestId(`plan-${name}`);
      await expect(card).toBeVisible();
      await expect(card).toContainText(price);
      await expect(card).toContainText("SIMULATION ONLY — No real mining equipment or cryptocurrency returns are involved.");
    }
  });

  test("switching language to Arabic renders the site right-to-left", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await page.getByTestId("language-switcher").click();
    await page.getByTestId("lang-ar").click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.getByTestId("demo-banner")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.getByTestId("language-switcher").click();
    await page.getByTestId("lang-fr").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });

  test("mobile navigation menu opens and closes after navigating", async ({ page, isMobile }) => {
    test.skip(!isMobile, "the slide-over menu is only used on small screens");
    await page.goto("/");
    await page.getByTestId("mobile-menu-button").click();
    const menu = page.getByTestId("mobile-menu");
    await expect(menu).toBeVisible();
    await menu.getByRole("link", { name: "FAQ" }).click();
    await expect(page).toHaveURL(/\/faq$/);
    await expect(menu).toBeHidden();
    await expect(page.getByTestId("faq-list")).toBeVisible();
  });

  test("protected areas redirect anonymous visitors to the login page", async ({ page }) => {
    await page.goto("/dashboard/deposit");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fdeposit$/);
    await page.goto("/admin/users");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fusers$/);
  });

  test("unknown pages return 404", async ({ page }) => {
    const res = await page.goto("/this-page-does-not-exist");
    expect(res?.status()).toBe(404);
    await expect(page.getByTestId("demo-banner")).toBeVisible();
  });

  test("security headers are sent", async ({ request }) => {
    const res = await request.get("/");
    const headers = res.headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
  });

  test("health endpoint reports the database and demo mode", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ status: "ok", database: "ok", demo: true });
  });

  test("cron endpoint rejects unauthenticated calls", async ({ request }) => {
    const res = await request.post("/api/cron/simulation");
    expect([401, 503]).toContain(res.status()); // 503 when CRON_SECRET is not configured
  });
});
