#!/usr/bin/env node
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TEST_ROOTS = ["src/test", "plugins", "templates"];

const REPO_READ_IMPORT =
  /\bfrom\s+["'](?:node:)?fs(?:\/promises)?["']|\bfrom\s+["'][./]*(?:e2e\/guards|scripts)\/|\bfrom\s+["'][./]*support\/entry-graph["']/;

export function readsRepoFiles(source) {
  return REPO_READ_IMPORT.test(source);
}

function testFiles(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === "dist") return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return testFiles(path);
    return /\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

export function guardTests(root) {
  return TEST_ROOTS.flatMap((dir) => testFiles(join(root, dir)))
    .filter((path) => readsRepoFiles(readFileSync(path, "utf8")))
    .map((path) => relative(root, path).split("\\").join("/"))
    .sort();
}

function main() {
  const root = resolve(fileURLToPath(import.meta.url), "../..");
  const args = process.argv.slice(2);
  const files = guardTests(root);
  if (args.includes("--list")) {
    for (const file of files) console.log(file);
    return;
  }
  console.log(`[guards] ${files.length} test files read the repo from disk`);
  const child = spawn("pnpm", ["exec", "vitest", "run", ...files, ...args], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  child.on("close", (code) => process.exit(code ?? 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
