import { readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export function isBuiltInPlugin(pluginRoot: string, maibukRoot: string): boolean {
  const root = resolve(pluginRoot);
  if (dirname(root) !== join(resolve(maibukRoot), "plugins")) return false;
  let id: unknown;
  try {
    id = (JSON.parse(readFileSync(join(root, "manifest.json"), "utf8")) as { id?: unknown }).id;
  } catch {
    return false;
  }
  return typeof id === "string" && id !== "" && basename(root) === id;
}
