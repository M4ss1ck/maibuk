// `pnpm conformance:plugins`: the Plugin conformance lane (#447, D5). It starts
// the collector, builds the fixture-hostile Plugin, then for each platform
// builds the app with `VITE_PLUGIN_CONFORMANCE=1`, launches it, waits for `/done`
// (or for the app to die), and writes `.bench/plugins-conformance-<platform>.json`.
// Exit 0 all pass, 1 a check failed, 2 it could not measure (no display, no
// device, a build failure, a timeout, an `unmeasured` check). Never in CI: it
// needs a display, a device, or both.
//
// The rules live in `src/test/support/plugin-conformance/` and get unit tests;
// this file is the process and socket shell around them. It uses the collector's
// launch plan (#928): the Android main phase runs every check but T8 (`no-t8`),
// T8's foreground death phase runs T8 alone (`t8-only`), and the relaunches post
// the launch report only (`launch-only`); Linux runs them all. On Android it also
// runs two death phases: the foreground one, where T8 kills the renderer and the
// app restarts itself through ProcessPhoenix, and the background one: background
// the app, kill its WebView renderer with `su`, wait for a quiet exit, relaunch,
// and compare the two launch reports (#922, #928).

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { T8_CHECK_ID } from "@/features/plugins/conformance/checks";
import { CONFORMANCE_COLLECTOR_BASE_URL } from "@/features/plugins/conformance/reporter";
import type {
  ConformanceCheck,
  ConformanceEngine,
  ConformanceLaunchReport,
} from "@/features/plugins/conformance/types";
import {
  PLUGIN_CONFORMANCE_USAGE,
  PluginConformanceUsageError,
  type PluginConformanceOptions,
  parsePluginConformanceArgs,
  platformsFor,
} from "@/test/support/plugin-conformance/args";
import {
  CONFORMANCE_RESULTS_PATH,
  type ConformanceResultsFile,
  type ConformanceStack,
  type PlatformOutcome,
  type PlatformRun,
  type PlatformSummary,
  buildPlatformRun,
  canRecord,
  exitCodeForChecks,
  finalizeRun,
  formatConformanceTable,
  laneExitCode,
  mergePlatformRun,
  mergeRunEngine,
  stackFromCargoLock,
} from "@/test/support/plugin-conformance/report";
import {
  BACKGROUND_DEATH_CHECK_ID,
  backgroundDeathCheck,
  foregroundDeathCheck,
  t8DeathVictim,
} from "@/test/support/plugin-conformance/death";
import {
  FIRST_CONTACT_TIMEOUT_MS,
  type WaitOutcome,
  lastLogLines,
  waitOutcome,
} from "@/test/support/plugin-conformance/wait";
import { CARGO_LOCK_PATH, checkConformanceGate } from "../../scripts/plugin-conformance-gate.mjs";
import {
  type AndroidDevice,
  PrerequisiteMissing,
  claimTestInstall,
  connectDevice,
} from "../frames/android";
import { buildPluginFixtures } from "../support/plugin-fixtures-build";
import { root, wallClock } from "../run-steps.mjs";
import {
  androidWebViewVersion,
  assertOneAdbDevice,
  backgroundAndKillRenderer,
  buildAndroidApp,
  deviceAndroidTarget,
  findDebugApk,
  installAndroidApp,
  launchAndroidApp,
  relaunchAndroidApp,
} from "./android";
import { type ConformanceCollector, startConformanceCollector } from "./collector";
import { assertLinuxPrerequisites, buildLinuxApp, launchLinuxApp } from "./linux";
import type { ConformanceEngineName, RunningApp, RunDir } from "./types";

const POLL_MS = 250;

/** How long the death phase waits for the app process to exit after its renderer dies. */
const DEATH_EXIT_TIMEOUT_MS = 15_000;

/**
 * How long the foreground death phase waits for the reborn app's launch report
 * (#928): the blame window the app waits out first, then the allocation until
 * the system kills the renderer, then the ProcessPhoenix rebirth.
 */
const T8_DEATH_TIMEOUT_MS = 180_000;

/**
 * How many times the foreground death phase tries to measure a renderer death
 * (#1003). The low-memory killer picks between two foreground processes, the app
 * and its renderer; when it takes the app nothing is left to restart it, so that
 * attempt measured no renderer death and is retried. A real recovery miss (the
 * renderer died and the app did not come back) is never retried.
 */
const T8_ATTEMPTS = 3;

function refuse(message: string): never {
  console.error(`[conformance] cannot run: ${message}`);
  process.exit(2);
}

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

function git(args: string[]): string {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

/** Warn — never refuse — when Cargo.lock moved past the recorded results. */
function warnOnGate(cargoLockText: string): void {
  const resultsPath = resolve(root, CONFORMANCE_RESULTS_PATH);
  if (!existsSync(resultsPath)) {
    console.log(
      `[conformance] no recorded results yet (${CONFORMANCE_RESULTS_PATH}); nothing to gate against`
    );
    return;
  }
  const results = JSON.parse(readFileSync(resultsPath, "utf8"));
  const { ok, problems } = checkConformanceGate(cargoLockText, results);
  if (ok) return;
  console.warn(
    "[conformance] Cargo.lock differs from the recorded results (a rerun will refresh it):"
  );
  for (const problem of problems) console.warn(`[conformance]   ${problem}`);
}

interface StartedPlatform {
  app: RunningApp;
  device?: string;
  /** Set on Android: the device the death phase drives (#922). */
  androidDevice?: AndroidDevice;
  stackExtra: Omit<ConformanceStack, "tauri" | "wry">;
}

async function startPlatform(
  platform: ConformanceEngineName,
  options: PluginConformanceOptions,
  runDir: RunDir
): Promise<StartedPlatform> {
  if (platform === "linux") {
    const { webkitgtk } = assertLinuxPrerequisites();
    if (!options.skipBuild) buildLinuxApp({ root, runDir });
    const app = await launchLinuxApp({ root, runDir });
    return { app, stackExtra: { webkitgtk } };
  }

  const serial = await assertOneAdbDevice();
  if (!options.skipBuild) buildAndroidApp({ root, target: await deviceAndroidTarget(serial) });
  const apk = options.apk ?? findDebugApk(root);
  if (!apk) throw new PrerequisiteMissing("no debug APK under the Android build outputs");
  await installAndroidApp(serial, apk);
  const device = await connectDevice();
  await claimTestInstall(device);
  const androidWebView = await androidWebViewVersion(serial);
  const app = await launchAndroidApp({ device, runDir });
  return {
    app,
    device: `${device.model} (${device.abi}, Android ${device.androidVersion})`,
    androidDevice: device,
    stackExtra: { androidWebView },
  };
}

interface PlatformResult {
  platform: ConformanceEngineName;
  outcome: PlatformOutcome;
  leaks: number;
  engine: ConformanceEngine;
  run: PlatformRun;
  stack: ConformanceStack;
}

/** The log file a platform's app writes into the run directory. */
function appLogPath(platform: ConformanceEngineName, runDir: RunDir): string {
  return resolve(runDir.dir, platform === "linux" ? "linux.log" : "logcat-android.txt");
}

/** Prints the tail of the app's captured output so a stalled run is diagnosable. */
function printAppLogTail(platform: ConformanceEngineName, runDir: RunDir): void {
  const path = appLogPath(platform, runDir);
  if (!existsSync(path)) return;
  const tail = lastLogLines(readFileSync(path, "utf8"), 20);
  if (tail === "") return;
  console.warn(`[conformance] ${platform}: last app log lines (${path}):`);
  for (const line of tail.split("\n")) console.warn(`[conformance]   ${line}`);
}

/** The nth launch report the collector saw, waiting up to the timeout, or null. */
async function waitForLaunch(
  collector: ConformanceCollector,
  count: number,
  timeoutMs = FIRST_CONTACT_TIMEOUT_MS
): Promise<ConformanceLaunchReport | null> {
  const startedAt = Date.now();
  for (;;) {
    const launches = collector.state().launches;
    if (launches.length >= count) return launches[count - 1];
    if (Date.now() - startedAt >= timeoutMs) return null;
    await sleep(POLL_MS);
  }
}

/** Whether the app died within the timeout: `!isAlive` polled, never unbounded. */
async function waitForExit(app: RunningApp, timeoutMs: number): Promise<boolean> {
  const startedAt = Date.now();
  for (;;) {
    if (!(await app.isAlive())) return true;
    if (Date.now() - startedAt >= timeoutMs) return false;
    await sleep(POLL_MS);
  }
}

/**
 * The Android foreground death phase (#928): under the native Worker T8 kills the
 * renderer in the foreground, so the app restarts itself through ProcessPhoenix.
 * The phase waits out the blame window and runs T8 alone (`t8-only`), then hands
 * the launch reports before and after the death to `foregroundDeathCheck`. Every
 * wait is bounded, so a missing report fails the check instead of hanging. When
 * the low-memory killer took the app instead of its renderer, the attempt is
 * retried up to `T8_ATTEMPTS` times (#1003).
 */
async function runForegroundDeathPhase(
  device: AndroidDevice,
  runDir: RunDir,
  collector: ConformanceCollector
): Promise<ConformanceCheck> {
  let app: (RunningApp & { pid: number; logPath: string }) | null = null;
  try {
    for (let attempt = 1; attempt <= T8_ATTEMPTS; attempt++) {
      collector.reset();
      // T8 alone: the blame window, then the allocation that kills the renderer.
      collector.setPlan("t8-only");
      console.log(
        `[conformance] android: foreground death phase starting (attempt ${attempt}/${T8_ATTEMPTS})`
      );
      const logName = attempt === 1 ? "logcat-android-t8.txt" : `logcat-android-t8-${attempt}.txt`;
      app = await launchAndroidApp({ device, runDir, logName });
      const { pid, logPath } = app;

      const before = await waitForLaunch(collector, 1);
      // The reborn app posts its report and nothing else; it must not run T8 again.
      collector.setPlan("launch-only");
      const after = await waitForLaunch(collector, 2, T8_DEATH_TIMEOUT_MS);

      // Done with this launch either way; clear it so the finally stop does not
      // run a second time for this attempt.
      await app.stop();
      app = null;

      let victim: "renderer" | "app" | "unknown" = "unknown";
      if (after === null) {
        try {
          victim = t8DeathVictim(readFileSync(logPath, "utf8"), pid);
        } catch {
          victim = "unknown";
        }
      }

      const check = foregroundDeathCheck({ before, after, victim });
      console.log(
        `[conformance] android: foreground death phase ${check.id} ${check.status} (attempt ${attempt}/${T8_ATTEMPTS}): ${check.detail}`
      );

      // Only a killed app is retried: the renderer never died, so nothing was
      // measured. A killed renderer with no rebirth is a real recovery miss.
      if (check.status === "unmeasured" && victim === "app" && attempt < T8_ATTEMPTS) {
        console.log(
          `[conformance] android: the low-memory killer took the app process; retrying the foreground death phase (attempt ${attempt + 1}/${T8_ATTEMPTS})`
        );
        continue;
      }
      return check;
    }
    // T8_ATTEMPTS is at least one, so the loop always returns; this satisfies the
    // type checker.
    throw new Error("the foreground death phase ran no attempt");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(
      `[conformance] android: foreground death phase ${T8_CHECK_ID} unmeasured: ${message}`
    );
    return { id: T8_CHECK_ID, status: "unmeasured", detail: message };
  } finally {
    if (app !== null) await app.stop();
  }
}

/**
 * The Android death phase (#922): launch, take the launch report, background the
 * app, kill its renderer, wait for the quiet exit, relaunch, and hand both
 * reports and the exit fact to `backgroundDeathCheck`. Every wait is bounded, so
 * a missing app or report fails the check instead of hanging the lane.
 */
async function runDeathPhase(
  device: AndroidDevice,
  runDir: RunDir,
  collector: ConformanceCollector
): Promise<ConformanceCheck> {
  let app: RunningApp | null = null;
  try {
    collector.reset();
    // The relaunch posts its launch report only; the background phase runs no check.
    collector.setPlan("launch-only");
    console.log("[conformance] android: death phase starting");
    app = await launchAndroidApp({ device, runDir, logName: "logcat-android-death.txt" });

    const before = await waitForLaunch(collector, 1);
    let processExited = false;
    let after: ConformanceLaunchReport | null = null;
    if (before !== null) {
      await backgroundAndKillRenderer(device);
      processExited = await waitForExit(app, DEATH_EXIT_TIMEOUT_MS);
      if (processExited) {
        // Only a report that arrives after the relaunch counts as `after`.
        const reportsBeforeRelaunch = collector.state().launches.length;
        await relaunchAndroidApp(device);
        after = await waitForLaunch(collector, reportsBeforeRelaunch + 1);
      }
    }

    const check = backgroundDeathCheck({ before, processExited, after });
    console.log(`[conformance] android: death phase ${check.id} ${check.status}: ${check.detail}`);
    return check;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(
      `[conformance] android: death phase ${BACKGROUND_DEATH_CHECK_ID} unmeasured: ${message}`
    );
    return { id: BACKGROUND_DEATH_CHECK_ID, status: "unmeasured", detail: message };
  } finally {
    if (app !== null) await app.stop();
  }
}

async function measurePlatform(
  platform: ConformanceEngineName,
  options: PluginConformanceOptions,
  runDir: RunDir,
  collector: ConformanceCollector,
  cargoLockText: string
): Promise<PlatformResult> {
  collector.reset();
  // Android's main phase runs every check but T8: T8 kills the renderer in the
  // foreground under the native Worker, so the foreground death phase owns it
  // (#928). Linux keeps the default `all`.
  if (platform === "android") collector.setPlan("no-t8");
  const started = await startPlatform(platform, options, runDir);
  console.log(`[conformance] ${platform}: launched; waiting for /done`);

  const launchedAt = Date.now();
  const deadlineMs = options.timeoutMinutes * 60_000;
  let stop: WaitOutcome = { kind: "continue" };
  for (;;) {
    const state = collector.state();
    stop = waitOutcome({
      elapsedMs: Date.now() - launchedAt,
      deadlineMs,
      firstContactMs: FIRST_CONTACT_TIMEOUT_MS,
      done: state.done,
      alive: await started.app.isAlive(),
      requests: state.requests,
    });
    if (stop.kind !== "continue") break;
    await sleep(POLL_MS);
  }

  // Print why the wait ended, then the app's own output, before stopping it.
  if (stop.kind === "first-contact-timeout") {
    console.warn(
      `[conformance] ${platform}: app never contacted the collector within ${FIRST_CONTACT_TIMEOUT_MS / 1000} s`
    );
  } else if (stop.kind === "deadline") {
    console.warn(`[conformance] ${platform}: no /done within ${options.timeoutMinutes} min`);
  } else if (stop.kind === "process-died") {
    console.warn(`[conformance] ${platform}: the app process exited before /done`);
  }
  if (stop.kind !== "done") printAppLogTail(platform, runDir);

  await started.app.stop();

  const state = collector.state();
  const outcome = finalizeRun(state, { processDied: stop.kind === "process-died" });
  if (stop.kind === "first-contact-timeout") {
    // Replaces finalizeRun's "no checks arrived": the app produced no request at
    // all, which is a different failure from a run that started and went quiet.
    outcome.note = "app never contacted the collector";
  }
  // The death phases are Android-only and run after the main phase settled. Their
  // checks fold into the written report; a pass never masks a main-phase failure.
  // The foreground phase runs first: it is the one T8 kills in (#928).
  let leaks = state.leaks;
  if (started.androidDevice !== undefined) {
    for (const runPhase of [runForegroundDeathPhase, runDeathPhase]) {
      const deathCheck = await runPhase(started.androidDevice, runDir, collector);
      // The relaunches run the probe again, so their leaks count too.
      leaks += collector.state().leaks;
      outcome.checks = [...outcome.checks, deathCheck];
      const deathExit = exitCodeForChecks([deathCheck]);
      outcome.exitCode = outcome.exitCode > deathExit ? outcome.exitCode : deathExit;
      if (deathCheck.status !== "pass") {
        outcome.note = `${outcome.note}; death phase: ${deathCheck.detail}`;
      }
    }
  }
  // The engine records the engine's own version — WebKitGTK on Linux, System
  // WebView `versionName` on Android — never the app version (#447 D1). The name
  // and userAgent come from the run that reported them (the first `/progress` or
  // `/result` that carried one), so an Android run that died before `/result`
  // still records the WebView it ran in.
  const engine = mergeRunEngine({
    run: state.engine,
    platform,
    version: started.stackExtra.webkitgtk ?? started.stackExtra.androidWebView,
    userAgent: state.userAgent,
  });
  const ranAt = new Date().toISOString();
  return {
    platform,
    outcome,
    leaks,
    engine,
    run: buildPlatformRun({
      platform,
      engine,
      checks: outcome.checks,
      ranAt,
      exit: outcome.exitCode,
      device: started.device,
      // The Plugin timings (#516) arrive on `/result`; absent on a run that died
      // before `/result`.
      timings: state.result?.timings,
    }),
    stack: stackFromCargoLock(cargoLockText, started.stackExtra),
  };
}

async function main(): Promise<void> {
  let options: PluginConformanceOptions;
  try {
    options = parsePluginConformanceArgs(process.argv.slice(2));
  } catch (error) {
    if (error instanceof PluginConformanceUsageError) {
      console.error(error.message);
      process.exit(2);
    }
    throw error;
  }
  if (options.help) {
    console.log(PLUGIN_CONFORMANCE_USAGE);
    return;
  }

  const startedAt = Date.now();
  const outDir = resolve(root, options.out);
  mkdirSync(outDir, { recursive: true });
  const runDir: RunDir = {
    dir: resolve(root, "e2e/.output/conformance", String(startedAt)),
    configPath: resolve(
      root,
      "e2e/.output/conformance",
      String(startedAt),
      "tauri.conformance.json"
    ),
  };
  mkdirSync(runDir.dir, { recursive: true });

  let collector: ConformanceCollector;
  try {
    collector = await startConformanceCollector();
  } catch (error) {
    refuse(`cannot bind ${CONFORMANCE_COLLECTOR_BASE_URL}: ${(error as Error).message}`);
  }

  const cargoLockText = readFileSync(CARGO_LOCK_PATH, "utf8");
  warnOnGate(cargoLockText);

  // Fail fast (and clearly) for an explicit platform; skip an unavailable one
  // when `all` was asked for.
  const requested = platformsFor(options.platform);
  const platforms: ConformanceEngineName[] = [];
  for (const platform of requested) {
    try {
      if (platform === "linux") assertLinuxPrerequisites();
      else await assertOneAdbDevice();
      platforms.push(platform);
    } catch (error) {
      if (!(error instanceof PrerequisiteMissing)) throw error;
      if (options.platform !== "all") refuse(error.message);
      console.warn(`[conformance] skipping ${platform}: ${error.message}`);
    }
  }
  if (platforms.length === 0) refuse("no platform is available to measure");

  console.log(
    `[conformance] building the fixture-hostile Plugin for ${CONFORMANCE_COLLECTOR_BASE_URL}`
  );
  await buildPluginFixtures({ origin: CONFORMANCE_COLLECTOR_BASE_URL });

  const resultsPath = resolve(root, CONFORMANCE_RESULTS_PATH);
  let results: ConformanceResultsFile | null = existsSync(resultsPath)
    ? (JSON.parse(readFileSync(resultsPath, "utf8")) as ConformanceResultsFile)
    : null;

  const summaries: PlatformSummary[] = [];
  for (const platform of platforms) {
    try {
      const result = await measurePlatform(platform, options, runDir, collector, cargoLockText);
      const outPath = resolve(outDir, `plugins-conformance-${platform}.json`);
      writeFileSync(outPath, `${JSON.stringify(result.run, null, 2)}\n`);
      summaries.push({
        platform,
        outcome: result.outcome,
        leaks: result.leaks,
        engine: result.engine,
        timings: result.run.timings,
      });
      console.log(`[conformance] ${platform}: report at ${outPath}`);

      if (options.record) {
        if (canRecord(result.outcome)) {
          results = mergePlatformRun(
            results,
            platform,
            result.run,
            result.stack,
            new Date().toISOString()
          );
          writeFileSync(resultsPath, `${JSON.stringify(results, null, 2)}\n`);
          console.log(
            `[conformance] recorded ${platform} (exit ${result.outcome.exitCode}) into ${CONFORMANCE_RESULTS_PATH}`
          );
        } else {
          console.warn(
            `[conformance] ${platform} could not be measured; not recorded (exit ${result.outcome.exitCode})`
          );
        }
      }
    } catch (error) {
      // A build, install, launch, or wait failure is "cannot measure" (exit 2),
      // not a crash: the platform is skipped under `all`, refused when asked for
      // by name.
      const message = error instanceof Error ? error.message : String(error);
      if (options.platform !== "all") refuse(message);
      console.warn(`[conformance] skipping ${platform}: ${message}`);
    }
  }

  await collector.close();

  console.log(`\n${formatConformanceTable(summaries)}`);
  console.log(
    `[conformance] repo ${git(["rev-parse", "--short", "HEAD"]) || "unknown"}; app ${readAppVersion()}`
  );
  wallClock(startedAt);
  process.exit(laneExitCode(summaries));
}

function readAppVersion(): string {
  try {
    return JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).version as string;
  } catch {
    return "unknown";
  }
}

await main();
