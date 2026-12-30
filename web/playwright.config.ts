import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

// Cloud sessions ship Chromium at /opt/pw-browsers/chromium; CI installs its own with `npx playwright install`.
const preinstalled = "/opt/pw-browsers/chromium";
const executablePath = process.env.PW_CHROMIUM_PATH ?? (existsSync(preinstalled) ? preinstalled : undefined);

const PORT = 4173;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI has no GPU: while it draws a 3D table with its CPU, the page answers late, and every tap waits for a frame.
  timeout: process.env.CI ? 120_000 : 30_000,
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "off",
    locale: "ko-KR",
    // The production build registers a service worker; only e2e/offline.spec.ts lets it run.
    serviceWorkers: "block",
    // With credits on, every round costs a credit after the free ones: tests start with 630 credits.
    // e2e/credits.spec.ts starts from an empty state instead.
    storageState: "e2e/unlocked.json",
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  // Serves the static export in out/ (run `npm run build` first).
  webServer: {
    command: `node e2e/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
  },
});
