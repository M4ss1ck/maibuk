import { readdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = __dirname;
const SOURCE_PATTERN = /\.(ts|tsx)$/;
const TEST_PATTERN = /\.test\.(ts|tsx)$/;
const TEST_SUPPORT_PATTERN = /(^|\/)test-support\.(ts|tsx)$/;

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

function importSpecifiers(text: string): string[] {
  const patterns = [
    /\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\bimport\s*["']([^"']+)["']/g,
  ];
  const specifiers: string[] = [];
  for (const pattern of patterns) {
    let match = pattern.exec(text);
    while (match !== null) {
      specifiers.push(match[1]);
      match = pattern.exec(text);
    }
  }
  return specifiers;
}

function typeOnlyClause(clause: string): boolean {
  const trimmed = clause.trim();
  if (/^type\s/.test(trimmed)) return true;
  const named = trimmed.match(/^\{([\s\S]*)\}$/);
  if (named === null) return false;
  const bindings = named[1]
    .split(",")
    .map((binding) => binding.trim())
    .filter((binding) => binding.length > 0);
  return bindings.length > 0 && bindings.every((binding) => binding.startsWith("type "));
}

function runtimeModuleEdges(text: string): string[] {
  const edges: string[] = [];
  for (const match of text.matchAll(
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)|\bimport\s+["']([^"']+)["']/g
  )) {
    edges.push(match[1] ?? match[2]);
  }
  for (const match of text.matchAll(/\b(?:import|export)\s+([^"';]*?)\bfrom\s*["']([^"']+)["']/g)) {
    if (!typeOnlyClause(match[1])) edges.push(match[2]);
  }
  return edges;
}

function staysInside(fromFile: string, specifier: string): boolean {
  const target = resolve(dirname(fromFile), specifier);
  const inside = relative(ROOT, target);
  return inside === "" || (!inside.startsWith("..") && !isAbsolute(inside));
}

const files = listFiles(ROOT).filter(
  (file) =>
    SOURCE_PATTERN.test(file) && !TEST_PATTERN.test(file) && !TEST_SUPPORT_PATTERN.test(file)
);

describe("Reader import boundary", () => {
  it("finds its own source files to scan", () => {
    expect(files.length).toBeGreaterThan(0);
    expect(files).toContain(join(ROOT, "runtime.tsx"));
    expect(files).toContain(join(ROOT, "shelf.ts"));
  });

  it("imports Maibuk only through @/plugin-sdk and never leaves the folder", () => {
    const violations: string[] = [];
    for (const file of files) {
      for (const specifier of importSpecifiers(readFileSync(file, "utf8"))) {
        const where = relative(ROOT, file);
        if (specifier.startsWith("@/")) {
          if (specifier !== "@/plugin-sdk" && !specifier.startsWith("@/plugin-sdk/")) {
            violations.push(`${where} imports ${specifier}`);
          }
        } else if (specifier.startsWith(".") && !staysInside(file, specifier)) {
          violations.push(`${where} imports ${specifier}, which leaves the Plugin folder`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("keeps import-report.ts free of runtime imports so the node project can load it", () => {
    const text = readFileSync(join(ROOT, "import-report.ts"), "utf8");
    expect(runtimeModuleEdges(text)).toEqual([]);
  });

  it("counts only non-type imports and re-exports as runtime edges", () => {
    expect(runtimeModuleEdges('import type { A } from "./a";')).toEqual([]);
    expect(runtimeModuleEdges('import { type A, type B } from "./a";')).toEqual([]);
    expect(runtimeModuleEdges('export type { A } from "./a";')).toEqual([]);
    expect(runtimeModuleEdges('import { A } from "./a";')).toEqual(["./a"]);
    expect(runtimeModuleEdges('import A, { type B } from "./a";')).toEqual(["./a"]);
    expect(runtimeModuleEdges('import "./a";')).toEqual(["./a"]);
    expect(runtimeModuleEdges('export * from "./a";')).toEqual(["./a"]);
    expect(runtimeModuleEdges('const module = import("./a");')).toEqual(["./a"]);
  });

  it("loads the Worker's Remote DOM polyfill before any other SDK import", () => {
    const entry = importSpecifiers(readFileSync(join(ROOT, "index.tsx"), "utf8"));
    expect(entry[0]).toBe("@/plugin-sdk/worker-ui");
  });
});
