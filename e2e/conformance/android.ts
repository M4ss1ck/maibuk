import { execFile, execFileSync, spawn } from "node:child_process";
import { type Dirent, createWriteStream, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import { ANDROID_PACKAGE, type AndroidDevice, PrerequisiteMissing } from "../frames/android";
import { tauriAndroidTarget } from "@/test/support/plugin-conformance";
import { parseResumedActivity } from "./android-activity";
import {
  errorMessage,
  isRendererKillInfrastructureError,
  sandboxRendererPids,
  waitForRendererGone,
} from "./android-renderer";
import { CONFORMANCE_COLLECTOR_PORT } from "./collector";
import type { RunningApp, RunDir } from "./types";

const run = promisify(execFile);

const ANDROID_ACTIVITY = `${ANDROID_PACKAGE}/.MainActivity`;

const WEBVIEW_PACKAGE = "com.google.android.webview";

const APK_OUTPUT = "src-tauri/gen/android/app/build/outputs/apk";

const RENDERER_RECHECK_ATTEMPTS = 10;
const RENDERER_RECHECK_DELAY_MS = 200;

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

export async function deviceAndroidTarget(serial: string): Promise<string | null> {
  return tauriAndroidTarget(await adb(serial, ["shell", "getprop", "ro.product.cpu.abi"]));
}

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

export async function installAndroidApp(serial: string, apk: string): Promise<void> {
  await adb(serial, ["install", "-r", "-t", apk]);
}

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

export async function launchAndroidApp(options: {
  device: AndroidDevice;
  runDir: RunDir;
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

const ACTIVITY_POLL_INTERVAL_MS = 100;
const ACTIVITY_NOT_RESUMED_TIMEOUT_MS = 5000;

async function waitForActivityNotResumed(device: AndroidDevice): Promise<void> {
  const deadline = Date.now() + ACTIVITY_NOT_RESUMED_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const resumed = parseResumedActivity(await device.shell(["dumpsys", "activity", "activities"]));
    if (!resumed?.startsWith(`${ANDROID_PACKAGE}/`)) return;
    await new Promise((done) => setTimeout(done, ACTIVITY_POLL_INTERVAL_MS));
  }
  throw new Error(
    `${ANDROID_ACTIVITY} never left the resumed state within ${ACTIVITY_NOT_RESUMED_TIMEOUT_MS} ms`
  );
}

export async function backgroundAndKillRenderer(device: AndroidDevice): Promise<void> {
  await device.shell(["input", "keyevent", "KEYCODE_HOME"]);
  await waitForActivityNotResumed(device);

  const listRendererPids = async () =>
    sandboxRendererPids(await device.shell(["ps", "-A", "-o", "PID,NAME"]));

  const pids = await listRendererPids();
  if (pids.length === 0) {
    throw new Error(
      "no WebView renderer process (:sandbox) found after sending the app to the background"
    );
  }
  let killError: unknown;
  let killFailed = false;
  try {
    await device.shell(["su", "0", "kill", "-9", ...pids]);
  } catch (error) {
    if (isRendererKillInfrastructureError(error)) throw error;
    killError = error;
    killFailed = true;
  }
  try {
    await waitForRendererGone(pids, listRendererPids, {
      attempts: RENDERER_RECHECK_ATTEMPTS,
      delayMs: RENDERER_RECHECK_DELAY_MS,
    });
  } catch (error) {
    if (!killFailed) throw error;
    throw new Error(`${errorMessage(error)}; the kill failed: ${errorMessage(killError)}`, {
      cause: killError,
    });
  }
}

export async function relaunchAndroidApp(device: AndroidDevice): Promise<void> {
  await device.shell(["am", "start", "-W", "-n", ANDROID_ACTIVITY]);
}
