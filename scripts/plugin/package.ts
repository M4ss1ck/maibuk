import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { zipSync } from "fflate";
import { listFiles } from "./files";

export const PACKAGE_MTIME = new Date(1980, 0, 1, 0, 0, 0);

export interface PackageResult {
  zipPath: string;
  files: string[];
}

export async function packagePlugin(builtDir: string, zipPath: string): Promise<PackageResult> {
  const files = listFiles(builtDir);
  const entries: Record<string, Uint8Array> = {};
  for (const file of files) {
    entries[file] = readFileSync(join(builtDir, file));
  }

  const zip = zipSync(entries, { level: 9, mtime: PACKAGE_MTIME });
  await mkdir(dirname(zipPath), { recursive: true });
  await writeFile(zipPath, zip);
  return { zipPath, files };
}
