import { readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { listFiles, TEST_FILE_PATTERN } from "./files";

const SOURCE_PATTERN = /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/;
const SDK_PACKAGE = "@maibuk/plugin-sdk";
const TEST_KIT_PACKAGE = "@maibuk/plugin-test-kit";
const BUILT_IN_SDK = "@/plugin-sdk";
const MAIBUK_CHECKOUT_REASON = "reaches into the Maibuk checkout";
const PRUNED_DIRECTORIES = new Set(["node_modules", "dist", ".git", ".maibuk"]);
const BUILTINS: ReadonlySet<string> = new Set(builtinModules);

const SPECIFIER_PATTERNS = [
  /\bfrom\s*["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\bimport\s*["']([^"']+)["']/g,
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
];

export interface ImportViolation {
  file: string;
  line: number;
  specifier: string;
  reason: string;
}

export interface ImportBoundaryResult {
  violations: ImportViolation[];
  scanned: string[];
}

export interface ImportBoundaryOptions {
  maibukRoot?: string;
  builtIn?: boolean;
}

interface Specifier {
  value: string;
  index: number;
}

function importSpecifiers(text: string): Specifier[] {
  const found: Specifier[] = [];
  for (const pattern of SPECIFIER_PATTERNS) {
    pattern.lastIndex = 0;
    let match = pattern.exec(text);
    while (match !== null) {
      found.push({ value: match[1], index: match.index });
      match = pattern.exec(text);
    }
  }
  return found.sort((left, right) => left.index - right.index);
}

function lineOf(text: string, index: number): number {
  let line = 1;
  for (let cursor = 0; cursor < index; cursor += 1) {
    if (text.charCodeAt(cursor) === 10) line += 1;
  }
  return line;
}

function isBuiltin(specifier: string): boolean {
  if (specifier.startsWith("node:")) return true;
  if (BUILTINS.has(specifier)) return true;
  const base = specifier.startsWith("@")
    ? specifier.split("/").slice(0, 2).join("/")
    : specifier.split("/")[0];
  return BUILTINS.has(base);
}

function staysInside(fromFile: string, specifier: string, pluginRoot: string): boolean {
  const target = resolve(dirname(fromFile), specifier);
  const inside = relative(pluginRoot, target);
  return inside === "" || (!inside.startsWith("..") && !isAbsolute(inside));
}

function isInside(root: string, target: string): boolean {
  const inside = relative(root, target);
  return inside === "" || (!inside.startsWith("..") && !isAbsolute(inside));
}

function isSafeSubpath(subpath: string): boolean {
  return (
    subpath !== "" &&
    subpath !== "." &&
    subpath !== ".." &&
    !subpath.includes("/") &&
    !subpath.includes("\\")
  );
}

function refusalReason(
  specifier: string,
  isTestFile: boolean,
  fromFile: string,
  pluginRoot: string,
  maibukRoot: string | undefined,
  builtIn: boolean
): string | null {
  if (specifier === SDK_PACKAGE) return null;
  if (specifier.startsWith(`${SDK_PACKAGE}/`)) {
    const subpath = specifier.slice(SDK_PACKAGE.length + 1);
    return isSafeSubpath(subpath)
      ? null
      : `${specifier} is not an allowed ${SDK_PACKAGE} subpath; import only ${SDK_PACKAGE} or a relative file inside the Plugin`;
  }
  if (specifier === TEST_KIT_PACKAGE) {
    return isTestFile ? null : `${TEST_KIT_PACKAGE} is only allowed in test files`;
  }
  if (specifier.startsWith("@maibuk/")) {
    return `${specifier} is not an allowed package; only ${SDK_PACKAGE} and ${TEST_KIT_PACKAGE} resolve`;
  }
  if (specifier.startsWith("@/")) {
    if (builtIn) {
      if (specifier === BUILT_IN_SDK) return null;
      if (specifier.startsWith(`${BUILT_IN_SDK}/`)) {
        const subpath = specifier.slice(BUILT_IN_SDK.length + 1);
        return isSafeSubpath(subpath)
          ? null
          : `${specifier} is not an allowed ${BUILT_IN_SDK} subpath; import only ${BUILT_IN_SDK} or a relative file inside the Plugin`;
      }
      if (isTestFile) return null;
    }
    return `${specifier} is private; import only ${SDK_PACKAGE} or a relative file inside the Plugin`;
  }
  if (isAbsolute(specifier) || /^[a-zA-Z]:[\\/]/.test(specifier)) {
    return `${specifier} is an absolute path; import only ${SDK_PACKAGE} or a relative file inside the Plugin`;
  }
  if (specifier === "maibuk" || specifier.startsWith("maibuk/")) {
    return `${specifier} ${MAIBUK_CHECKOUT_REASON}`;
  }
  if (specifier.startsWith(".")) {
    const target = resolve(dirname(fromFile), specifier);
    if (maibukRoot !== undefined && isInside(maibukRoot, target) && !isInside(pluginRoot, target)) {
      return `${specifier} ${MAIBUK_CHECKOUT_REASON}`;
    }
    return staysInside(fromFile, specifier, pluginRoot)
      ? null
      : `${specifier} leaves the Plugin folder`;
  }
  if (isBuiltin(specifier)) {
    return isTestFile
      ? null
      : `${specifier} is a Node builtin; Plugin source may not import Node builtins`;
  }
  return null;
}

export function checkImportBoundary(
  pluginRoot: string,
  options: ImportBoundaryOptions = {}
): ImportBoundaryResult {
  const { maibukRoot, builtIn = false } = options;
  const files = listFiles(pluginRoot, { prune: PRUNED_DIRECTORIES, pruneRootScripts: true }).filter(
    (relPath) => SOURCE_PATTERN.test(relPath)
  );

  const violations: ImportViolation[] = [];
  for (const relPath of files) {
    const text = readFileSync(join(pluginRoot, relPath), "utf8");
    const isTestFile = TEST_FILE_PATTERN.test(relPath);
    for (const specifier of importSpecifiers(text)) {
      const reason = refusalReason(
        specifier.value,
        isTestFile,
        join(pluginRoot, relPath),
        pluginRoot,
        maibukRoot,
        builtIn
      );
      if (reason !== null) {
        violations.push({
          file: relPath,
          line: lineOf(text, specifier.index),
          specifier: specifier.value,
          reason,
        });
      }
    }
  }

  return { violations, scanned: files };
}
