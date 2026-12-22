import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { shared } from "./shared";

const OUTPUT = resolve(import.meta.dirname, ".output/sync");

export default defineConfig<{ persistentContext: boolean }>({
  testDir: "./specs/sync",
  outputDir: resolve(OUTPUT, "test-results"),
  globalSetup: "./support/global-setup.ts",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  retries: 0,
  fullyParallel: true,
  forbidOnly: true,
  workers: Math.max(1, Math.min(4, Math.floor(availableParallelism() / 4))),
  reporter: [["list"], ["html", { outputFolder: resolve(OUTPUT, "report"), open: "never" }]],
  use: {
    baseURL: process.env.E2E_SYNC_BASE_URL,
    trace: "retain-on-first-failure",
    screenshot: "only-on-failure",
    ...shared,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], ...shared } },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"], ...shared, persistentContext: true },
    },
  ],
});
