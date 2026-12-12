import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function step(label, command, commandArgs, env = {}) {
  console.log(`\n[e2e] ${label}`);
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    console.error(`[e2e] ${label} failed (exit ${result.status ?? result.signal})`);
    process.exit(result.status ?? 1);
  }
}

export function preflight({ allowPlanned }) {
  step("coverage guard", "pnpm", [
    "exec",
    "tsx",
    "e2e/guards/run.ts",
    ...(allowPlanned ? ["--allow-planned"] : []),
  ]);
  step("guard self-tests", "pnpm", ["exec", "tsx", "--test", "e2e/guards/coverage.test.ts"]);
  step("typecheck e2e/", "pnpm", ["exec", "tsc", "--noEmit", "-p", "e2e"]);
}

export function buildWeb({ sourcemap = false, outDir = "e2e/.output/web-dist", env = {} } = {}) {
  if (process.env.E2E_REUSE_BUILD === "1") return;
  step("dictation WASM runtime (build input)", "node", [
    "scripts/fetch-dictation-runtime.mjs",
    "--web",
  ]);
  step(
    `build web target -> ${outDir}`,
    "pnpm",
    [
      "exec",
      "vite",
      "build",
      "--outDir",
      outDir,
      "--emptyOutDir",
      "--logLevel",
      "warn",
      ...(sourcemap ? ["--sourcemap"] : []),
    ],
    {
      VITE_BUILD_TARGET: "web",
      VITE_E2E_BUILTIN_SEED: "1",
      VITE_E2E_ENDPOINT_SEAM: "1",
      VITE_E2E_UPDATE_SEAM: "1",
      ...env,
    }
  );
}

export function wallClock(started) {
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`\n[e2e] wall clock: ${Math.floor(seconds / 60)}m ${seconds % 60}s`);
}
