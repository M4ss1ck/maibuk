#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildInventory, isGenerated, walkSourceFiles } from "./lib.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const idsIndex = args.indexOf("--ids");
if (idsIndex === -1) {
  console.error("usage: delete.mjs --ids <selection.json> [--apply]");
  process.exit(2);
}

const selection = JSON.parse(readFileSync(resolve(args[idsIndex + 1]), "utf8"));
const selected = new Set(
  (Array.isArray(selection) ? selection : selection.items).map((item) =>
    typeof item === "string" ? item : item.id
  )
);

const roots = ["src", "plugins", "scripts", "e2e", "src-tauri/src"].map((dir) =>
  resolve(root, dir)
);
const files = roots.flatMap((dir) => walkSourceFiles(dir)).filter((file) => !isGenerated(file));

const byFile = new Map();
for (const comment of buildInventory(root, files)) {
  if (!selected.has(comment.id)) continue;
  if (comment.exempt) {
    console.error(`refusing to delete directive or licence comment ${comment.id}`);
    process.exitCode = 1;
    continue;
  }
  const list = byFile.get(comment.file) ?? [];
  list.push(comment);
  byFile.set(comment.file, list);
}

let deleted = 0;
let lines = 0;
for (const [file, comments] of byFile) {
  const path = resolve(root, file);
  const text = readFileSync(path, "utf8");
  const removals = comments
    .map((comment) => removalFor(text, comment))
    .sort((a, b) => b.start - a.start);
  let next = text;
  for (const removal of removals) {
    next = next.slice(0, removal.start) + next.slice(removal.end);
    deleted += 1;
    lines += removal.lines;
  }
  next = next.replace(/\n{3,}/g, "\n\n");
  if (!next.endsWith("\n")) next += "\n";
  if (apply && next !== text) writeFileSync(path, next);
  console.log(`${apply ? "deleted" : "would delete"} ${comments.length} in ${file}`);
}

console.log(`${apply ? "deleted" : "would delete"} ${deleted} comments, ${lines} lines`);
if (!apply) console.log("dry run; pass --apply to write");

function removalFor(text, comment) {
  const lineStart = text.lastIndexOf("\n", comment.start - 1) + 1;
  const lineEnd = text.indexOf("\n", comment.end);
  const before = text.slice(lineStart, comment.start);
  const after = text.slice(comment.end, lineEnd === -1 ? text.length : lineEnd);
  if (comment.ownLine && before.trim() === "" && after.trim() === "") {
    const end = lineEnd === -1 ? text.length : lineEnd + 1;
    return { start: lineStart, end, lines: comment.lineCount };
  }
  if (comment.jsxExpression) {
    const open = text.lastIndexOf("{", comment.start);
    const close = text.indexOf("}", comment.end);
    if (open !== -1 && close !== -1 && text.slice(open + 1, comment.start).trim() === "") {
      return { start: open, end: close + 1, lines: comment.lineCount };
    }
  }
  const start = before.trim() === "" ? lineStart : comment.start;
  return { start, end: comment.end, lines: comment.lineCount };
}
