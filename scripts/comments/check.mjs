#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildInventory, isGenerated, walkSourceFiles } from "./lib.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const update = args.includes("--update");
const asJson = args.includes("--json");
const baselineIndex = args.indexOf("--baseline");
const baselinePath =
  baselineIndex === -1
    ? resolve(root, "scripts/comments/baseline.json")
    : resolve(root, args[baselineIndex + 1]);

const roots = ["src", "plugins", "scripts", "e2e", "src-tauri/src"].map((dir) =>
  resolve(root, dir)
);

const files = roots.flatMap((dir) => walkSourceFiles(dir)).filter((file) => !isGenerated(file));
const comments = buildInventory(root, files).filter((comment) => !comment.exempt);

const baseline = readBaseline(baselinePath);
const ledger = new Set();
for (const [file, hashes] of Object.entries(baseline.files)) {
  for (const hash of hashes) ledger.add(`${file}\0${hash}`);
}

const violations = comments.filter((comment) => !ledger.has(`${comment.file}\0${comment.hash}`));

const current = new Map();
for (const comment of comments) {
  const list = current.get(comment.file) ?? [];
  list.push(comment.hash);
  current.set(comment.file, list);
}
const retired = [];
for (const [file, hashes] of Object.entries(baseline.files)) {
  const present = new Set(current.get(file) ?? []);
  for (const hash of hashes) {
    if (!present.has(hash)) retired.push({ file, hash });
  }
}

const summary = {
  comments: comments.length,
  ledger: ledger.size,
  violations: violations.length,
  retired: retired.length,
};

if (update) {
  const next = { version: 1, files: {} };
  for (const [file, hashes] of [...current.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    next.files[file] = hashes.sort();
  }
  writeFileSync(baselinePath, `${JSON.stringify(next, null, 2)}\n`);
  if (!asJson) {
    console.log(
      `[comments] wrote ${Object.keys(next.files).length} files, ${comments.length} comments to ${relative(root, baselinePath)}`
    );
  }
  process.exit(0);
}

if (asJson) {
  console.log(JSON.stringify({ ...summary, violations, retired }, null, 2));
}

if (violations.length) {
  for (const violation of violations) {
    console.error(
      `[comments] ${violation.file}:${violation.startLine} new comment (delete it; put a decision in docs/adr/)\n  ${oneLine(violation.normalised)}`
    );
  }
  console.error(
    `\n[comments] ${violations.length} new comment(s). Comments are banned: express the why through names, tests, or an ADR (docs/adr/), and keep only tool directives.`
  );
}

if (retired.length) {
  if (!violations.length)
    console.error("[comments] the ledger holds entries that no longer exist:");
  for (const entry of retired.slice(0, 20)) {
    console.error(`  ${entry.file} ${entry.hash}`);
  }
  if (retired.length > 20) console.error(`  …and ${retired.length - 20} more`);
  console.error("[comments] run `pnpm check:comments --update` after deleting comments.");
}

if (violations.length || retired.length) process.exit(1);

if (!asJson) {
  console.log(
    `[comments] ratchet holds: ${comments.length} comments in ${current.size} files, 0 new`
  );
}

function readBaseline(path) {
  if (!existsSync(path)) return { version: 1, files: {} };
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed.files !== "object" || parsed.files === null) {
      throw new Error("missing files map");
    }
    return parsed;
  } catch (error) {
    console.error(`[comments] unreadable baseline ${path}: ${error.message}`);
    process.exit(2);
  }
}

function oneLine(text) {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 140 ? `${line.slice(0, 137)}...` : line;
}
