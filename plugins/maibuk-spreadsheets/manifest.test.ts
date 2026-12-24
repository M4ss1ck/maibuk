import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePluginLocale, parsePluginManifest } from "@/features/plugins/manifest-validate";
import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";
import { DATA_VERSION } from "./spreadsheets";

describe("Spreadsheets manifest", () => {
  const text = readFileSync(join(__dirname, "manifest.json"), "utf8");

  function manifest() {
    const result = parsePluginManifest(text, { builtIn: true });
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    return result.manifest;
  }

  it("passes Built-in Plugin manifest validation", () => {
    const result = parsePluginManifest(text, { builtIn: true });
    expect(result.ok ? [] : result.problems).toEqual([]);
  });

  it("runs on the web and desktop, with Library reads, editor writes, and file pick and save", () => {
    expect(manifest().platforms).toEqual(["web", "desktop"]);
    expect(manifest().permissions.required).toEqual([
      "library:read",
      "editor:write",
      "files:pick",
      "files:save",
    ]);
    expect(manifest().dataVersion).toBe(DATA_VERSION);
  });

  it("opens the list from a sidebar entry and the editor page without host chrome", () => {
    const contributes = manifest().contributes;
    expect(contributes?.sidebarEntries).toEqual([{ page: "spreadsheets", icon: "table-2" }]);
    expect(contributes?.pages?.find((page) => page.id === "spreadsheet")).toMatchObject({
      command: "openSpreadsheet",
      hideTitle: true,
      hideBack: true,
    });
  });

  it("localizes its host-visible strings in English and Spanish", () => {
    const parsed = manifest();
    const expected = [
      "name",
      "description",
      ...(parsed.contributes?.commands ?? []).map((command) => `commands.${command.id}.label`),
      ...(parsed.contributes?.pages ?? []).map((page) => `pages.${page.id}.title`),
    ].sort();
    for (const language of ["en", "es"] as const) {
      const locale = readFileSync(join(__dirname, "locales", `${language}.json`), "utf8");
      const result = parsePluginLocale(locale, language, parsed);
      expect(result.ok ? [] : result.problems).toEqual([]);
      expect(Object.keys(JSON.parse(locale)).sort()).toEqual(expected);
    }
  });

  it("ships every runtime string in English and Spanish", () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
    for (const [key, value] of Object.entries(es)) expect(value, key).not.toBe("");
  });
});
