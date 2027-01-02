import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePluginLocale, parsePluginManifest } from "@/features/plugins/manifest-validate";

describe("Reader manifest", () => {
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

  it("runs on desktop, the web, and Android, on demand, with custom UI", () => {
    const parsed = manifest();
    expect(parsed.platforms).toEqual(["desktop", "web", "android"]);
    expect(parsed.lifecycle).toBe("on-demand");
    expect(parsed.customUi).toBe(true);
    expect(parsed.apiVersion).toBe("^0.1.29");
  });

  it("declares the Documents Canvas Reference source and the API version it needs", () => {
    const parsed = manifest();
    expect(parsed.apiVersion).toBe("^0.1.29");
    expect(parsed.contributes?.canvasReferenceSources).toEqual([
      { id: "documents", label: "Documents", icon: "book-open-text", preview: "portrait" },
    ]);
  });

  it("declares three read-only Plugin Tools for outside callers", () => {
    const tools = manifest().contributes?.tools ?? [];
    expect(tools.map((tool) => tool.id)).toEqual([
      "listDocuments",
      "readHighlights",
      "readBookmarks",
    ]);
    for (const tool of tools) {
      expect(tool.writes).toBe(false);
      expect(tool.input.additionalProperties).toBe(false);
      expect(tool.input.type).toBe("object");
    }
    const [list, highlights, bookmarks] = tools;
    expect(list.input.required).toBeUndefined();
    expect(highlights.input.required).toEqual(["document"]);
    expect(bookmarks.input.required).toEqual(["document"]);
    for (const tool of [highlights, bookmarks]) {
      expect(tool.input.properties).toMatchObject({
        document: { type: "string", minLength: 1 },
        cursor: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      });
    }
    expect(list.input.properties).toMatchObject({
      query: { type: "string" },
      cursor: { type: "string" },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    });
  });

  it("requires only File Grants; Library writes and saves stay optional (#961)", () => {
    const parsed = manifest();
    expect(parsed.permissions.required).toEqual(["files:pick", "clipboard"]);
    expect(parsed.permissions.optional).toEqual(["library:write", "files:save"]);
  });

  it("opens the Shelf Frame from a navigating Command behind a sidebar entry", () => {
    const contributes = manifest().contributes;
    const open = contributes?.commands?.find((command) => command.id === "openReader");
    expect(open?.navigates).toBe(true);
    const page = contributes?.pages?.find((candidate) => candidate.id === "reader");
    expect(page).toMatchObject({
      title: "Reader",
      command: "openReader",
      frame: "assets/ui/shelf.html",
      hideTitle: true,
    });
    expect(contributes?.sidebarEntries).toEqual([{ page: "reader", icon: "book-open-text" }]);
  });

  it("declares the reading page as a whole-page Frame with a navigating Command", () => {
    const contributes = manifest().contributes;
    const page = contributes?.pages?.find((candidate) => candidate.id === "document");
    expect(page).toMatchObject({
      command: "openDocument",
      frame: "assets/ui/reader.html",
      hideBack: true,
    });
    const open = contributes?.commands?.find((command) => command.id === "openDocument");
    expect(open?.navigates).toBe(true);
    expect(open?.contexts).toEqual(["reader"]);
  });

  it("declares the Command set, with reading Commands on both Reader pages", () => {
    const commands = manifest().contributes?.commands ?? [];
    expect(commands.map((command) => command.id)).toEqual([
      "openReader",
      "openFile",
      "importFiles",
      "importFolder",
      "openDocument",
      "nextPage",
      "previousPage",
      "firstPage",
      "lastPage",
      "findInDocument",
      "toggleContents",
      "toggleBookmark",
      "showBookmarks",
      "showHighlights",
      "sendHighlightsToNote",
      "exportHighlights",
      "highlightSelection",
      "noteSelection",
      "lookUpSelection",
      "zoomIn",
      "zoomOut",
      "fitWidth",
      "fitPage",
      "increaseFontSize",
      "decreaseFontSize",
      "toggleContinuousScroll",
      "toggleReadingBars",
      "toggleFullScreen",
      "previousChapter",
      "nextChapter",
      "toggleStatusBar",
      "chooseTapZoneLayout",
      "textSettings",
      "chooseFont",
      "codeView",
      "customStyle",
      "importFont",
      "backToShelf",
      "removeFromShelf",
      "locateDocument",
      "searchShelf",
      "showShelfOptions",
      "clearShelfFilters",
      "newCollection",
      "renameCollection",
      "deleteCollection",
      "cancelImport",
      "viewImportReport",
      "showStats",
      "documentStats",
    ]);
    for (const id of ["openReader", "openFile", "importFiles", "importFolder"]) {
      expect(commands.find((command) => command.id === id)?.contexts, id).toEqual(["global"]);
    }
    for (const id of [
      "nextPage",
      "previousPage",
      "firstPage",
      "lastPage",
      "findInDocument",
      "toggleContents",
      "toggleBookmark",
      "showBookmarks",
      "showHighlights",
      "sendHighlightsToNote",
      "exportHighlights",
      "highlightSelection",
      "noteSelection",
      "lookUpSelection",
      "zoomIn",
      "zoomOut",
      "fitWidth",
      "fitPage",
      "increaseFontSize",
      "decreaseFontSize",
      "toggleContinuousScroll",
      "toggleReadingBars",
      "toggleFullScreen",
      "previousChapter",
      "nextChapter",
      "toggleStatusBar",
      "chooseTapZoneLayout",
      "textSettings",
      "chooseFont",
      "codeView",
      "customStyle",
      "importFont",
      "backToShelf",
    ]) {
      expect(commands.find((command) => command.id === id)?.contexts, id).toEqual([
        "document",
        "reader",
      ]);
    }
    expect(commands.find((command) => command.id === "toggleReadingBars")?.defaults).toEqual([
      ["m"],
    ]);
    expect(commands.find((command) => command.id === "toggleFullScreen")?.defaults).toEqual([
      ["f"],
    ]);
    for (const id of [
      "removeFromShelf",
      "locateDocument",
      "cancelImport",
      "viewImportReport",
      "showStats",
    ]) {
      expect(commands.find((command) => command.id === id)?.contexts, id).toEqual(["reader"]);
    }
  });

  it("offers the Shelf's row Commands on the Shelf page, with no default shortcuts", () => {
    const commands = manifest().contributes?.commands ?? [];
    for (const [id, label] of [
      ["removeFromShelf", "Remove from Shelf…"],
      ["locateDocument", "Locate"],
    ] as const) {
      const command = commands.find((candidate) => candidate.id === id);
      expect(command?.contexts, id).toEqual(["reader"]);
      expect(command?.label, id).toBe(label);
      expect(command?.defaults, id).toBeUndefined();
    }
  });

  it("binds Find in Document to Ctrl or Cmd+F, which searches the Shelf on the Shelf (#945)", () => {
    const commands = manifest().contributes?.commands ?? [];
    expect(commands.find((command) => command.id === "findInDocument")?.defaults).toEqual([
      ["Mod+f"],
    ]);
  });

  it("offers the Collection Commands on the Shelf page, with no default shortcuts (#946)", () => {
    const commands = manifest().contributes?.commands ?? [];
    for (const [id, label] of [
      ["newCollection", "New Collection…"],
      ["renameCollection", "Rename Collection…"],
      ["deleteCollection", "Delete Collection…"],
    ] as const) {
      const command = commands.find((candidate) => candidate.id === id);
      expect(command?.contexts, id).toEqual(["reader"]);
      expect(command?.label, id).toBe(label);
      expect(command?.defaults, id).toBeUndefined();
    }
  });

  it("offers the Shelf's search and view Commands on the Shelf page (#945)", () => {
    const commands = manifest().contributes?.commands ?? [];
    for (const [id, label, defaults] of [
      ["searchShelf", "Search the Shelf", [["/"]]],
      ["showShelfOptions", "View, sort and filter…", undefined],
      ["clearShelfFilters", "Clear Shelf filters", undefined],
    ] as const) {
      const command = commands.find((candidate) => candidate.id === id);
      expect(command?.contexts, id).toEqual(["reader"]);
      expect(command?.label, id).toBe(label);
      expect(command?.defaults, id).toEqual(defaults);
    }
  });

  it("localizes its host-visible strings through locales/<lang>.json", () => {
    const parsed = manifest();
    for (const language of ["en", "es"] as const) {
      const locale = readFileSync(join(__dirname, "locales", `${language}.json`), "utf8");
      const result = parsePluginLocale(locale, language, parsed);
      expect(result.ok ? [] : result.problems).toEqual([]);
    }
  });
});
