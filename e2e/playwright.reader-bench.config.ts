import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { shared } from "./shared";

if (!process.env.READER_BENCH_OUT) {
  throw new Error(
    "Run the Reader bench with `pnpm bench:reader`, never `playwright test` directly"
  );
}

const headless = process.env.READER_BENCH_HEADLESS === "1";

export default defineConfig({
  testDir: "./reader-bench",
  testMatch: "*.bench.ts",
  outputDir: resolve(import.meta.dirname, ".output/reader-bench-results"),
  globalSetup: "./support/global-setup.ts",
  timeout: 900_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.E2E_BASE_URL,
    ...shared,
    headless,
  },
  projects: [{ name: "chromium" }],
});
