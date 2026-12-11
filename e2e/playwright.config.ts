import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { shared } from "./shared";

export { shared } from "./shared";

const OUTPUT = resolve(import.meta.dirname, ".output");
const slowMo = Number(process.env.E2E_SLOW_MO ?? 0);
if (Number.isNaN(slowMo)) {
  throw new Error(`E2E_SLOW_MO must be milliseconds, got "${process.env.E2E_SLOW_MO}"`);
}

const baseURL = process.env.E2E_BASE_URL;
if (!baseURL) {
  throw new Error(
    "No web server: run the main E2E lane with `pnpm test:e2e`, never `playwright test` directly"
  );
}

const AUDIO_SPECS = /[\\/](voice-|dictation)[^\\/]*\.spec\.ts$/;

const chromiumWithFakeMicrophone = {
  ...devices["Desktop Chrome"],
  ...shared,
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${resolve(
        import.meta.dirname,
        "../vendor/moonshine/audio/two_cities_short.wav"
      )}`,
    ],
  },
};

export default defineConfig<{ macPlatform: boolean; persistentContext: boolean }>({
  testDir: "./specs",
  testIgnore: "sync/**",
  outputDir: resolve(OUTPUT, "test-results"),
  globalSetup: "./support/global-setup.ts",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  retries: 0,
  fullyParallel: true,
  forbidOnly: true,
  workers: Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2))),
  reporter: [["list"], ["html", { outputFolder: resolve(OUTPUT, "report"), open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-first-failure",
    screenshot: "only-on-failure",
    ...(slowMo > 0 ? { launchOptions: { slowMo } } : {}),
    ...shared,
  },
  projects: [
    {
      name: "chromium",
      grepInvert: /@webkit-only|@touch/,
      testIgnore: ["sync/**", AUDIO_SPECS],
      use: chromiumWithFakeMicrophone,
    },
    {
      name: "voice",
      grepInvert: /@webkit-only|@touch/,
      testMatch: AUDIO_SPECS,
      workers: 1,
      use: chromiumWithFakeMicrophone,
    },
    {
      name: "webkit",
      grepInvert: /@chromium-only|@touch/,
      use: { ...devices["Desktop Safari"], ...shared, persistentContext: true },
    },
    {
      name: "firefox",
      grep: /@sandbox/,
      testIgnore: ["sync/**", AUDIO_SPECS],
      use: { ...devices["Desktop Firefox"], ...shared },
    },
    {
      name: "mac-platform",
      grep: /@mac-platform/,
      use: { ...devices["Desktop Chrome"], ...shared, macPlatform: true },
    },
    {
      name: "phone",
      grep: /@touch/,
      use: { ...devices["Pixel 7"], locale: shared.locale, timezoneId: shared.timezoneId },
    },
  ],
});
