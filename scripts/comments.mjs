#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "@babel/parser";

export const BASELINE_PATH = "scripts/comment-baseline.json";

const CODE_FILE = /\.(?:[cm]?[jt]sx?|rs|css)$/;

const MARKERS = [
  /^biome-ignore(?:-all|-start|-end)?(?:\s|$)/,
  /^@ts-(?:expect-error|ignore|nocheck|check)\b/,
  /^\/\s*<reference\b/,
  /^@vitest-environment\b/,
  /^[#@]__(?:PURE|NO_SIDE_EFFECTS)__$/,
  /^@vite-ignore$/,
  /^@jsx(?:ImportSource|Runtime|Frag)?\s/,
  /^SAFETY:/,
  /^(?:deprecated-api|command-exempt|time-budget):/,
];

export function isMarker(text) {
  const body = text
    .split("\n")
    .map((line) => line.replace(/^\s*\*+\s?/, ""))
    .join("\n")
    .trim();
  return MARKERS.some((marker) => marker.test(body));
}

function globToRegExp(glob) {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i];
    if (glob.startsWith("**/", i)) {
      out += "(?:.*/)?";
      i += 2;
    } else if (char === "*") out += "[^/]*";
    else if (char === "?") out += "[^/]";
    else out += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}(?:/.*)?$`);
}

export function excludedPatterns(biomeConfig) {
  return (biomeConfig.files?.includes ?? [])
    .filter((pattern) => pattern.startsWith("!"))
    .map((pattern) => globToRegExp(pattern.replace(/^!+/, "")));
}

export function isCheckedFile(path, excluded) {
  return CODE_FILE.test(path) && !excluded.some((pattern) => pattern.test(path));
}

function lineStarts(source) {
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === "\n") starts.push(i + 1);
  return starts;
}

function lineOf(starts, pos) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

function scriptComments(source, file) {
  const plugins = /\.[cm]?ts$/.test(file) ? ["typescript"] : ["typescript", "jsx"];
  let ast;
  try {
    ast = parse(source, {
      sourceType: "unambiguous",
      plugins: [...plugins, "decorators-legacy"],
      errorRecovery: true,
      allowReturnOutsideFunction: true,
      allowAwaitOutsideFunction: true,
      allowImportExportEverywhere: true,
    });
  } catch (error) {
    throw new Error(`${file}: ${error.message}`);
  }
  const containers = [];
  const visit = (node) => {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "JSXExpressionContainer" && node.expression?.type === "JSXEmptyExpression") {
      containers.push({ start: node.start, end: node.end });
    }
    for (const key of Object.keys(node)) {
      if (key === "loc" || key.endsWith("Comments") || key === "comments") continue;
      const value = node[key];
      if (Array.isArray(value)) for (const child of value) visit(child);
      else if (value && typeof value === "object") visit(value);
    }
  };
  visit(ast.program);
  return ast.comments.map((comment) => {
    const raw = source.slice(comment.start, comment.end);
    const container = containers.find((c) => c.start < comment.start && comment.end < c.end);
    return {
      start: comment.start,
      end: comment.end,
      text: raw,
      body: comment.value,
      container: container ?? null,
    };
  });
}

function rustComments(source) {
  const comments = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    const next = source[i + 1];
    if (char === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      const stop = end === -1 ? source.length : end;
      comments.push({ start: i, end: stop, body: source.slice(i + 2, stop) });
      i = stop;
    } else if (char === "/" && next === "*") {
      let depth = 1;
      let j = i + 2;
      while (j < source.length && depth > 0) {
        if (source[j] === "/" && source[j + 1] === "*") {
          depth++;
          j += 2;
        } else if (source[j] === "*" && source[j + 1] === "/") {
          depth--;
          j += 2;
        } else j++;
      }
      comments.push({ start: i, end: j, body: source.slice(i + 2, j - 2) });
      i = j;
    } else if ((char === "r" || char === "b") && !/\w/.test(source[i - 1] ?? "")) {
      const raw = /^b?r(#*)"/.exec(source.slice(i, i + 260));
      if (raw) {
        const close = `"${raw[1]}`;
        const end = source.indexOf(close, i + raw[0].length);
        i = end === -1 ? source.length : end + close.length;
      } else i++;
    } else if (char === '"') {
      let j = i + 1;
      while (j < source.length && source[j] !== '"') j += source[j] === "\\" ? 2 : 1;
      i = j + 1;
    } else if (char === "'") {
      if (next === "\\") {
        let j = i + 2;
        while (j < source.length && source[j] !== "'") j++;
        i = j + 1;
      } else {
        const width = (source.codePointAt(i + 1) ?? 0) > 0xffff ? 2 : 1;
        i = source[i + 1 + width] === "'" ? i + 2 + width : i + 1;
      }
    } else i++;
  }
  return comments.map((c) => ({ ...c, text: source.slice(c.start, c.end), container: null }));
}

function cssComments(source) {
  const comments = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    if (char === "/" && source[i + 1] === "*") {
      const close = source.indexOf("*/", i + 2);
      const end = close === -1 ? source.length : close + 2;
      comments.push({ start: i, end, body: source.slice(i + 2, end - 2) });
      i = end;
    } else if (char === '"' || char === "'") {
      let j = i + 1;
      while (j < source.length && source[j] !== char && source[j] !== "\n") {
        j += source[j] === "\\" ? 2 : 1;
      }
      i = j + 1;
    } else i++;
  }
  return comments.map((c) => ({ ...c, text: source.slice(c.start, c.end), container: null }));
}

export function findComments(source, file) {
  const raw = file.endsWith(".rs")
    ? rustComments(source)
    : file.endsWith(".css")
      ? cssComments(source)
      : scriptComments(source, file);
  const starts = lineStarts(source);
  return raw.map((comment) => {
    const line = lineOf(starts, comment.start);
    return {
      ...comment,
      id: `${file}:${line}:${comment.start - starts[line - 1] + 1}`,
      line,
      endLine: lineOf(starts, Math.max(comment.start, comment.end - 1)),
      marker:
        isMarker(comment.body) && (file.endsWith(".rs") || !/^[\s*]*SAFETY:/.test(comment.body)),
    };
  });
}

export function isGenerated(source) {
  const head = /^(?:#![^\n]*\n)?\s*(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.exec(source)?.[1] ?? "";
  return /\bgenerated (?:by|from|with)\b/i.test(head) && /\bdo not edit\b/i.test(head);
}

export function countComments(source, file) {
  return findComments(source, file).filter((comment) => !comment.marker).length;
}

function lineBounds(source, start, end) {
  const lineStart = source.lastIndexOf("\n", start - 1) + 1;
  const newline = source.indexOf("\n", end);
  const lineEnd = newline === -1 ? source.length : newline;
  return { lineStart, lineEnd };
}

function blankLineAt(source, pos) {
  if (pos >= source.length) return null;
  const newline = source.indexOf("\n", pos);
  const end = newline === -1 ? source.length : newline + 1;
  return source.slice(pos, end).trim() === "" ? end : null;
}

function wholeLineRuns(lines, bodyStart, source) {
  const merged = [];
  for (const [start, end] of lines.sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged.map(([start, end]) => {
    const previous = source.lastIndexOf("\n", start - 2) + 1;
    const opensFile = start <= bodyStart;
    const afterBlank = opensFile || source.slice(previous, start).trim() === "";
    const blankEnd = afterBlank ? blankLineAt(source, end) : null;
    return [start, blankEnd ?? end, ""];
  });
}

export function stripComments(source, file, shouldStrip = (comment) => !comment.marker) {
  const bodyStart = /^#![^\n]*\n/.exec(source)?.[0].length ?? 0;
  const ranges = [];
  const lines = [];
  for (const comment of findComments(source, file)) {
    if (comment.marker || !shouldStrip(comment)) continue;
    const { start, end } = comment.container ?? comment;
    const { lineStart, lineEnd } = lineBounds(source, start, end);
    const before = source.slice(lineStart, start);
    const after = source.slice(end, lineEnd);
    const leading = before.length - before.trimEnd().length;
    const trailing = after.length - after.trimStart().length;
    if (before.trim() === "" && after.trim() === "") {
      lines.push([lineStart, lineEnd === source.length ? lineEnd : lineEnd + 1]);
    } else if (comment.container) {
      ranges.push([start, end, ""]);
    } else if (after.trim() === "") {
      ranges.push([start - leading, end, ""]);
    } else if (before.trim() === "") {
      ranges.push([start, end + trailing, ""]);
    } else {
      const replacement = source.slice(start, end).includes("\n") ? "\n" : " ";
      ranges.push([start - leading, end + trailing, replacement]);
    }
  }
  ranges.push(...wholeLineRuns(lines, bodyStart, source));
  ranges.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let out = source;
  let floor = Number.POSITIVE_INFINITY;
  for (const [start, end, replacement] of ranges) {
    const stop = Math.min(end, floor);
    if (stop <= start) continue;
    out = out.slice(0, start) + replacement + out.slice(stop);
    floor = start;
  }
  return out;
}

export const CATEGORIES = ["tautology", "stale", "excuse", "decision", "contract"];

export const CONTRACT_ROOT = "src/plugin-sdk/";

const CONTRACT_TARGET =
  /^(?:api-table|ui-table|docs\/plugins\/(?!api-reference\.md$|ui-reference\.md$)[\w-]+\.md)$/;

export function classificationProblems(ids, rows) {
  const problems = [];
  const expected = new Set(ids);
  const seen = new Set();
  for (const row of rows) {
    const where = row.id ?? "(row without id)";
    if (!expected.has(row.id)) problems.push(`${where}: not in the slice`);
    else if (seen.has(row.id)) problems.push(`${where}: classified twice`);
    seen.add(row.id);
    if (!CATEGORIES.includes(row.category)) {
      problems.push(`${where}: unknown category ${JSON.stringify(row.category)}`);
    } else if (row.category === "contract") {
      if (!row.id?.startsWith(CONTRACT_ROOT)) {
        problems.push(`${where}: contract is only for comments under ${CONTRACT_ROOT}`);
      }
      if (row.target !== undefined && !CONTRACT_TARGET.test(row.target)) {
        problems.push(
          `${where}: contract target ${JSON.stringify(row.target)} is not api-table, ui-table, or a hand-written docs/plugins page`
        );
      }
    }
  }
  for (const id of ids) if (!seen.has(id)) problems.push(`${id}: not classified`);
  return problems;
}

export function ratchetProblems(counts, baseline) {
  const problems = [];
  for (const [file, count] of Object.entries(counts)) {
    const allowed = baseline[file] ?? 0;
    if (count > allowed) {
      problems.push(`${file}: ${count} comments, the baseline allows ${allowed}`);
    } else if (count < allowed) {
      problems.push(`${file}: ${count} comments, below the baseline's ${allowed}`);
    }
  }
  for (const file of Object.keys(baseline)) {
    if (!(file in counts)) problems.push(`${file}: in the baseline but no longer checked`);
  }
  return problems.sort();
}

export function tightenedBaseline(counts, baseline) {
  const next = {};
  for (const file of Object.keys(counts).sort()) {
    const count = Math.min(counts[file], baseline[file] ?? 0);
    if (count > 0) next[file] = count;
  }
  return next;
}

export function linesShed(before, after) {
  return before.split("\n").length - after.split("\n").length;
}

function repoRoot() {
  return resolve(fileURLToPath(import.meta.url), "../..");
}

function checkedFiles(root) {
  const biome = JSON.parse(readFileSync(resolve(root, "biome.json"), "utf8"));
  const excluded = excludedPatterns(biome);
  return execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\n")
    .filter((file) => file && isCheckedFile(file, excluded) && existsSync(resolve(root, file)));
}

function underPaths(files, paths) {
  if (paths.length === 0) return files;
  const prefixes = paths.map((path) => path.replace(/\/$/, ""));
  return files.filter((file) => prefixes.some((p) => file === p || file.startsWith(`${p}/`)));
}

function readBaseline(root) {
  const path = resolve(root, BASELINE_PATH);
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
}

function writeBaseline(root, baseline) {
  writeFileSync(resolve(root, BASELINE_PATH), `${JSON.stringify(baseline, null, 2)}\n`);
}

function sources(root, files) {
  return files.flatMap((file) => {
    const source = readFileSync(resolve(root, file), "utf8");
    return isGenerated(source) ? [] : [{ file, source }];
  });
}

function countAll(root, files) {
  const counts = {};
  for (const { file, source } of sources(root, files)) counts[file] = countComments(source, file);
  return counts;
}

const USAGE = `pnpm lint:comments [command]

  check               the ratchet: no file gains comments, and the baseline stays tight
  update              lowers the baseline to the current counts (never raises it)
  seed                writes the first baseline; refuses when one exists
  list [paths...]     every comment under paths as JSON lines: id, marker, text
  verify <slice> <outputs...>  every slice comment classified once, contract only in src/plugin-sdk/
  strip <ids-file>    deletes the comments whose ids are listed, one per line
  strip-all [paths]   deletes every comment under paths except markers
  estimate [paths]    lines a full deletion would shed, without writing
`;

function main() {
  const root = repoRoot();
  const [command = "check", ...rest] = process.argv.slice(2);
  const files = checkedFiles(root);
  if (command === "check") {
    const problems = ratchetProblems(countAll(root, files), readBaseline(root));
    if (problems.length === 0) {
      console.log(`[comments] ${files.length} files within the comment baseline`);
      return;
    }
    for (const problem of problems) console.error(problem);
    console.error(
      `\n[comments] ${problems.length} file(s) off the baseline. Code carries no comments: delete new ones (decisions go to docs/adr/, hacks to an issue). After deleting, run \`pnpm lint:comments update\`.`
    );
    process.exit(1);
  }
  if (command === "seed") {
    if (existsSync(resolve(root, BASELINE_PATH))) {
      console.error(`[comments] ${BASELINE_PATH} exists; seed only starts a ratchet`);
      process.exit(1);
    }
    const counts = countAll(root, files);
    writeBaseline(root, Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0)));
    console.log(`[comments] seeded ${BASELINE_PATH}`);
    return;
  }
  if (command === "update") {
    const baseline = readBaseline(root);
    const next = tightenedBaseline(countAll(root, files), baseline);
    writeBaseline(root, next);
    const total = (b) => Object.values(b).reduce((sum, n) => sum + n, 0);
    console.log(`[comments] baseline ${total(baseline)} -> ${total(next)} comments`);
    return;
  }
  if (command === "verify") {
    const [slicePath, ...outputs] = rest;
    if (!slicePath || outputs.length === 0)
      throw new Error("verify needs a slice file and outputs");
    const ids = readFileSync(slicePath, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((row) => !row.marker)
      .map((row) => row.id);
    const rows = outputs.flatMap((path) => JSON.parse(readFileSync(path, "utf8")));
    const problems = classificationProblems(ids, rows);
    for (const problem of problems) console.error(problem);
    if (problems.length > 0) process.exit(1);
    console.log(`[comments] ${ids.length} comments classified once each`);
    return;
  }
  if (command === "list") {
    for (const { file, source } of sources(root, underPaths(files, rest))) {
      for (const comment of findComments(source, file)) {
        console.log(JSON.stringify({ id: comment.id, marker: comment.marker, text: comment.text }));
      }
    }
    return;
  }
  if (command === "strip" || command === "strip-all" || command === "estimate") {
    let ids = null;
    let scope = rest;
    if (command === "strip") {
      if (!rest[0]) throw new Error("strip needs a file of comment ids");
      ids = new Set(
        readFileSync(rest[0], "utf8")
          .split("\n")
          .map((id) => id.trim())
          .filter(Boolean)
      );
      scope = [...new Set([...ids].map((id) => id.replace(/:\d+:\d+$/, "")))];
    }
    let shed = 0;
    let removed = 0;
    let changed = 0;
    for (const { file, source } of sources(root, underPaths(files, scope))) {
      const strip = (comment) => {
        const hit = ids === null || ids.has(comment.id);
        if (hit && !comment.marker) removed++;
        return hit;
      };
      const out = stripComments(source, file, strip);
      if (out === source) continue;
      changed++;
      shed += linesShed(source, out);
      if (command !== "estimate") writeFileSync(resolve(root, file), out);
    }
    console.log(
      JSON.stringify({
        files: changed,
        comments: removed,
        linesShed: shed,
        written: command !== "estimate",
      })
    );
    return;
  }
  console.log(USAGE);
  process.exit(command === "help" || command === "--help" ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
