import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { walkEntryGraph } from "../../../support/entry-graph";

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const REPO_ROOT = resolve(SRC_ROOT, "..");
const SEAM_FILE = resolve(SRC_ROOT, "features/plugins/launch-seam.ts");
const MAIN_FILE = resolve(SRC_ROOT, "main.tsx");
const IDLE_FILE = resolve(REPO_ROOT, "e2e/support/idle.ts");

function readMain(): string {
  return readFileSync(MAIN_FILE, "utf8");
}

describe("the Plugin launch seam is absent from a shipped build", () => {
  const reachable = walkEntryGraph(SRC_ROOT).files;

  it("reaches the app entry to prove the walk works", () => {
    expect([...reachable].some((file) => file.endsWith("/App.tsx"))).toBe(true);
  });

  it("never statically imports the launch seam", () => {
    expect(reachable.has(SEAM_FILE)).toBe(false);
    expect(readMain()).not.toMatch(
      /\bimport\s+[^;]*?from\s+["']@\/features\/plugins\/launch-seam["']/
    );
  });

  it("only dynamically imports the seam inside the endpoint seam gate", () => {
    const main = readMain();
    expect(main).toMatch(
      /const ENDPOINT_SEAM_ENABLED = import\.meta\.env\.VITE_E2E_ENDPOINT_SEAM === "1";/
    );
    expect(main).not.toMatch(/ENDPOINT_SEAM_ENABLED[^;]*VITE_E2E_BUILTIN_SEED/);
    expect(main.match(/import\(\s*"@\/features\/plugins\/launch-seam"\s*\)/g)).toHaveLength(1);
    expect(main).toMatch(
      /if \(ENDPOINT_SEAM_ENABLED\) \{\s*const \{ installPluginLaunchSeam, trackPluginLaunch \} = await import\(\s*"@\/features\/plugins\/launch-seam"\s*\);\s*installPluginLaunchSeam\(\);\s*await trackPluginLaunch\(loadPluginsBody\);\s*\}/
    );
    expect(main.match(/installPluginLaunchSeam\(\)/g)).toHaveLength(1);
    expect(main.match(/trackPluginLaunch\(loadPluginsBody\)/g)).toHaveLength(1);
  });

  it("runs the load body untracked outside the gate", () => {
    const main = readMain();
    expect(main.indexOf("const loadPluginsBody = async () => {")).toBeGreaterThan(-1);
    expect(main).toMatch(/else \{\s*await loadPluginsBody\(\);\s*\}/);
  });

  it("keeps the deferred launch schedule after the wrapper", () => {
    const main = readMain();
    const wrapper = main.indexOf("const loadPlugins = async () => {");
    const schedule = main.indexOf(
      'if (typeof requestIdleCallback === "function") requestIdleCallback(loadPlugins);'
    );
    expect(wrapper).toBeGreaterThan(-1);
    expect(schedule).toBeGreaterThan(wrapper);
  });

  it("waits on the marker in the E2E helper, with no fixed-duration settle", () => {
    const idle = readFileSync(IDLE_FILE, "utf8");
    const helper = idle.slice(idle.indexOf("export async function waitForIdleWork"));
    expect(helper).toContain("waitForFunction");
    expect(helper).toContain("__maibukPluginLaunchSeam");
    expect(helper).not.toMatch(/setTimeout\([^)]*,\s*\d/);
    expect(helper).not.toMatch(/requestIdleCallback/);
  });
});
