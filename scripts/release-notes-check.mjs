import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EN_PLUGIN_PREFIX = /^(.{1,40}?) [Pp]lugin: /;
const OTHER_PLUGIN_PREFIX = /^[Pp]lugin (.{1,40}?): /;
const ENGLISH_API = "Plugin API: ";
const OTHER_API = "API de Plugin: ";
const MAX_BULLET_LENGTH = 140;

function splitOutsideParens(text) {
  const entries = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") {
      depth++;
    } else if (text[i] === ")") {
      depth = Math.max(0, depth - 1);
    } else if (text[i] === "," && depth === 0) {
      entries.push(text.slice(start, i));
      start = i + 1;
    }
  }
  entries.push(text.slice(start));
  return entries;
}

export function parseTermsFile(text) {
  const banned = new Set();
  for (const line of text.split(/\r?\n/)) {
    const entry = line.split("#", 1)[0].trim();
    if (entry) banned.add(entry.toLowerCase());
  }
  return [...banned];
}

export function parseAvoidTerms(glossaryText) {
  const defined = new Set(
    [...glossaryText.matchAll(/^\*\*(.+?)\*\*:/gm)].map((match) => match[1].toLowerCase())
  );
  const banned = new Set();
  for (const line of glossaryText.split(/\r?\n/)) {
    if (!line.startsWith("_Avoid_:")) continue;
    for (const part of splitOutsideParens(line.slice("_Avoid_:".length))) {
      let entry = part
        .trim()
        .replace(/^and\s+/i, "")
        .trim();
      if (!entry || entry.includes("(") || /\sfor\s/i.test(entry)) continue;
      const quotes = entry.match(/"/g)?.length ?? 0;
      if (quotes > 0) {
        if (quotes !== 2 || !entry.startsWith('"') || !entry.endsWith('"')) continue;
        entry = entry.slice(1, -1).trim();
      }
      const term = entry.toLowerCase();
      if (/\s/.test(term) && !defined.has(term)) banned.add(term);
    }
  }
  return [...banned];
}

export function loadContext(root = REPO_ROOT) {
  const terms = parseTermsFile(
    readFileSync(join(root, "scripts/lib/release-notes-terms.txt"), "utf8")
  );
  const glossary = readFileSync(join(root, "GLOSSARY.md"), "utf8");
  const banned = [...new Set([...terms, ...parseAvoidTerms(glossary)])];
  const ids = JSON.parse(readFileSync(join(root, "plugins/builtins.json"), "utf8")).plugins;
  const plugins = ids.map(
    (id) => JSON.parse(readFileSync(join(root, "plugins", id, "manifest.json"), "utf8")).name
  );
  return { plugins, banned };
}

function classify(body, lang, ctx) {
  const api = lang === "en" ? ENGLISH_API : OTHER_API;
  if (body.startsWith(api)) return { kind: "api", name: null, prefixError: null };

  if (lang === "en") {
    const match = EN_PLUGIN_PREFIX.exec(body);
    if (match) {
      const name = match[1];
      let prefixError = null;
      if (body[name.length + 1] !== "P") {
        prefixError = 'use "Plugin" with a capital P';
      } else if (!ctx.plugins.includes(name)) {
        prefixError = `"${name}" is not a Built-in Plugin name`;
      }
      return { kind: "plugin", name, prefixError };
    }
    if (/^Plugin .{1,40}?: /.test(body)) {
      return { kind: "maibuk", name: null, prefixError: 'use "<Name> Plugin: " in English' };
    }
    return { kind: "maibuk", name: null, prefixError: null };
  }

  const match = OTHER_PLUGIN_PREFIX.exec(body);
  if (match) {
    const name = match[1];
    let prefixError = null;
    if (!body.startsWith("Plugin ")) {
      prefixError = 'use "Plugin" with a capital P';
    } else if (!ctx.plugins.includes(name)) {
      prefixError = `"${name}" is not a Built-in Plugin name`;
    }
    return { kind: "plugin", name, prefixError };
  }
  if (EN_PLUGIN_PREFIX.test(body)) {
    return { kind: "maibuk", name: null, prefixError: 'use "Plugin <Name>: " in this language' };
  }
  return { kind: "maibuk", name: null, prefixError: null };
}

function orderViolations(entries) {
  const violations = [];
  let stage = 0;
  let previous = null;
  for (const entry of entries) {
    const kind = entry.prefixError ? "maibuk" : entry.kind;
    const rank = kind === "api" ? 2 : kind === "plugin" ? 1 : 0;
    if (rank < stage) {
      violations.push({
        bullet: entry.line,
        rule: "order",
        message:
          rank === 1
            ? "Plugin bullets come before the Plugin API bullet"
            : "Maibuk bullets come before Plugin and Plugin API bullets",
      });
      continue;
    }
    if (rank === 1) {
      const lower = entry.name.toLowerCase();
      if (previous && lower < previous.lower) {
        violations.push({
          bullet: entry.line,
          rule: "order",
          message: `Plugin bullets go in alphabetical order: "${entry.name}" comes after "${previous.name}"`,
        });
      }
      previous = { name: entry.name, lower };
    }
    stage = rank;
  }
  return violations;
}

function wordPattern(term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i");
}

export function checkSection(text, lang, ctx) {
  const violations = [];
  const patterns =
    lang === "en" ? ctx.banned.filter(Boolean).map((term) => [term, wordPattern(term)]) : [];
  let entries = [];
  const flush = () => {
    violations.push(...orderViolations(entries));
    entries = [];
  };

  for (const line of text.split(/\r?\n/)) {
    if (/^### /.test(line)) {
      flush();
      continue;
    }
    if (!line.startsWith("- ")) continue;

    const body = line.slice(2);
    const info = classify(body, lang, ctx);
    if (info.prefixError) {
      violations.push({ bullet: line, rule: "prefix", message: info.prefixError });
    }
    if (lang === "en") {
      if (body.length > MAX_BULLET_LENGTH) {
        violations.push({
          bullet: line,
          rule: "length",
          message: `${body.length} characters; the limit is ${MAX_BULLET_LENGTH}`,
        });
      }
      const stripped = body.replace(/`[^`]*`/g, " ");
      const hit = patterns.find(([, pattern]) => pattern.test(stripped));
      if (hit) {
        violations.push({ bullet: line, rule: "banned", message: `avoid the word "${hit[0]}"` });
      }
    }
    entries.push({ line, ...info });
  }
  flush();
  return violations;
}

export function checkChangelog(text, lang, ctx) {
  const releases = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const heading = /^## \[([^\]]+)\]/.exec(line);
    if (heading) {
      if (current) releases.push(current);
      current = { version: heading[1], lines: [] };
      continue;
    }
    if (!current) continue;
    if (line.startsWith("> Older releases")) {
      releases.push(current);
      current = null;
      continue;
    }
    current.lines.push(line);
  }
  if (current) releases.push(current);

  return releases
    .map((release) => ({
      version: release.version,
      violations: checkSection(release.lines.join("\n"), lang, ctx),
    }))
    .filter((release) => release.violations.length > 0);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--banned")) {
    process.stdout.write(loadContext().banned.join(", "));
    return;
  }
  let lang = "en";
  let file = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--lang") {
      lang = args[++i] ?? "en";
    } else if (args[i].startsWith("--lang=")) {
      lang = args[i].slice("--lang=".length);
    } else if (!args[i].startsWith("--")) {
      file = args[i];
    }
  }
  const text = readFileSync(file ?? 0, "utf8");
  const violations = checkSection(text, lang, loadContext());
  for (const violation of violations) {
    process.stderr.write(`${violation.rule}: ${violation.bullet} (${violation.message})\n`);
  }
  if (violations.length > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
