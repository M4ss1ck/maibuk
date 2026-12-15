// The Plugin repo's one-time setup (issue #455). It writes
// `maibuk.local.json` with the absolute Maibuk checkout path, generates the
// editor's TypeScript configs through the checkout's `configs` command, and
// links the Plugin authoring skill when the checkout carries it. Run it once
// after copying the template:
//
//   node scripts/setup.mjs --maibuk /path/to/maibuk
//
// It is plain Node ESM, so it runs before any dependency is installed. The
// checkout resolution and the CLI launch live in `maibuk.mjs`, the single
// source of truth both scripts share.

import { existsSync, lstatSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  LOCAL_CONFIG_FILE,
  LOCAL_CONFIG_KEY,
  MaibukCheckoutError,
  resolveMaibukCheckout,
  runCli,
} from "./maibuk.mjs";

/** The checkout-relative folder the Plugin authoring skill arrives in (#457). */
const SKILL_PATH = "skills/maibuk-plugin";

/** The link paths the skill is linked to, as the repo's skill loaders expect. */
const SKILL_LINKS = [".agents/skills/maibuk-plugin", ".claude/skills/maibuk-plugin"];

/** The `--maibuk <path>` value, or undefined. */
function maibukArg(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--maibuk") return argv[i + 1];
    if (arg.startsWith("--maibuk=")) return arg.slice("--maibuk=".length);
  }
  return undefined;
}

/**
 * Links the Plugin authoring skill from the checkout into this repo. The skill
 * ships with the checkout (#457); when an older checkout lacks it, this prints
 * one warning naming the expected path and links nothing, so setup still
 * succeeds. A link that cannot be created warns the same way and setup
 * continues without it. A target that is a real directory or file is left
 * untouched with a warning rather than replaced. On Windows the link is a
 * junction, which needs no administrator privilege or Developer Mode; elsewhere
 * it is a "dir" symlink. `root` is the Plugin repo the links are created under.
 */
export function linkSkill(checkout, root = process.cwd()) {
  const source = join(checkout, SKILL_PATH, "SKILL.md");
  const skillDir = join(checkout, SKILL_PATH);
  if (!existsSync(source)) {
    console.warn(`warning: ${skillDir} is missing; the Plugin authoring skill was not linked.`);
    return;
  }
  const linkType = process.platform === "win32" ? "junction" : "dir";
  for (const link of SKILL_LINKS) {
    const target = resolve(root, link);
    try {
      mkdirSync(dirname(target), { recursive: true });
      const existing = lstatSync(target, { throwIfNoEntry: false });
      if (existing && !existing.isSymbolicLink()) {
        console.warn(
          `warning: ${target} exists and is not a symlink or junction; left it untouched and skipped this skill link.`
        );
        continue;
      }
      if (existing) rmSync(target, { recursive: true, force: true });
      symlinkSync(skillDir, target, linkType);
    } catch (error) {
      const cause = error instanceof Error ? error.message : String(error);
      console.warn(
        `warning: could not link ${target} -> ${skillDir}: ${cause}; setup continues without this skill link.`
      );
      continue;
    }
    console.log(`linked ${link} -> ${skillDir}`);
  }
}

/**
 * Writes `maibuk.local.json`, generates the editor configs, and links the skill
 * when the checkout has it. Returns the exit code.
 */
export async function main(argv = process.argv.slice(2)) {
  const pluginRoot = process.cwd();
  let checkout;
  try {
    checkout = resolveMaibukCheckout({
      flag: maibukArg(argv),
      env: process.env.MAIBUK_CHECKOUT,
      pluginRoot,
    });
  } catch (error) {
    if (error instanceof MaibukCheckoutError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }

  writeFileSync(
    join(pluginRoot, LOCAL_CONFIG_FILE),
    `${JSON.stringify({ [LOCAL_CONFIG_KEY]: checkout.path }, null, 2)}\n`
  );
  console.log(`wrote ${LOCAL_CONFIG_FILE} -> ${checkout.path}`);

  const code = await runCli("configs", pluginRoot, checkout.path);
  if (code !== 0) return code;

  linkSkill(checkout.path);
  console.log("setup complete");
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
