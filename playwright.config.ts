import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

// The E2E helpers talk to the same database as the server under test (DATABASE_URL in .env).
loadEnv({ quiet: true });

/**
 * End-to-end tests (Chromium).
 * - E2E_BASE_URL set   → tests run against that server (e.g. the production build or docker compose).
 * - E2E_BASE_URL unset → `npm run dev` is started (or an already running dev server on :3000 is reused).
 * Run with:  npm run test:e2e
 */
const externalServer = Boolean(process.env.E2E_BASE_URL);
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1, // the flows share one database and per-IP rate limits
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    trace: "off",
    screenshot: "only-on-failure",
    locale: "en-US",
    timezoneId: "UTC",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } } },
    // Mobile responsiveness: Chromium with a phone viewport, touch and device pixel ratio.
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: externalServer
    ? undefined
    : {
        command: "npm run dev",
        url: `${baseURL}/api/health`,
        reuseExistingServer: true,
        timeout: 180_000,
      },
});
