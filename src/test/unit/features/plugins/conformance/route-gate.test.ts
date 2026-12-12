import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { walkEntryGraph } from "../../../../support/entry-graph";

import en from "@/locales/en.json";
import es from "@/locales/es.json";

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const CONFORMANCE_DIR = resolve(SRC_ROOT, "features/plugins/conformance");

describe("the conformance route is absent from a shipped build", () => {
  const reachable = walkEntryGraph(SRC_ROOT).files;

  it("reaches the app entry to prove the walk works", () => {
    expect([...reachable].some((file) => file.endsWith("/App.tsx"))).toBe(true);
  });

  it("never statically imports the conformance module", () => {
    const imported = [...reachable].filter((file) => file.startsWith(`${CONFORMANCE_DIR}/`));
    expect(imported).toEqual([]);
  });

  it("guards the route and the redirect with the statically replaceable flag", () => {
    const app = readFileSync(resolve(SRC_ROOT, "App.tsx"), "utf8");
    expect(app).toContain('import.meta.env.VITE_PLUGIN_CONFORMANCE === "1"');
    expect(app).toContain('const CONFORMANCE_ROUTE = "/__conformance/plugins"');
    expect(app).toContain("path={CONFORMANCE_ROUTE}");
    expect(app).toContain("to={CONFORMANCE_ROUTE}");
    expect(app).toContain('import("@/features/plugins/conformance")');
    expect(app).not.toMatch(/\bimport\s+[^;]*?from\s+["']@\/features\/plugins\/conformance["']/);
  });

  it("redirects `/` at render time, not as a sibling flat `/` route the Layout branch outranks", () => {
    const app = readFileSync(resolve(SRC_ROOT, "App.tsx"), "utf8");
    expect(app).toMatch(
      /if \(CONFORMANCE_ENABLED && pathname === "\/"\) \{\s*return <Navigate to=\{CONFORMANCE_ROUTE\} replace \/>;/
    );
    expect(app).not.toContain('path="/" element={<Navigate');
  });

  it("wraps the lazy conformance route in a Suspense boundary", () => {
    const app = readFileSync(resolve(SRC_ROOT, "App.tsx"), "utf8");
    expect(app).toMatch(/<Suspense fallback=\{null\}>\s*<ConformancePage \/>/);
  });
});

describe("the conformance status copy", () => {
  it("defines the status strings in both locales", () => {
    for (const locale of [en, es]) {
      for (const key of ["running", "done", "error"] as const) {
        expect(locale.plugins.conformance[key].length, key).toBeGreaterThan(0);
      }
    }
  });
});
