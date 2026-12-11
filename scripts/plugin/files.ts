import { readdirSync } from "node:fs";
import { join } from "node:path";

export const TEST_FILE_PATTERN = /(\.test\.[cm]?[jt]sx?$)|((^|\/)test-support\.[cm]?[jt]sx?$)/;

export interface ListFilesOptions {
  prune?: ReadonlySet<string>;
  pruneRootScripts?: boolean;
}

export function listFiles(dir: string, options: ListFilesOptions = {}): string[] {
  const { prune, pruneRootScripts = false } = options;
  const found: string[] = [];
  const walk = (current: string, relDir: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const relPath = relDir === "" ? entry.name : `${relDir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (prune?.has(entry.name)) continue;
        if (pruneRootScripts && relDir === "" && entry.name === "scripts") continue;
        walk(join(current, entry.name), relPath);
      } else if (entry.isFile()) {
        found.push(relPath);
      }
    }
  };
  walk(dir, "");
  return found.sort((left, right) => (left < right ? -1 : 1));
}
