import { execFileSync, spawn } from "node:child_process";
import { createWriteStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { conformanceConfigOverride } from "@/test/support/plugin-conformance/csp";
import { PrerequisiteMissing } from "../frames/android";
import type { RunningApp, RunDir } from "./types";

export const LINUX_BINARY = "src-tauri/target/debug/maibuk";

export const LINUX_RELEASE_BINARY = "src-tauri/target/release/maibuk";

export function linuxBinaryFor(release: boolean): string {
  return release ? LINUX_RELEASE_BINARY : LINUX_BINARY;
}

const TAURI_CONFIG = "src-tauri/tauri.conf.json";

const WEBKITGTK_PACKAGES = ["webkit2gtk-4.1", "webkit2gtk-4.0"] as const;

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

export function webkitgtkVersion(): string | null {
  for (const pkg of WEBKITGTK_PACKAGES) {
    try {
      const version = execFileSync("pkg-config", ["--modversion", pkg], {
        encoding: "utf8",
      }).trim();
      if (version !== "") return version;
    } catch {}
  }
  return null;
}

export function assertLinuxPrerequisites(): { webkitgtk: string } {
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    throw new PrerequisiteMissing(
      "no DISPLAY or WAYLAND_DISPLAY: a WebKitGTK window needs a display"
    );
  }
  const webkitgtk = webkitgtkVersion();
  if (webkitgtk === null) {
    throw new PrerequisiteMissing(
      "no WebKitGTK development package: install libwebkit2gtk-4.1-dev (pkg-config webkit2gtk-4.1)"
    );
  }
  return { webkitgtk };
}

export function buildLinuxApp(options: {
  root: string;
  runDir: RunDir;
  env?: Record<string, string>;
  release?: boolean;
  configOverride?: (base: unknown) => unknown;
}): void {
  const base = JSON.parse(readFileSync(resolve(options.root, TAURI_CONFIG), "utf8"));
  const override = options.configOverride ?? conformanceConfigOverride;
  writeFileSync(options.runDir.configPath, `${JSON.stringify(override(base), null, 2)}\n`);
  execFileSync(
    "pnpm",
    [
      "tauri",
      "build",
      ...(options.release ? [] : ["--debug"]),
      "--no-bundle",
      "--config",
      options.runDir.configPath,
    ],
    {
      cwd: options.root,
      stdio: "inherit",
      env: { ...process.env, ...(options.env ?? { VITE_PLUGIN_CONFORMANCE: "1" }) },
    }
  );
}

export async function launchLinuxApp(options: {
  root: string;
  runDir: RunDir;
  binary?: string;
  env?: NodeJS.ProcessEnv;
  logName?: string;
}): Promise<RunningApp> {
  const binary = resolve(options.root, options.binary ?? LINUX_BINARY);
  if (!existsSync(binary)) {
    throw new PrerequisiteMissing(
      `no Linux binary at ${options.binary ?? LINUX_BINARY}: build without --skip-build`
    );
  }
  const log = createWriteStream(resolve(options.runDir.dir, options.logName ?? "linux.log"));
  const child = spawn(binary, [], {
    cwd: options.root,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: options.env ?? { ...process.env },
  });
  child.stdout?.pipe(log);
  child.stderr?.pipe(log);
  let exited = false;
  child.once("exit", () => {
    exited = true;
    log.end();
  });

  const signal = (name: NodeJS.Signals) => {
    if (child.pid === undefined) return;
    try {
      process.kill(-child.pid, name);
    } catch {}
  };

  return {
    isAlive: async () => !exited,
    async stop() {
      if (exited) return;
      signal("SIGTERM");
      const deadline = Date.now() + 5_000;
      while (!exited && Date.now() < deadline) await sleep(100);
      if (!exited) {
        signal("SIGKILL");
        await sleep(200);
      }
      log.end();
    },
  };
}
