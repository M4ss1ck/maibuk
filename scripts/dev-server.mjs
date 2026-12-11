import { statSync } from "node:fs";
import { relative, sep } from "node:path";

export const WATCHED_DIRS = ["src", "public", "vendor", "scripts", "docs/research"];

export const DEP_SCAN_ENTRIES = [
  "index.html",
  "src/lib/platform/web/db-worker.ts",
  "src/lib/platform/web/dictation/worker.ts",
  "src/lib/platform/web/dictation/capture-worklet.ts",
  "src/lib/metrics/metrics.worker.ts",
  "src/lib/spellcheck/spellcheck.worker.ts",
  "src/lib/db/sql-export.worker.ts",
  "src/features/sync/sync-codec.worker.ts",
  "src/features/plugins/modules.worker.ts",
];

export const DEP_EXCLUDE = ["@sqlite.org/sqlite-wasm"];

export function devWatchIgnored(root) {
  const isDirectory = (path, stats) => {
    if (stats) return stats.isDirectory();
    try {
      return statSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  return (path, stats) => {
    const rel = relative(root, path).split(sep).join("/");
    if (rel === "" || rel.startsWith("../") || rel === "..") return false;
    const watched = WATCHED_DIRS.some(
      (dir) => rel === dir || rel.startsWith(`${dir}/`) || dir.startsWith(`${rel}/`)
    );
    if (watched) return false;
    return rel.includes("/") || isDirectory(path, stats);
  };
}
