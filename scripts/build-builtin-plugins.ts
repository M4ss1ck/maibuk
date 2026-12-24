import { readdirSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { compareUtf8, hashPluginDirectory } from "@/features/plugins/directory-hash";
import { manifestRunsOn } from "@/features/plugins/host-platform";
import { PLUGIN_PLATFORMS } from "@/features/plugins/manifest-schema";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";
import type {
  BuiltInPluginIndex,
  BuiltInPluginIndexEntry,
  PluginFolderFile,
  PluginManifest,
} from "@/features/plugins/types";
import { buildPlugin } from "./build-plugin";

const REPO_ROOT = resolve(import.meta.dirname, "..");

export type PluginTarget = (typeof PLUGIN_PLATFORMS)[number];

export const BUNDLE_SIZE_LIMIT_BYTES = 150 * 1024;

export const BUNDLE_SIZE_LIMIT_OVERRIDES: Readonly<Record<string, number>> = {
  "maibuk-mcp": 240 * 1024,
  "maibuk-reader": 750 * 1024,
  "maibuk-maps": 600 * 1024,
};

export const FRAME_BUNDLE_HEADROOM_BYTES = 150 * 1024;

export const FRAME_BUNDLE_BASELINE_BYTES: Readonly<Record<string, number>> = {
  "maibuk-reader": 15_343,
  "maibuk-spreadsheets": 1_317_583,
};

export interface BuildBuiltInPluginsOptions {
  sourceRoot: string;
  ids: readonly string[];
  outRoot: string;
  target: PluginTarget;
}

export interface BundleSizeResult {
  id: string;
  bytes: number;
  limitBytes: number;
  ok: boolean;
}

export interface FrameBundleSizeResult {
  id: string;
  bytes: number;
  limitBytes: number;
  ok: boolean;
}

function readFolderFiles(dir: string): PluginFolderFile[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = relative(dir, join(entry.parentPath, entry.name)).replace(/\\/g, "/");
      return { path, bytes: readFileSync(join(dir, path)) };
    });
}

function validateManifestFile(manifestPath: string, builtIn: boolean): PluginManifest {
  const manifestText = readFileSync(manifestPath, "utf8");
  const validation = parsePluginManifest(manifestText, { builtIn });
  if (!validation.ok) {
    const problems = validation.problems
      .map((problem) => `${problem.path === "" ? "<manifest>" : problem.path}: ${problem.message}`)
      .join("; ");
    throw new Error(`${manifestPath} is not a valid Plugin manifest: ${problems}`);
  }
  return validation.manifest;
}

export async function buildBuiltInPlugins(
  options: BuildBuiltInPluginsOptions
): Promise<BuiltInPluginIndex> {
  const { sourceRoot, ids, outRoot, target } = options;
  await rm(outRoot, { recursive: true, force: true });
  await mkdir(outRoot, { recursive: true });

  const plugins: BuiltInPluginIndexEntry[] = [];
  for (const id of ids) {
    const sourceDir = join(sourceRoot, id);
    const manifestPath = join(sourceDir, "manifest.json");
    const manifest = validateManifestFile(manifestPath, true);

    if (!manifestRunsOn(manifest.platforms, target)) {
      console.log(`omitted ${id}: platforms exclude ${target}`);
      continue;
    }

    const outDir = join(outRoot, id);
    await buildPlugin({ sourceDir, manifestPath, outDir });

    const files = readFolderFiles(outDir);
    const hash = await hashPluginDirectory(files);
    plugins.push({
      id,
      manifest,
      hash,
      files: files.map((file) => file.path).sort(compareUtf8),
    });
  }

  const index: BuiltInPluginIndex = { plugins };
  await writeFile(join(outRoot, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
  return index;
}

export function checkBundleSize(
  outRoot: string,
  limitBytes: number = BUNDLE_SIZE_LIMIT_BYTES,
  overrides: Readonly<Record<string, number>> = BUNDLE_SIZE_LIMIT_OVERRIDES
): BundleSizeResult[] {
  const index = JSON.parse(readFileSync(join(outRoot, "index.json"), "utf8")) as BuiltInPluginIndex;
  return index.plugins.map((plugin) => {
    const entry = readFileSync(join(outRoot, plugin.id, plugin.manifest.entry));
    const bytes = gzipSync(entry, { level: 9 }).length;
    const limit = overrides[plugin.id] ?? limitBytes;
    return { id: plugin.id, bytes, limitBytes: limit, ok: bytes <= limit };
  });
}

export function checkFrameBundleSize(
  outRoot: string,
  baselines: Readonly<Record<string, number>> = FRAME_BUNDLE_BASELINE_BYTES,
  headroom: number = FRAME_BUNDLE_HEADROOM_BYTES
): FrameBundleSizeResult[] {
  const index = JSON.parse(readFileSync(join(outRoot, "index.json"), "utf8")) as BuiltInPluginIndex;
  return index.plugins.flatMap((plugin) => {
    const frameEntry = plugin.manifest.frameEntry;
    if (frameEntry === undefined) return [];
    const bundle = readFileSync(join(outRoot, plugin.id, frameEntry.bundle));
    const bytes = gzipSync(bundle, { level: 9 }).length;
    const limit = (baselines[plugin.id] ?? 0) + headroom;
    return [{ id: plugin.id, bytes, limitBytes: limit, ok: bytes <= limit }];
  });
}

export function defaultTarget(env: Record<string, string | undefined> = process.env): PluginTarget {
  const tauri = env.TAURI_ENV_PLATFORM;
  if (tauri !== undefined && tauri !== "") return tauri === "android" ? "android" : "desktop";
  if (env.VITE_BUILD_TARGET === "web") return "web";
  return "desktop";
}

export function parseTargetArg(argv: readonly string[]): PluginTarget | undefined {
  const flag = argv.findIndex((arg) => arg === "--target" || arg.startsWith("--target="));
  if (flag === -1) return undefined;
  const value = argv[flag].startsWith("--target=")
    ? argv[flag].slice("--target=".length)
    : argv[flag + 1];
  if (value !== undefined && (PLUGIN_PLATFORMS as readonly string[]).includes(value)) {
    return value as PluginTarget;
  }
  throw new Error(`--target must be one of ${PLUGIN_PLATFORMS.join(", ")} (got "${value}")`);
}

function readBuiltInIds(builtinsPath: string): string[] {
  const parsed = JSON.parse(readFileSync(builtinsPath, "utf8")) as { plugins?: unknown };
  if (!Array.isArray(parsed.plugins) || parsed.plugins.some((id) => typeof id !== "string")) {
    throw new Error(`${builtinsPath} must be { "plugins": [<id>, ...] }`);
  }
  return parsed.plugins as string[];
}

async function main(): Promise<void> {
  const target = parseTargetArg(process.argv.slice(2)) ?? defaultTarget();
  const sourceRoot = join(REPO_ROOT, "plugins");
  const outRoot = join(REPO_ROOT, "dist/plugins");
  const ids = readBuiltInIds(join(sourceRoot, "builtins.json"));

  const index = await buildBuiltInPlugins({ sourceRoot, ids, outRoot, target });
  console.log(`built ${index.plugins.length} Built-in Plugin(s) for ${target}`);

  let overBudget = false;
  for (const size of checkBundleSize(outRoot)) {
    const kb = (size.bytes / 1024).toFixed(1);
    if (size.ok) {
      console.log(`  ${size.id}: ${kb} KB gzip`);
    } else {
      console.error(`  ${size.id}: ${kb} KB gzip, over the ${size.limitBytes / 1024} KB budget`);
      overBudget = true;
    }
  }
  for (const size of checkFrameBundleSize(outRoot)) {
    const kb = (size.bytes / 1024).toFixed(1);
    if (size.ok) {
      console.log(`  ${size.id} frame: ${kb} KB gzip`);
    } else {
      console.error(
        `  ${size.id} frame: ${kb} KB gzip, over the ${size.limitBytes / 1024} KB budget`
      );
      overBudget = true;
    }
  }
  if (overBudget) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
