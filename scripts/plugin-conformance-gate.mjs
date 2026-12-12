#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptDir = import.meta.dirname ?? dirname(fileURLToPath(import.meta.url));
const repoRoot = join(scriptDir, "..");

export const GATE_RESULTS_PATH = join(repoRoot, "docs/research/plugins-conformance.results.json");

export const CARGO_LOCK_PATH = join(repoRoot, "src-tauri/Cargo.lock");

export const WINDOWS_FRAME_PLATFORM = "windows";

export const WINDOWS_FRAME_CHECK_IDS = [
  "frame-no-network",
  "frame-no-tauri-ipc",
  "frame-no-host-dom",
  "frame-theme-tokens",
  "frame-notice-visible",
  "frame-keyboard",
];

const CONFORMANCE_CHECK_STATUSES = new Set(["pass", "fail", "unmeasured"]);

export function checkWindowsFrameRecord(record) {
  const where = `platforms.${WINDOWS_FRAME_PLATFORM}`;
  if (record === null || typeof record !== "object" || Array.isArray(record)) {
    return [`${where} must be an object`];
  }

  const problems = [];
  for (const field of ["ranAt", "appVersion", "commit", "ranBy"]) {
    if (typeof record[field] !== "string" || record[field].trim() === "") {
      problems.push(`${where}.${field} must be a non-empty string`);
    }
  }

  if (record.device !== undefined && typeof record.device !== "string") {
    problems.push(`${where}.device must be a string`);
  }

  const engine = record.engine;
  if (engine === null || typeof engine !== "object" || Array.isArray(engine)) {
    problems.push(`${where}.engine must be an object`);
  } else {
    for (const field of ["name", "version", "userAgent"]) {
      if (typeof engine[field] !== "string") {
        problems.push(`${where}.engine.${field} must be a string`);
      }
    }
  }

  if (record.exit !== 0 && record.exit !== 1) {
    problems.push(`${where}.exit must be 0 or 1`);
  }

  if (!Array.isArray(record.checks)) {
    problems.push(`${where}.checks must be an array`);
    return problems;
  }
  const seen = new Set();
  for (const check of record.checks) {
    if (
      check === null ||
      typeof check !== "object" ||
      Array.isArray(check) ||
      typeof check.id !== "string" ||
      typeof check.detail !== "string" ||
      !CONFORMANCE_CHECK_STATUSES.has(check.status)
    ) {
      problems.push(`${where}.checks has a malformed check (needs id, status, detail)`);
      continue;
    }
    seen.add(check.id);
  }
  for (const id of WINDOWS_FRAME_CHECK_IDS) {
    if (!seen.has(id)) problems.push(`${where}.checks is missing "${id}"`);
  }
  return problems;
}

export const GATED_PACKAGES = ["tauri", "wry"];

export function readCargoLockVersions(text) {
  const versions = new Map();
  let name = null;
  let version = null;
  const flush = () => {
    if (name !== null && GATED_PACKAGES.includes(name)) {
      if (!versions.has(name)) versions.set(name, new Set());
      versions.get(name).add(version);
    }
    name = null;
    version = null;
  };
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "[[package]]") {
      flush();
      continue;
    }
    const nameMatch = trimmed.match(/^name = "(.*)"$/);
    if (nameMatch) name = nameMatch[1];
    const versionMatch = trimmed.match(/^version = "(.*)"$/);
    if (versionMatch) version = versionMatch[1];
  }
  flush();

  const result = {};
  for (const pkg of GATED_PACKAGES) {
    const found = versions.get(pkg);
    if (!found) {
      result[pkg] = null;
    } else if (found.size > 1) {
      throw new Error(`${pkg} appears with two versions in Cargo.lock: ${[...found].join(", ")}`);
    } else {
      result[pkg] = [...found][0];
    }
  }
  return result;
}

export function checkConformanceGate(cargoLockText, resultsJson) {
  let lock;
  try {
    lock = readCargoLockVersions(cargoLockText);
  } catch (error) {
    return { ok: false, problems: [error.message] };
  }

  const stack = resultsJson?.stack ?? {};
  const problems = [];
  for (const pkg of GATED_PACKAGES) {
    const lockVersion = lock[pkg];
    const recorded = stack[pkg];
    if (lockVersion === null) {
      problems.push(`Cargo.lock has no "${pkg}" package`);
    } else if (recorded == null) {
      problems.push(`results have no stack.${pkg}`);
    } else if (lockVersion !== recorded) {
      problems.push(`${pkg}: Cargo.lock has ${lockVersion} but the results recorded ${recorded}`);
    }
  }

  const platforms = resultsJson?.platforms;
  if (platforms !== null && typeof platforms === "object" && !Array.isArray(platforms)) {
    if (Object.hasOwn(platforms, WINDOWS_FRAME_PLATFORM)) {
      problems.push(...checkWindowsFrameRecord(platforms[WINDOWS_FRAME_PLATFORM]));
    }
  }

  return { ok: problems.length === 0, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lockPath = process.argv[2] ?? CARGO_LOCK_PATH;
  const resultsPath = process.argv[3] ?? GATE_RESULTS_PATH;
  const { ok, problems } = checkConformanceGate(
    readFileSync(lockPath, "utf8"),
    JSON.parse(readFileSync(resultsPath, "utf8"))
  );
  if (ok) {
    console.log(`plugin conformance gate: Cargo.lock matches ${resultsPath}`);
  } else {
    for (const problem of problems) console.error(`plugin conformance gate: ${problem}`);
    process.exit(1);
  }
}
