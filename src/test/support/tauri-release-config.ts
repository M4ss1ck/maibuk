import { readFileSync } from "node:fs";
import { join } from "node:path";

export type TauriConfig = {
  identifier: string;
  productName: string;
  app: { windows?: Array<Record<string, unknown>>; [key: string]: any };
  bundle: { icon?: string[]; [key: string]: any };
  [key: string]: any;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** RFC 7396 JSON Merge Patch: objects merge, arrays and scalars replace, null deletes. */
export function mergePatch<T>(target: T, patch: unknown): T {
  if (!isObject(patch)) return patch as T;
  const result: Record<string, unknown> = isObject(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete result[key];
    else result[key] = mergePatch(result[key], value);
  }
  return result as T;
}

/** The config a desktop release build sees: base patched by the release overlay. */
export function releaseTauriConfig(root: string): TauriConfig {
  const read = (name: string): TauriConfig =>
    JSON.parse(readFileSync(join(root, "src-tauri", name), "utf8")) as TauriConfig;
  return mergePatch(read("tauri.conf.json"), read("tauri.release.conf.json"));
}
