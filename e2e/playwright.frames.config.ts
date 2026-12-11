import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";

if (!process.env.FRAMES_OUT) {
  throw new Error(
    "Run the frame-rate lane with `pnpm bench:frames`, never `playwright test` directly"
  );
}

export default defineConfig({
  testDir: "./frames",
  testMatch: "*.frames.ts",
  outputDir: resolve(import.meta.dirname, ".output/frames-results"),
  globalSetup: "./frames/global-setup.ts",
  timeout: 300_000,
  expect: { timeout: 10_000 },
  retries: 0,
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  reporter: [["list"]],
});
