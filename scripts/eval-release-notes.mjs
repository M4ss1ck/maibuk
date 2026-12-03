#!/usr/bin/env node
// Paid, local-only eval for the Release Notes prompt (ticket #1032). Never run
// in CI: it calls the configured model three times on each of three ranges and
// scores the generated section with the same checker releases use.
//
//   OPENCODE_API_KEY=... pnpm eval:release-notes
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkSection, loadContext } from "./release-notes-check.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RANGES = ["v0.26.2..v0.27.0", "v0.27.3..v0.27.4", "v0.24.1..v0.25.0"];
const LAST_RANGE = "v0.27.3..v0.27.4";
const RUNS = 3;

// A bullet with a Plugin prefix may name that Plugin's own feature: the point
// of the eval is to catch those words in bullets presented as Maibuk changes.
// "shelves" and "stopwatches" are the irregular plurals of two of them.
const PLUGIN_WORDS = [
  "shel(?:f|ves)",
  "tap zones?",
  "collections?",
  "highlights?",
  "look[ -]?ups?",
  "timers?",
  "pomodoros?",
  "alarms?",
  "stopwatch(?:es)?",
];
const PLUGIN_WORD_PATTERN = new RegExp(`\\b(?:${PLUGIN_WORDS.join("|")})\\b`, "gi");
const PREFIXED = /^(?:.{1,40} [Pp]lugin: |[Pp]lugin .{1,40}: )/;

/** Scores one generated section. Pure: no network, no clock, no repo reads. */
export function scoreRun({ section, taggedPlugins, ctx }) {
  const problems = [];
  for (const violation of checkSection(section, "en", ctx)) {
    problems.push(`${violation.rule}: ${violation.bullet} (${violation.message})`);
  }

  const bullets = section.split(/\r?\n/).filter((line) => line.startsWith("- "));
  for (const name of new Set(taggedPlugins)) {
    const prefix = `${name} Plugin: `;
    if (!bullets.some((line) => line.startsWith(`- ${prefix}`))) {
      problems.push(`tagged Plugin "${name}" has no ${prefix}bullet`);
    }
  }
  for (const line of bullets) {
    const body = line.slice(2);
    if (PREFIXED.test(body)) continue;
    const words = new Set(Array.from(body.matchAll(PLUGIN_WORD_PATTERN), (match) => match[0]));
    for (const word of words) {
      problems.push(`unprefixed bullet uses Plugin word "${word}": ${line}`);
    }
  }

  return { pass: problems.length === 0, problems };
}

// The generated prompt and the tagged log come from the same bash functions the
// release uses, so an eval failure means the release path would fail too.
// `bash -c` sets $0 to the next argument, so the range is $1 and the run is $2.
// extract_changelog_section takes its text as an argument, not on stdin; the
// `|| exit` keeps a failed model call from looking like an empty PASS.
const GENERATE_SCRIPT = `print_status() { printf '%s\\n' "$*" >&2; }
print_warning() { printf '%s\\n' "$*" >&2; }
VERSION="eval-$2"
export VERSION
CHANGELOG_AI_MODEL=\${CHANGELOG_AI_MODEL:-deepseek-v4.1-flash}
export CHANGELOG_AI_MODEL
. scripts/lib/changelog.sh
result="$(generate_with_opencode "$(build_ai_prompt "$1")")" || exit 1
extract_changelog_section "$result"
`;

const TAGS_SCRIPT = `print_status() { :; }
print_warning() { :; }
. scripts/lib/changelog.sh
changelog_tagged_log "$1"
`;

function bash(script, args) {
  return spawnSync("bash", ["-c", script, "eval-release-notes", ...args], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
}

function taggedNames(log) {
  const names = new Set();
  for (const match of log.matchAll(/\[Plugin: ([^\]]+)\]/g)) names.add(match[1]);
  return [...names];
}

function main() {
  if (!process.env.OPENCODE_API_KEY) {
    process.stderr.write("pnpm eval:release-notes needs OPENCODE_API_KEY.\n");
    process.exitCode = 2;
    return;
  }

  const ctx = loadContext(ROOT);
  let everyRangePassed = true;
  let lastSection = "";

  for (const range of RANGES) {
    const tags = bash(TAGS_SCRIPT, [range]);
    if (tags.status !== 0) {
      process.stderr.write(
        `Could not read the tagged log for ${range}: ${(tags.stderr ?? "").trim()}\n`
      );
      everyRangePassed = false;
    }
    const taggedPlugins = taggedNames(tags.stdout ?? "");
    let passes = 0;

    for (let run = 1; run <= RUNS; run++) {
      const generated = bash(GENERATE_SCRIPT, [range, String(run)]);
      const section = generated.stdout ?? "";
      const { pass, problems } = scoreRun({ section, taggedPlugins, ctx });
      const ok = generated.status === 0 && pass;
      if (ok) passes++;
      console.log(`${range} run ${run}/${RUNS}: ${ok ? "PASS" : "FAIL"}`);
      if (!ok) {
        if (generated.status !== 0) {
          console.error(
            `  generation failed (exit ${generated.status}): ${(generated.stderr ?? "").trim()}`
          );
        }
        for (const problem of problems) console.log(`  ${problem}`);
      }
      if (range === LAST_RANGE) lastSection = section;
    }

    console.log(`${range}: ${passes}/${RUNS}`);
    if (passes !== RUNS) everyRangePassed = false;
  }

  console.log(`\nLast ${LAST_RANGE} section:\n\n${lastSection.trimEnd()}`);
  process.exitCode = everyRangePassed ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
