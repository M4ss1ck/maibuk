#!/usr/bin/env node
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/;
const KNOWN_ENTRIES = new Map([
  ["vite", join("node_modules", "vite", "bin", "vite.js")],
  ["tsc", join("node_modules", "typescript", "bin", "tsc")],
  ["tsx", join("node_modules", "tsx", "dist", "cli.mjs")],
  ["vitest", join("node_modules", "vitest", "vitest.mjs")],
]);

export function parseRunWithEnv(argv) {
  const env = {};
  let index = 0;
  while (index < argv.length) {
    const token = argv[index];
    const match = ASSIGNMENT.exec(token);
    if (match) {
      env[match[1]] = match[2];
      index += 1;
      continue;
    }
    if (token.includes("=")) {
      return { error: `invalid environment assignment "${token}": expected KEY=value` };
    }
    break;
  }
  const command = argv[index];
  if (command === undefined || command === "") {
    return { error: "no command was given: expected [KEY=value ...] <command> [args...]" };
  }
  return { env, command, args: argv.slice(index + 1) };
}

export function resolveCommand(command, rootDir = REPO_ROOT, execPath = process.execPath) {
  if (command === "node") return { file: execPath, args: [] };
  const entry = KNOWN_ENTRIES.get(command);
  if (entry !== undefined) return { file: execPath, args: [join(rootDir, entry)] };
  return { file: command, args: [] };
}

export async function runWithEnv(argv, options = {}) {
  const parsed = parseRunWithEnv(argv);
  if ("error" in parsed) {
    console.error(`run-with-env: ${parsed.error}`);
    return 1;
  }
  const spawnFn = options.spawn ?? spawn;
  const execPath = options.execPath ?? process.execPath;
  const rootDir = options.rootDir ?? REPO_ROOT;
  const resolved = resolveCommand(parsed.command, rootDir, execPath);
  const child = spawnFn(resolved.file, [...resolved.args, ...parsed.args], {
    env: { ...(options.env ?? process.env), ...parsed.env },
    stdio: "inherit",
    shell: false,
  });
  return new Promise((settle) => {
    child.on("error", (error) => {
      console.error(`run-with-env: failed to start "${parsed.command}": ${error.message}`);
      settle(1);
    });
    child.on("close", (code) => settle(code ?? 1));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.exit(await runWithEnv(process.argv.slice(2)));
  } catch (error) {
    console.error(`run-with-env: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
