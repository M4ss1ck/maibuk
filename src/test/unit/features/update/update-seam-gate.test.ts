import { readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const REPO_ROOT = resolve(SRC_ROOT, "..");
const SEAM_FILE = resolve(SRC_ROOT, "features/update/e2e-seam.ts");
const MAIN_FILE = resolve(SRC_ROOT, "main.tsx");

const VALUE_IMPORT_PATTERNS = [
  /\bimport\s+(?!type\b)[^;]*?\bfrom\s+["']([^"']+)["']/g,
  /\bimport\s+["']([^"']+)["']/g,
  /\bexport\s+(?!type\b)[^;]*?\bfrom\s+["']([^"']+)["']/g,
];

function stripQuery(specifier: string): string {
  return specifier.replace(/[?#].*$/, "");
}

function resolveTsModule(base: string): string | null {
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    resolve(base, "index.ts"),
    resolve(base, "index.tsx"),
  ];
  for (const candidate of candidates) {
    if (!candidate.endsWith(".ts") && !candidate.endsWith(".tsx")) continue;
    if (statSync(candidate, { throwIfNoEntry: false })?.isFile()) return candidate;
  }
  return null;
}

function resolveSpecifier(specifier: string, fromFile: string): string | null {
  const clean = stripQuery(specifier);
  if (clean.startsWith(".")) return resolveTsModule(resolve(dirname(fromFile), clean));
  if (clean.startsWith("@/")) return resolveTsModule(resolve(SRC_ROOT, clean.slice(2)));
  return null;
}

function extractValueSpecifiers(source: string): string[] {
  const specs: string[] = [];
  for (const pattern of VALUE_IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) specs.push(match[1]);
  }
  return specs;
}

function walkEntryGraph(): Set<string> {
  const entry = MAIN_FILE;
  const files = new Set<string>([entry]);
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    for (const specifier of extractValueSpecifiers(readFileSync(file, "utf8"))) {
      const resolved = resolveSpecifier(specifier, file);
      if (resolved !== null && !files.has(resolved)) {
        files.add(resolved);
        queue.push(resolved);
      }
    }
  }
  return files;
}

describe("the Update seam is absent from a shipped build", () => {
  const reachable = walkEntryGraph();

  it("reaches the app entry to prove the walk works", () => {
    expect([...reachable].some((file) => file.endsWith("/App.tsx"))).toBe(true);
  });

  it("never statically imports the update seam", () => {
    expect(reachable.has(SEAM_FILE)).toBe(false);
    const main = readFileSync(MAIN_FILE, "utf8");
    expect(main).not.toMatch(/\bimport\s+[^;]*?from\s+["']@\/features\/update\/e2e-seam["']/);
  });

  it("gates the seam behind its own statically replaceable flag", () => {
    const main = readFileSync(MAIN_FILE, "utf8");
    expect(main).toMatch(
      /const UPDATE_SEAM_ENABLED = import\.meta\.env\.VITE_E2E_UPDATE_SEAM === "1";/
    );
    expect(main).not.toMatch(/UPDATE_SEAM_ENABLED[^;]*VITE_E2E_BUILTIN_SEED/);
    expect(main).toContain('import("@/features/update/e2e-seam")');
  });

  it("only installs the seam inside the guarded block", () => {
    const main = readFileSync(MAIN_FILE, "utf8");
    expect(main).toMatch(
      /const installUpdateSeamForE2E = async \(\) => \{\s*const \{ installUpdateSeam \} = await import\("@\/features\/update\/e2e-seam"\);\s*installUpdateSeam\(\);\s*\};/
    );
    expect(main).toMatch(/if \(UPDATE_SEAM_ENABLED\) void installUpdateSeamForE2E\(\);/);
    expect(main.match(/installUpdateSeam\(\)/g)).toHaveLength(1);
  });

  it("keeps the seam out of the plugin loading routine", () => {
    const main = readFileSync(MAIN_FILE, "utf8");
    const loadPlugins = main.indexOf("const loadPlugins = async () => {");
    const schedule = main.indexOf("requestIdleCallback(loadPlugins)");
    const seam = main.indexOf("installUpdateSeamForE2E");
    expect(loadPlugins).toBeGreaterThan(-1);
    expect(schedule).toBeGreaterThan(loadPlugins);
    expect(seam).toBeGreaterThan(-1);
    expect(seam < loadPlugins || seam > schedule).toBe(true);
  });

  it("sets the update seam flag in the E2E web build", () => {
    const steps = readFileSync(resolve(REPO_ROOT, "e2e/run-steps.mjs"), "utf8");
    expect(steps).toContain('VITE_E2E_UPDATE_SEAM: "1"');
  });
});
