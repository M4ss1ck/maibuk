// A squash merge uses the PR title as the commit subject, so the title has to
// be a Conventional Commit: the type is required and a Built-in Plugin's scope
// is its id without maibuk-. The plugins scope names the Plugin system, so a
// subject that names a Built-in Plugin there would mislabel that Plugin's work.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = new Set([
  "build",
  "chore",
  "ci",
  "docs",
  "feat",
  "fix",
  "perf",
  "refactor",
  "revert",
  "style",
  "test",
]);
const CONVENTIONAL = /^([a-z]+)(?:\(([^)]+)\))?(!)?: (.+)$/;

/** Matches a Plugin id or manifest name as a whole word, case-insensitively. */
function wordPattern(value) {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i");
}

/** Returns null when the title is acceptable, otherwise the reason it is not. */
export function checkPrTitle(title, plugins) {
  const match = CONVENTIONAL.exec((title ?? "").trim());
  if (!match || !TYPES.has(match[1])) {
    return 'use a Conventional Commit title, e.g. "feat(reader): add Shelf"';
  }

  const scope = match[2];
  const subject = match[4];
  if (scope?.split(",").some((part) => part.trim() === "plugins")) {
    for (const plugin of plugins) {
      const id = plugin.id.replace(/^maibuk-/, "");
      if (wordPattern(`maibuk-${id}`).test(subject) || wordPattern(plugin.name).test(subject)) {
        return `"plugins" is the Plugin system; use "${id}" for the ${plugin.name} Plugin`;
      }
    }
  }
  return null;
}

function loadPlugins(root = REPO_ROOT) {
  const ids = JSON.parse(readFileSync(join(root, "plugins/builtins.json"), "utf8")).plugins;
  return ids.map((id) => ({
    id,
    name: JSON.parse(readFileSync(join(root, "plugins", id, "manifest.json"), "utf8")).name,
  }));
}

function main() {
  const reason = checkPrTitle(process.env.PR_TITLE ?? "", loadPlugins());
  if (reason) {
    process.stderr.write(`${reason}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
