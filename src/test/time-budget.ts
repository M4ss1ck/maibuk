import { TEST_TIMEOUT_MS } from "../../scripts/test-timeout.mjs";

export { TEST_TIMEOUT_MS };

export const ASYNC_UTIL_TIMEOUT_MS = 10_000;

export const TIME_BUDGET_HEADROOM = 0.5;

export const TIMEOUT_EXCEPTIONS: Readonly<Record<string, { timeoutMs: number; reason: string }>> = {
  "src/test/integration/tutorial-app.test.tsx": {
    timeoutMs: 120_000,
    reason:
      "the first-launch run walks every Tutorial step to Finish in one test: 35 s on CI, so 60 s leaves no 2x margin",
  },
  "src/test/integration/plugin-tooling.test.ts": {
    timeoutMs: 300_000,
    reason:
      "the slow Plugin lane copies the template, runs setup and a full plugin:check (build, tsc, biome, vitest) as child processes, and builds a built-in for the layout equivalence",
  },
};

export function allowedTimeouts(file: string): number[] {
  const exception = TIMEOUT_EXCEPTIONS[file.replace(/\\/g, "/")];
  return exception ? [TEST_TIMEOUT_MS, exception.timeoutMs] : [TEST_TIMEOUT_MS];
}

export const FIXED_WAIT_BASELINE: Readonly<Record<string, number>> = {
  "src/test/support/frames/probe.ts": 1,
};
