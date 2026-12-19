import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const SCANNED_DIRECTORIES = ["features/backup", "features/sync", "lib/platform"];
const TABLE_VIEW_MARKERS = [
  "maibuk-data-table-views",
  "DATA_TABLE_VIEWS_STORAGE_KEY",
  "useDataTableViewStore",
  "features/data-table",
];
const STORAGE_KEY_ENUMERATION = [
  /\blocalStorage\.key\s*\(/,
  /\b(?:Object\.(?:keys|values|entries)|Reflect\.ownKeys)\s*\(\s*(?:window\.)?localStorage\s*\)/,
  /\bin\s+(?:window\.)?localStorage\b/,
];

function sourcesUnder(relativeDirectory: string): string[] {
  const root = resolve(SRC_ROOT, relativeDirectory);
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) files.push(path);
    }
  };
  walk(root);
  return files;
}

const sources = SCANNED_DIRECTORIES.flatMap((directory) =>
  sourcesUnder(directory).map((path) => ({ path, source: readFileSync(path, "utf8") }))
);

describe("the Data Table Table View store stays out of Backups and Sync", () => {
  it("scans the Backup, Sync and platform sources", () => {
    expect(sources.length).toBeGreaterThan(20);
    expect(sources.some(({ path }) => path.endsWith("backup/backup-service.ts"))).toBe(true);
    expect(sources.some(({ path }) => path.endsWith("sync/sync-engine.ts"))).toBe(true);
  });

  it("never mentions the Table View storage key, store, or feature", () => {
    const offenders = sources
      .filter(({ source }) => TABLE_VIEW_MARKERS.some((marker) => source.includes(marker)))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it("never enumerates localStorage keys, so no payload builder can sweep a device-local store", () => {
    const offenders = sources
      .filter(({ source }) => STORAGE_KEY_ENUMERATION.some((pattern) => pattern.test(source)))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });
});
