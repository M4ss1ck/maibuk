import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildPluginFrameEntry } from "../../../scripts/build-plugin";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const PLUGINS_DIR = join(REPO_ROOT, "plugins");

function builtinIds(): string[] {
  const path = join(PLUGINS_DIR, "builtins.json");
  if (!existsSync(path)) return [];
  const builtins = JSON.parse(readFileSync(path, "utf8")) as { plugins?: unknown };
  if (!Array.isArray(builtins.plugins)) return [];
  return builtins.plugins.filter((id): id is string => typeof id === "string");
}

function declaresFrameEntry(manifestPath: string): boolean {
  if (!existsSync(manifestPath)) return false;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { frameEntry?: unknown };
  return manifest.frameEntry !== undefined;
}

export default async function setup(): Promise<void> {
  for (const id of builtinIds()) {
    const sourceDir = join(PLUGINS_DIR, id);
    const manifestPath = join(sourceDir, "manifest.json");
    if (!declaresFrameEntry(manifestPath)) continue;
    await buildPluginFrameEntry({ sourceDir, manifestPath });
  }
}
