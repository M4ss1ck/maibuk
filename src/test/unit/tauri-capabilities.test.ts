import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function readJson(relative: string): { permissions?: string[] } & Record<string, unknown> {
  return JSON.parse(readFileSync(join(process.cwd(), relative), "utf-8")) as {
    permissions?: string[];
  } & Record<string, unknown>;
}

const FORBIDDEN_SQL_PERMISSIONS = ["sql:default", "sql:allow-load", "sql:allow-close"];

describe("tauri sql capabilities", () => {
  for (const file of [
    "src-tauri/capabilities/desktop.json",
    "src-tauri/capabilities/android.json",
  ]) {
    describe(file, () => {
      it("grants no load or close permission to the webview", () => {
        const capability = readJson(file);
        const permissions = capability.permissions ?? [];

        for (const denied of FORBIDDEN_SQL_PERMISSIONS) {
          expect(permissions).not.toContain(denied);
        }
      });

      it("keeps execute and select for the app-owned Library pool", () => {
        const capability = readJson(file);
        const permissions = capability.permissions ?? [];

        expect(permissions).toContain("sql:allow-execute");
        expect(permissions).toContain("sql:allow-select");
      });
    });
  }

  it("has no sql preload in the Tauri config", () => {
    const config = readJson("src-tauri/tauri.conf.json");
    const plugins = (config.plugins ?? {}) as Record<string, unknown>;

    expect(plugins).not.toHaveProperty("sql");
  });
});

describe("tauri http capabilities", () => {
  function httpEntry(file: string): unknown {
    const permissions = (readJson(file).permissions ?? []) as unknown[];
    return permissions.find(
      (permission) =>
        typeof permission === "object" &&
        permission !== null &&
        (permission as { identifier?: unknown }).identifier === "http:default"
    );
  }

  it("grants Plugin network.fetch the same http scope on Android as on desktop", () => {
    const desktop = httpEntry("src-tauri/capabilities/desktop.json");

    expect(desktop).toEqual({
      identifier: "http:default",
      allow: [{ url: "https://*:*" }, { url: "http://*:*" }],
    });
    expect(httpEntry("src-tauri/capabilities/android.json")).toEqual(desktop);
  });

  it("pins the http npm package to the exact Rust crate version, since their IPC changes within a minor", () => {
    const pkg = readJson("package.json") as { dependencies?: Record<string, string> };
    const lock = readFileSync(join(process.cwd(), "src-tauri/Cargo.lock"), "utf-8");
    const crate = lock.match(/name = "tauri-plugin-http"\nversion = "([^"]+)"/)?.[1];

    expect(crate).toBeDefined();
    expect(pkg.dependencies?.["@tauri-apps/plugin-http"]).toBe(crate);
  });
});
