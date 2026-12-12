import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { walkEntryGraph } from "../../../support/entry-graph";

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const REPO_ROOT = resolve(SRC_ROOT, "..");
const SEAM_FILE = resolve(SRC_ROOT, "features/plugins/endpoint-seam.ts");

describe("the Plugin Endpoint seam is absent from a shipped build", () => {
  const reachable = walkEntryGraph(SRC_ROOT).files;

  it("reaches the app entry to prove the walk works", () => {
    expect([...reachable].some((file) => file.endsWith("/App.tsx"))).toBe(true);
  });

  it("never statically imports the endpoint seam", () => {
    expect(reachable.has(SEAM_FILE)).toBe(false);
  });

  it("gates the seam behind the statically replaceable flag in main.tsx", () => {
    const main = readFileSync(resolve(SRC_ROOT, "main.tsx"), "utf8");
    expect(main).toContain('import.meta.env.VITE_E2E_ENDPOINT_SEAM === "1"');
    expect(main).not.toMatch(/ENDPOINT_SEAM_ENABLED[^;]*VITE_E2E_BUILTIN_SEED/);
    expect(main).toContain('import("@/features/plugins/endpoint-seam")');
    expect(main).not.toMatch(/\bimport\s+[^;]*?from\s+["']@\/features\/plugins\/endpoint-seam["']/);
  });

  it("only installs the seam inside the guarded block", () => {
    const main = readFileSync(resolve(SRC_ROOT, "main.tsx"), "utf8");
    expect(main).toMatch(
      /const ENDPOINT_SEAM_ENABLED = import\.meta\.env\.VITE_E2E_ENDPOINT_SEAM === "1";/
    );
    expect(main).toMatch(
      /if \(ENDPOINT_SEAM_ENABLED\) \{\s*const \{ installEndpointSeam \} = await import\("@\/features\/plugins\/endpoint-seam"\);\s*installEndpointSeam\(\);\s*\}/
    );
    expect(main.match(/installEndpointSeam\(\)/g)).toHaveLength(1);
  });

  it("sets the endpoint seam flag in the E2E web build and the PR screenshots build", () => {
    const steps = readFileSync(resolve(REPO_ROOT, "e2e/run-steps.mjs"), "utf8");
    expect(steps).toContain('VITE_E2E_ENDPOINT_SEAM: "1"');
    const screenshots = readFileSync(resolve(REPO_ROOT, "scripts/pr-screenshots.sh"), "utf8");
    expect(screenshots).toContain("VITE_E2E_ENDPOINT_SEAM=1");
  });
});
