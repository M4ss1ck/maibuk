import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";

if (!process.env.PLUGINS_BENCH_OUT) {
  throw new Error(
    "Run the Plugins bench with `pnpm bench:plugins`, never `playwright test` directly"
  );
}

const headless = process.env.PLUGINS_BENCH_HEADLESS === "1";

export default defineConfig({
  testDir: "./plugins-bench",
  testMatch: "*.bench.ts",
  outputDir: resolve(import.meta.dirname, ".output/plugins-bench-results"),
  globalSetup: "./support/global-setup.ts",
  timeout: 300_000,
  expect: { timeout: 10_000 },
  retries: 0,
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.E2E_BASE_URL,
    locale: "en-US",
    timezoneId: "UTC",
    viewport: { width: 1280, height: 800 },
    headless,
  },
  projects: [{ name: "chromium" }],
});
