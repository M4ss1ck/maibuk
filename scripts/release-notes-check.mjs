// Release Notes rules live here so release.sh and the changelog guard check the
// same text. The rules come from the release prompt and GLOSSARY.md: a bullet
// names its Plugin, Plugin bullets follow the Maibuk bullets in name order, and
// English bullets stay short and free of internal words.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EN_PLUGIN_PREFIX = /^(.{1,40}?) [Pp]lugin: /;
const OTHER_PLUGIN_PREFIX = /^[Pp]lugin (.{1,40}?): /;
const ENGLISH_API = "Plugin API: ";
const OTHER_API = "API de Plugin: ";
const MAX_BULLET_LENGTH = 140;

/** Split on commas outside parentheses: "note, notes (those are Notes)" is two entries. */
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

/** Parses the hand-maintained terms file: one term per line, `#` starts a comment. */
export function parseTermsFile(text) {
  const banned = new Set();
  for (const line of text.split(/\r?\n/)) {
    const entry = line.split("#", 1)[0].trim();
    if (entry) banned.add(entry.toLowerCase());
  }
  return [...banned];
}

/**
 * Reads every _Avoid_ line in the glossary and keeps the entries of two or more
 * words. An _Avoid_ word is avoided for one concept, not everywhere, so a single
 * word is plain English somewhere else ("arrow keys", "cover grid", "how volume
 * keys work"); a phrase like "context menu" only ever names the concept the
 * glossary renames. A single word that must never appear goes in the terms
 * file. Qualified entries are left out: their words are fine outside the case
 * the glossary names. A quoted entry keeps only the quoted words; an entry that
 * is also a defined term is never banned.
 */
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

/** Plugin names from the manifests in builtins.json order, plus the banned words. */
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

/** Whether a bullet uses its language's Plugin prefix, and which kind it is. */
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

/** One bullet with a bad prefix is ordered as a Maibuk bullet, not as a Plugin. */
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

/** Matches a term as a whole word, even when it contains spaces or hyphens. */
function wordPattern(term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i");
}

/** Checks one Release Notes section; bullets count only under a "### " heading. */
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

/** Checks every Release in a changelog file, returning only the failing ones. */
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
  // --banned prints the banned words for the release prompt and reads no
  // input, so a caller on a terminal never waits on stdin.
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
