// The conformance lane's Android engine (#447, D5): build the debug APK with the
// test-only flag, install it, forward the collector's port, launch the app, and
// watch it with `pidof`. It reuses the frame-rate lane's device helpers
// (`connectDevice`, `claimTestInstall`, `PrerequisiteMissing`) so a conformance
// run never touches an author's Library.

import { execFile, execFileSync, spawn } from "node:child_process";
import { type Dirent, createWriteStream, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import { ANDROID_PACKAGE, type AndroidDevice, PrerequisiteMissing } from "../frames/android";
import { tauriAndroidTarget } from "@/test/support/plugin-conformance";
import { CONFORMANCE_COLLECTOR_PORT } from "./collector";
import type { RunningApp, RunDir } from "./types";

const run = promisify(execFile);

/** The main activity the launcher starts. */
const ANDROID_ACTIVITY = `${ANDROID_PACKAGE}/.MainActivity`;

/** The System WebView package the stack records the version of. */
const WEBVIEW_PACKAGE = "com.google.android.webview";

/** The debug APK output root `tauri android build --debug` writes under. */
const APK_OUTPUT = "src-tauri/gen/android/app/build/outputs/apk";

async function adb(serial: string | undefined, args: string[]): Promise<string> {
  const full = serial ? ["-s", serial, ...args] : args;
  try {
    const { stdout } = await run("adb", full, { maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    const e = error as NodeJS.ErrnoException & { stderr?: string };
    if (e.code === "ENOENT") throw new PrerequisiteMissing("adb not found on PATH");
    throw new PrerequisiteMissing(`adb ${full.join(" ")} failed: ${e.stderr?.trim() || e.message}`);
  }
}

/** The one connected adb device, or ANDROID_SERIAL; refuses otherwise. */
export async function assertOneAdbDevice(): Promise<string> {
  const listed = (await adb(undefined, ["devices"]))
    .split("\n")
    .slice(1)
    .filter((line) => line.endsWith("\tdevice"))
    .map((line) => line.split("\t")[0]);
  const serial = process.env.ANDROID_SERIAL ?? (listed.length === 1 ? listed[0] : undefined);
  if (!serial || !listed.includes(serial)) {
    throw new PrerequisiteMissing(
      `expected exactly one adb device (or ANDROID_SERIAL), found ${listed.length}`
    );
  }
  return serial;
}

/** The device's Tauri build target, from its primary ABI (null: build every target). */
export async function deviceAndroidTarget(serial: string): Promise<string | null> {
  return tauriAndroidTarget(await adb(serial, ["shell", "getprop", "ro.product.cpu.abi"]));
}

/**
 * Builds the debug APK with `VITE_PLUGIN_CONFORMANCE=1` (or `env`), for one
 * target when known.
 */
export function buildAndroidApp(options: {
  root: string;
  target: string | null;
  env?: Record<string, string>;
}): void {
  const target = options.target ? ["--target", options.target] : [];
  execFileSync("pnpm", ["tauri", "android", "build", "--debug", "--apk", ...target], {
    cwd: options.root,
    stdio: "inherit",
    env: { ...process.env, ...(options.env ?? { VITE_PLUGIN_CONFORMANCE: "1" }) },
  });
}

/** The newest debug APK under the build outputs, or null when there is none. */
export function findDebugApk(root: string): string | null {
  const found: string[] = [];
  const stack = [resolve(root, APK_OUTPUT)];
  while (stack.length > 0) {
    const dir = stack.pop() as string;
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (entry.name.endsWith(".apk") && path.split(/[\\/]/).includes("debug"))
        found.push(path);
    }
  }
  found.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return found[0] ?? null;
}

/** Installs the APK over the existing debug build, keeping its Library. */
export async function installAndroidApp(serial: string, apk: string): Promise<void> {
  await adb(serial, ["install", "-r", "-t", apk]);
}

/** The System WebView package version, from `dumpsys package`. */
export async function androidWebViewVersion(serial: string): Promise<string> {
  const dump = await adb(serial, ["shell", "dumpsys", "package", WEBVIEW_PACKAGE]);
  const match = dump.match(/versionName=(\S+)/);
  return match?.[1] ?? "unknown";
}

async function waitForPid(device: AndroidDevice): Promise<number> {
  for (let i = 0; i < 50; i++) {
    const pid = Number(
      (await device.shell(["pidof", ANDROID_PACKAGE]).catch(() => "")).trim().split(" ")[0]
    );
    if (pid > 0) return pid;
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new PrerequisiteMissing(`${ANDROID_PACKAGE} did not start`);
}

/**
 * Forwards the collector's port, starts a logcat capture, launches the app, and
 * returns a handle whose `isAlive` is `pidof` on the device, plus the app's pid
 * and the logcat file path so a caller can attribute a death to a process.
 */
export async function launchAndroidApp(options: {
  device: AndroidDevice;
  runDir: RunDir;
  /** The logcat file name under the run directory (default `logcat-android.txt`). */
  logName?: string;
}): Promise<RunningApp & { pid: number; logPath: string }> {
  const { device } = options;
  await adb(device.serial, [
    "reverse",
    `tcp:${CONFORMANCE_COLLECTOR_PORT}`,
    `tcp:${CONFORMANCE_COLLECTOR_PORT}`,
  ]);

  const logName = options.logName ?? "logcat-android.txt";
  const log = createWriteStream(resolve(options.runDir.dir, logName));
  const logcat = spawn("adb", ["-s", device.serial, "logcat", "-v", "time"], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  logcat.stdout?.pipe(log);
  logcat.stderr?.pipe(log);

  await device.shell(["am", "start", "-W", "-n", ANDROID_ACTIVITY]);
  const pid = await waitForPid(device);

  return {
    pid,
    logPath: resolve(options.runDir.dir, logName),
    isAlive: async () =>
      (await device.shell(["pidof", ANDROID_PACKAGE]).catch(() => "")).trim() !== "",
    async stop() {
      await device.shell(["am", "force-stop", ANDROID_PACKAGE]).catch(() => "");
      // Unpipe first: logcat can still flush after SIGTERM, and a write to the
      // ended file is an unhandled error that crashes the lane (seen once the
      // death phase kept the lane running past the main phase's stop, #922).
      logcat.stdout?.unpipe(log);
      logcat.stderr?.unpipe(log);
      logcat.kill("SIGTERM");
      log.end();
      await adb(device.serial, ["reverse", "--remove", `tcp:${CONFORMANCE_COLLECTOR_PORT}`]).catch(
        () => ""
      );
    },
  };
}

/**
 * Sends Maibuk to the background and kills its WebView renderer (#922). Assumes
 * Maibuk is the only WebView app running, which holds on the lane's AVDs: every
 * `:sandbox` process seen by `ps` is its renderer. The match is `:sandbox`, not
 * `:sandboxed_process`, because API 26's `ps` cuts names at 27 characters
 * (`com.android.webview:sandboxe`). Uses `su` rather than `adb root`, which
 * would restart adbd; the emulator lane's Google APIs AVDs have `su`.
 */
export async function backgroundAndKillRenderer(device: AndroidDevice): Promise<void> {
  await device.shell(["input", "keyevent", "KEYCODE_HOME"]);
  // Let the Activity stop being resumed before the renderer is torn down.
  await new Promise((done) => setTimeout(done, 1000));

  const pids = (await device.shell(["ps", "-A", "-o", "PID,NAME"]))
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(([pid, name]) => /^\d+$/.test(pid ?? "") && (name ?? "").includes(":sandbox"))
    .map(([pid]) => pid);
  if (pids.length === 0) {
    throw new Error(
      "no WebView renderer process (:sandbox) found after sending the app to the background"
    );
  }
  // Best effort: a renderer the system reclaimed between `ps` and `kill` makes
  // `kill` exit 1. A renderer that survives shows up as the app not exiting.
  await device.shell(["su", "0", "kill", "-9", ...pids]).catch(() => "");
}

/** Starts the app again after its renderer died, waiting for the Activity. */
export async function relaunchAndroidApp(device: AndroidDevice): Promise<void> {
  await device.shell(["am", "start", "-W", "-n", ANDROID_ACTIVITY]);
}
