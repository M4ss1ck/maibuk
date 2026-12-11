import { readdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = __dirname;
const VENDOR_DIR = join(ROOT, "vendor");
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

function vendorHasImports(): boolean {
  return listFiles(VENDOR_DIR).some((file) => {
    if (!/\.(ts|tsx|js|mjs)$/.test(file)) return false;
    return importSpecifiers(readFileSync(file, "utf8")).length > 0;
  });
}

function staysInside(fromFile: string, specifier: string): boolean {
  const target = resolve(dirname(fromFile), specifier);
  const inside = relative(ROOT, target);
  return inside === "" || (!inside.startsWith("..") && !isAbsolute(inside));
}

const skipVendor = !vendorHasImports();
const files = listFiles(ROOT).filter(
  (file) =>
    SOURCE_PATTERN.test(file) &&
    !TEST_PATTERN.test(file) &&
    !TEST_SUPPORT_PATTERN.test(file) &&
    !(skipVendor && file.startsWith(VENDOR_DIR))
);

describe("Echoes import boundary", () => {
  it("finds its own source files to scan", () => {
    expect(files.length).toBeGreaterThan(0);
    expect(files).toContain(join(ROOT, "runtime.tsx"));
    expect(files).toContain(join(ROOT, "find-echoes.ts"));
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

  it("loads the Worker's Remote DOM polyfill before any other SDK import", () => {
    const entry = importSpecifiers(readFileSync(join(ROOT, "index.tsx"), "utf8"));
    expect(entry[0]).toBe("@/plugin-sdk/worker-ui");
  });
});
