import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { walkEntryGraph } from "../../../support/entry-graph";

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const BENCH_DIR = resolve(SRC_ROOT, "features/plugins/bench");

describe("the Plugins bench driver is absent from a shipped build", () => {
  const reachable = walkEntryGraph(SRC_ROOT).files;

  it("reaches the app entry to prove the walk works", () => {
    expect([...reachable].some((file) => file.endsWith("/App.tsx"))).toBe(true);
  });

  it("never statically imports the bench driver module", () => {
    const imported = [...reachable].filter((file) => file.startsWith(`${BENCH_DIR}/`));
    expect(imported).toEqual([]);
  });

  it("gates the seed and the driver behind the statically replaceable flag", () => {
    const main = readFileSync(resolve(SRC_ROOT, "main.tsx"), "utf8");
    expect(main).toContain('import.meta.env.VITE_PLUGIN_BENCH_DRIVER === "1"');
    expect(main).toContain('import("@/features/plugins/bench")');
    expect(main).not.toMatch(/\bimport\s+[^;]*?from\s+["']@\/features\/plugins\/bench["']/);
  });
});
