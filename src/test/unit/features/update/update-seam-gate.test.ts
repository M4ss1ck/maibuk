import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { walkEntryGraph } from "../../../support/entry-graph";

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const REPO_ROOT = resolve(SRC_ROOT, "..");
const SEAM_FILE = resolve(SRC_ROOT, "features/update/e2e-seam.ts");
const MAIN_FILE = resolve(SRC_ROOT, "main.tsx");
const SEAM_CALL = "if (UPDATE_SEAM_ENABLED) void installUpdateSeamForE2E();";

function readMain(): string {
  return readFileSync(MAIN_FILE, "utf8");
}

describe("the Update seam is absent from a shipped build", () => {
  const reachable = walkEntryGraph(SRC_ROOT);

  it("reaches the app entry to prove the walk works", () => {
    expect([...reachable.files].some((file) => file.endsWith("/App.tsx"))).toBe(true);
  });

  it("never statically imports the update seam", () => {
    expect(reachable.files.has(SEAM_FILE)).toBe(false);
    expect(readMain()).not.toMatch(/\bimport\s+[^;]*?from\s+["']@\/features\/update\/e2e-seam["']/);
  });

  it("gates the seam behind its own statically replaceable flag", () => {
    const main = readMain();
    expect(main).toMatch(
      /const UPDATE_SEAM_ENABLED = import\.meta\.env\.VITE_E2E_UPDATE_SEAM === "1";/
    );
    expect(main).not.toMatch(/UPDATE_SEAM_ENABLED[^;]*VITE_E2E_BUILTIN_SEED/);
  });

  it("imports and installs the seam exactly once, inside the guarded helper", () => {
    const main = readMain();
    expect(main).toMatch(
      /const installUpdateSeamForE2E = async \(\) => \{\s*const \{ installUpdateSeam \} = await import\("@\/features\/update\/e2e-seam"\);\s*installUpdateSeam\(\);\s*\};/
    );
    expect(main.match(/import\("@\/features\/update\/e2e-seam"\)/g)).toHaveLength(1);
    expect(main.match(/installUpdateSeam\(\)/g)).toHaveLength(1);
    expect(main.match(/installUpdateSeamForE2E/g)).toHaveLength(2);
  });

  it("only calls the helper inside the guarded block", () => {
    const main = readMain();
    expect(main).toMatch(/if \(UPDATE_SEAM_ENABLED\) void installUpdateSeamForE2E\(\);/);
    expect(main.match(/if \(UPDATE_SEAM_ENABLED\)/g)).toHaveLength(1);
  });

  it("keeps the seam call out of the plugin loading routine", () => {
    const main = readMain();
    const loadPlugins = main.indexOf("const loadPlugins = async () => {");
    const schedule = main.indexOf("requestIdleCallback(loadPlugins)");
    const seamCall = main.indexOf(SEAM_CALL);
    expect(loadPlugins).toBeGreaterThan(-1);
    expect(schedule).toBeGreaterThan(loadPlugins);
    expect(seamCall).toBeGreaterThan(-1);
    expect(seamCall < loadPlugins || seamCall > schedule).toBe(true);
  });

  it("sets the update seam flag in the E2E web build", () => {
    const steps = readFileSync(resolve(REPO_ROOT, "e2e/run-steps.mjs"), "utf8");
    expect(steps).toContain('VITE_E2E_UPDATE_SEAM: "1"');
  });
});
