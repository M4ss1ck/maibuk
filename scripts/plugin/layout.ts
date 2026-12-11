import { readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { normalizeRelativePath } from "@/features/plugins/relative-path";
import { listFiles, TEST_FILE_PATTERN } from "./files";

const FORBIDDEN_EXTENSION_PATTERN = /\.(ts|tsx|map)$/;

interface LayoutManifest {
  entry?: unknown;
  contributes?: {
    pages?: ReadonlyArray<{ frame?: unknown }>;
    sidebarEntries?: ReadonlyArray<{ icon?: unknown }>;
    toolbarButtons?: ReadonlyArray<{ icon?: unknown }>;
  };
}

export interface LayoutCheckOptions {
  forbiddenStrings: string[];
}

export interface LayoutCheckResult {
  problems: string[];
}

function declaredFiles(manifest: LayoutManifest): string[] {
  const declared: string[] = [];
  const add = (value: unknown): void => {
    if (typeof value === "string" && value !== "") declared.push(normalizeRelativePath(value));
  };

  add(manifest.entry);
  for (const page of manifest.contributes?.pages ?? []) add(page.frame);
  const icons = [
    ...(manifest.contributes?.sidebarEntries ?? []),
    ...(manifest.contributes?.toolbarButtons ?? []),
  ];
  for (const entry of icons) {
    if (typeof entry.icon === "string" && entry.icon.endsWith(".svg")) add(entry.icon);
  }
  return declared;
}

function readFolder(dir: string): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  for (const path of listFiles(dir)) files.set(path, readFileSync(join(dir, path)));
  return files;
}

function layoutProblems(files: Map<string, Uint8Array>, opts: LayoutCheckOptions): string[] {
  const problems: string[] = [];
  const decoder = new TextDecoder();

  const manifestBytes = files.get("manifest.json");
  let manifest: LayoutManifest | null = null;
  if (manifestBytes === undefined) {
    problems.push("manifest.json is missing from the package root");
  } else {
    try {
      manifest = JSON.parse(decoder.decode(manifestBytes)) as LayoutManifest;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      problems.push(`manifest.json is not valid JSON: ${detail}`);
    }
  }

  if (manifest !== null) {
    const declared = declaredFiles(manifest);
    if (declared.length === 0) problems.push("manifest.json declares no entry file");
    const seen = new Set<string>();
    for (const file of declared) {
      if (seen.has(file)) continue;
      seen.add(file);
      if (!files.has(file)) problems.push(`declared file "${file}" is missing`);
    }
  }

  const forbidden = opts.forbiddenStrings.filter((value) => value !== "");
  for (const path of [...files.keys()].sort()) {
    const bytes = files.get(path) as Uint8Array;
    if (FORBIDDEN_EXTENSION_PATTERN.test(path)) {
      problems.push(`"${path}" must not ship .ts, .tsx, or .map files`);
    }
    if (TEST_FILE_PATTERN.test(path)) problems.push(`"${path}" is a test file`);
    if (path.split("/").includes("node_modules")) {
      problems.push(`"${path}" is inside node_modules`);
    }
    if (forbidden.length > 0) {
      const text = decoder.decode(bytes);
      const leaked = forbidden.find((value) => text.includes(value));
      if (leaked !== undefined) problems.push(`"${path}" contains the forbidden path "${leaked}"`);
    }
  }
  return problems;
}

export function checkFolderLayout(dir: string, opts: LayoutCheckOptions): LayoutCheckResult {
  return { problems: layoutProblems(readFolder(dir), opts) };
}

export function checkPackageLayout(zipPath: string, opts: LayoutCheckOptions): LayoutCheckResult {
  const unzipped = unzipSync(readFileSync(zipPath));
  const files = new Map<string, Uint8Array>();
  for (const [name, bytes] of Object.entries(unzipped)) {
    if (name.endsWith("/")) continue;
    files.set(name, bytes);
  }
  return { problems: layoutProblems(files, opts) };
}
