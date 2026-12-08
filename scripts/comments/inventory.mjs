#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildInventory, isGenerated, walkSourceFiles } from "./lib.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const roots = ["src", "plugins", "scripts", "e2e", "src-tauri/src"].map((dir) =>
  resolve(root, dir)
);

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const out =
  outIndex === -1 ? resolve(root, ".comments-inventory.json") : resolve(args[outIndex + 1]);

const files = roots.flatMap((dir) => walkSourceFiles(dir)).filter((file) => !isGenerated(file));

const comments = buildInventory(root, files).map((comment) => {
  const { fileText, starts, ...rest } = comment;
  return rest;
});

const byCategory = {};
for (const comment of comments) {
  byCategory[comment.category] ??= { comments: 0, lines: 0 };
  byCategory[comment.category].comments += 1;
  byCategory[comment.category].lines += comment.lineCount;
}

const inventory = {
  generatedBy: "scripts/comments/inventory.mjs",
  files: files.length,
  comments: comments.length,
  lines: comments.reduce((sum, comment) => sum + comment.lineCount, 0),
  byCategory,
  byFile: Object.fromEntries(
    Object.entries(groupBy(comments, (comment) => comment.file)).map(([file, items]) => [
      file,
      sumBy(items, (item) => item.lineCount),
    ])
  ),
  items: comments,
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(inventory, null, 2)}\n`);

console.log(`files: ${inventory.files}`);
console.log(`comments: ${inventory.comments}`);
console.log(`comment lines: ${inventory.lines}`);
for (const [category, counts] of Object.entries(byCategory).sort(
  (a, b) => b[1].lines - a[1].lines
)) {
  console.log(
    `  ${category.padEnd(10)} ${String(counts.comments).padStart(6)} comments ${String(counts.lines).padStart(7)} lines`
  );
}
console.log(`wrote ${out}`);

function groupBy(items, key) {
  const groups = {};
  for (const item of items) {
    const group = key(item);
    groups[group] ??= [];
    groups[group].push(item);
  }
  return groups;
}

function sumBy(items, value) {
  return items.reduce((sum, item) => sum + value(item), 0);
}
