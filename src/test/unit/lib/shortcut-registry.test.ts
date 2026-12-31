import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EDITOR_COMMANDS } from "@/components/editor/editor-commands";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";
import type { PluginManifest } from "@/features/plugins/types";
import en from "@/locales/en.json";
import es from "@/locales/es.json";
import {
  COMMAND_IDS,
  COMMAND_RENAMES,
  COMMANDS,
  ROUTE_CONTEXTS,
  SHORTCUT_SECTIONS,
  commandSection,
  fixedShortcuts,
  getCommand,
  isCoreCommandId,
  registerPluginCommands,
  type CommandDef,
  type ShortcutContext,
} from "@/lib/shortcut-registry";
import { normalizeShortcut } from "@/lib/shortcut-keys";
import {
  defaultShortcuts,
  effectiveShortcuts,
  findConflicts,
  findDefaultConflicts,
  isBindingActive,
} from "@/lib/shortcut-resolve";

function lookup(messages: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => {
    return node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined;
  }, messages);
}

const ALL_CONTEXTS: ShortcutContext[] = [
  "global",
  "bookList",
  "bookEditor",
  "coverDesigner",
  "export",
  "notes",
  "canvas",
  "ephemeral",
  "editor",
  "noteItem",
  "chapterItem",
  "canvasNode",
  "image",
  "footnoteItem",
];

describe("command registry", () => {
  it.each(COMMAND_IDS)("%s has a label in both locales", (id) => {
    const { labelKey } = COMMANDS[id] as CommandDef;
    expect(typeof lookup(en, labelKey)).toBe("string");
    expect(typeof lookup(es, labelKey)).toBe("string");
  });

  it.each(COMMAND_IDS)(
    "%s names a Context its prefix agrees with, except Focus (global) and Dictation (global or editor)",
    (id) => {
      const definition: CommandDef = COMMANDS[id];
      const prefix = id.split(".")[0];
      expect(definition.contexts.length).toBeGreaterThan(0);
      if (prefix === "common") expect(definition.contexts.length).toBeGreaterThan(1);
      else if (prefix === "tutorial") expect(definition.contexts).toEqual(["global"]);
      else if (prefix === "focus") expect(definition.contexts).toEqual(["global"]);
      else if (prefix === "dictation") {
        for (const context of definition.contexts) expect(["global", "editor"]).toContain(context);
      } else if (prefix === "coverDesigner") {
        expect(definition.contexts.filter((c) => c !== "presentationEditor")).toEqual([prefix]);
      } else expect(definition.contexts).toEqual([prefix]);
    }
  );

  it.each(COMMAND_IDS)("%s writes every Shortcut in canonical form", (id) => {
    const definition: CommandDef = COMMANDS[id];
    const all = [...definition.defaults, ...(definition.fixed ?? []), ...(definition.web ?? [])];
    for (const shortcut of all) expect(normalizeShortcut(shortcut)).toEqual(shortcut);
  });

  it("gives a Sealed Command Fixed Shortcuts only, and every Fixed Shortcut a reason", () => {
    for (const id of COMMAND_IDS) {
      const definition: CommandDef = COMMANDS[id];
      if (definition.sealed) {
        expect(definition.defaults, id).toEqual([]);
        expect(definition.fixed?.length, id).toBeGreaterThan(0);
      }
      if (definition.fixed) {
        expect(typeof lookup(en, definition.fixedReasonKey ?? ""), id).toBe("string");
        expect(typeof lookup(es, definition.fixedReasonKey ?? ""), id).toBe("string");
      }
    }
  });

  it("ships no Default Shortcut that conflicts with another on desktop or web", () => {
    expect(findDefaultConflicts(false)).toEqual([]);
    expect(findDefaultConflicts(true)).toEqual([]);
  });

  it("yieldsTo only names existing core Commands that share a Context", () => {
    for (const id of COMMAND_IDS) {
      const definition: CommandDef = COMMANDS[id];
      for (const target of definition.yieldsTo ?? []) {
        expect(isCoreCommandId(target), `${id} yieldsTo ${target}`).toBe(true);
        if (!isCoreCommandId(target)) continue;
        const other: CommandDef = COMMANDS[target];
        expect(
          definition.contexts.some((context) => other.contexts.includes(context)),
          `${id} yieldsTo ${target}`
        ).toBe(true);
      }
    }
  });

  it("gives the Canvas stacking Commands their Default Shortcuts on desktop and web", () => {
    for (const web of [false, true]) {
      expect(effectiveShortcuts("canvasNode.bringForward", {}, web)).toEqual([["]"]]);
      expect(effectiveShortcuts("canvasNode.sendBackward", {}, web)).toEqual([["["]]);
      expect(effectiveShortcuts("canvasNode.bringToFront", {}, web)).toEqual([["Mod+]"]]);
      expect(effectiveShortcuts("canvasNode.sendToBack", {}, web)).toEqual([["Mod+["]]);
    }
  });

  it("opens the Command Palette with F1 and Mod+Shift+P on desktop, F1 only on web", () => {
    expect(effectiveShortcuts("global.openCommandPalette", {}, false)).toEqual([
      ["F1"],
      ["Mod+Shift+p"],
    ]);
    expect(effectiveShortcuts("global.openCommandPalette", {}, true)).toEqual([["F1"]]);
  });

  it("keeps Always on Top on Mod+Alt+T on desktop and web", () => {
    expect(effectiveShortcuts("global.toggleAlwaysOnTop", {}, false)).toEqual([["Mod+Alt+t"]]);
    expect(effectiveShortcuts("global.toggleAlwaysOnTop", {}, true)).toEqual([["Mod+Alt+t"]]);
  });

  it("lists the commandPalette Context on every route except /embed", () => {
    for (const [route, contexts] of Object.entries(ROUTE_CONTEXTS)) {
      if (route === "/embed") expect(contexts).toEqual([]);
      else expect(contexts, route).toContain("commandPalette");
    }
  });

  it("registers the Data Table Commands in the dataTable Context with no Default Shortcuts", () => {
    const ids = [
      "dataTable.focusFilter",
      "dataTable.selectAll",
      "dataTable.clearSelection",
      "dataTable.toggleDensity",
      "dataTable.export",
      "dataTable.resetView",
      "dataTable.openColumnMenu",
    ] as const;
    for (const id of ids) {
      expect(COMMAND_IDS, id).toContain(id);
      const definition: CommandDef = COMMANDS[id];
      expect(definition.contexts, id).toEqual(["dataTable"]);
      expect(definition.defaults, id).toEqual([]);
    }
    expect(ROUTE_CONTEXTS["/settings"], "/settings").toContain("dataTable");
  });

  it("declares the Contexts of every route in App.tsx", () => {
    const app = readFileSync(join(process.cwd(), "src/App.tsx"), "utf8");
    const paths = [...app.matchAll(/<Route\s+path="([^"]+)"/g)].map((match) =>
      match[1].startsWith("/") ? match[1] : `/${match[1]}`
    );
    expect(paths.length).toBeGreaterThan(0);
    expect(Object.keys(ROUTE_CONTEXTS).sort()).toEqual([...new Set(paths)].sort());
  });

  it("shows every Context on some route, and each in exactly one section", () => {
    const shown = new Set(Object.values(ROUTE_CONTEXTS).flat());
    for (const context of ALL_CONTEXTS) {
      if (context !== "global") expect(shown.has(context), context).toBe(true);
      const sections = SHORTCUT_SECTIONS.filter((section) =>
        (section.contexts as readonly ShortcutContext[]).includes(context)
      );
      expect(sections, context).toHaveLength(1);
    }
    for (const section of SHORTCUT_SECTIONS) {
      expect(typeof lookup(en, section.labelKey), section.id).toBe("string");
      expect(typeof lookup(es, section.labelKey), section.id).toBe("string");
    }
  });

  it("files Shared Commands under Common and the rest under their Context's section", () => {
    expect(commandSection("common.save")).toBe("common");
    expect(commandSection("editor.bold")).toBe("editor");
    expect(commandSection("tutorial.skip")).toBe("global");
    expect(commandSection("coverDesigner.duplicate")).toBe("coverDesigner");
    expect(commandSection("focus.next")).toBe("focus");
  });

  it("renames only to Commands that exist", () => {
    for (const [from, to] of Object.entries(COMMAND_RENAMES)) {
      expect(COMMAND_IDS).toContain(to);
      expect(COMMAND_IDS).not.toContain(from);
    }
  });

  it("implements every Command handled by the editor keymap", () => {
    for (const id of COMMAND_IDS) {
      if ((COMMANDS[id] as CommandDef).source === "editor-keymap") {
        expect(EDITOR_COMMANDS[id], id).toBeTypeOf("function");
      }
    }
  });
});

describe("built-in Plugin manifest Default Shortcuts", () => {
  const PLUGINS_DIR = join(process.cwd(), "plugins");
  const unregisters: Array<() => void> = [];
  afterEach(() => {
    while (unregisters.length > 0) unregisters.pop()?.();
  });

  function builtInManifests(): PluginManifest[] {
    return readdirSync(PLUGINS_DIR, { withFileTypes: true })
      .filter(
        (entry) => entry.isDirectory() && existsSync(join(PLUGINS_DIR, entry.name, "manifest.json"))
      )
      .map((entry) => {
        const text = readFileSync(join(PLUGINS_DIR, entry.name, "manifest.json"), "utf8");
        const result = parsePluginManifest(text, { builtIn: true });
        if (!result.ok) throw new Error(`${entry.name}: ${JSON.stringify(result.problems)}`);
        return result.manifest;
      });
  }

  it("ships Echoes among the manifests it checks", () => {
    expect(builtInManifests().map((manifest) => manifest.id)).toContain("maibuk-echoes");
  });

  it("ships no Default Shortcut that conflicts on desktop or web, counting Echoes three editor Defaults on both builds", () => {
    const manifests = builtInManifests();
    for (const manifest of manifests) {
      const commands = manifest.contributes?.commands ?? [];
      const pages = (manifest.contributes?.pages ?? []).map((page) => page.id);
      const itemKinds = (manifest.contributes?.itemKinds ?? []).map((kind) => kind.id);
      unregisters.push(
        registerPluginCommands(manifest.id, {
          defaultLanguage: manifest.defaultLanguage,
          commands: commands.map((command) => ({
            id: command.id,
            label: command.label,
            contexts: command.contexts,
            ...(command.defaults !== undefined ? { defaults: command.defaults } : {}),
            ...(command.web !== undefined ? { web: command.web } : {}),
          })),
          ...(pages.length > 0 ? { pages } : {}),
          ...(itemKinds.length > 0 ? { itemKinds } : {}),
        })
      );
    }

    const conflicts: string[] = [];
    let checked = 0;
    for (const manifest of manifests) {
      for (const command of manifest.contributes?.commands ?? []) {
        const id = `plugin.${manifest.id}.${command.id}` as const;
        for (const web of [false, true]) {
          for (const shortcut of defaultShortcuts(id, web)) {
            checked += 1;
            for (const conflict of findConflicts(id, shortcut, {}, web)) {
              conflicts.push(
                `${id} ${shortcut.join("+")} (${web ? "web" : "desktop"}) clashes with ${conflict.id}`
              );
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(6);
    expect(conflicts).toEqual([]);
  });
});

describe("Plugin page navigation Arrows", () => {
  const unregisters: Array<() => void> = [];
  afterEach(() => {
    while (unregisters.length > 0) unregisters.pop()?.();
  });

  function registerClash(commands: {
    first: { contexts: string[]; defaults: string[][] };
    second: { contexts: string[]; defaults: string[][] };
  }): void {
    unregisters.push(
      registerPluginCommands("clash", {
        defaultLanguage: "en",
        pages: ["map", "other"],
        commands: [
          {
            id: "first",
            label: "First",
            contexts: commands.first.contexts,
            defaults: commands.first.defaults as [string][],
          },
          {
            id: "second",
            label: "Second",
            contexts: commands.second.contexts,
            defaults: commands.second.defaults as [string][],
          },
        ],
      })
    );
  }

  it("lifts the first of two Commands claiming the same Arrow on one page, and the second stays a Default, reported inactive on that Arrow", () => {
    registerClash({
      first: { contexts: ["map"], defaults: [["ArrowRight"]] },
      second: { contexts: ["map"], defaults: [["ArrowRight"]] },
    });

    expect(fixedShortcuts("plugin.clash.first")).toEqual([["ArrowRight"]]);
    expect(fixedShortcuts("plugin.clash.second")).toEqual([]);
    expect(getCommand("plugin.clash.second")).toMatchObject({
      defaults: [["ArrowRight"]],
    });
    expect(isBindingActive("plugin.clash.second", ["ArrowRight"], {}, false)).toBe(false);
    expect(effectiveShortcuts("plugin.clash.second", {}, false)).toEqual([]);
  });

  it("lifts both when their page Contexts do not overlap", () => {
    registerClash({
      first: { contexts: ["map"], defaults: [["ArrowRight"]] },
      second: { contexts: ["other"], defaults: [["ArrowRight"]] },
    });

    expect(fixedShortcuts("plugin.clash.first")).toEqual([["ArrowRight"]]);
    expect(fixedShortcuts("plugin.clash.second")).toEqual([["ArrowRight"]]);
  });

  it("lifts a different Arrow on the same page", () => {
    registerClash({
      first: { contexts: ["map"], defaults: [["ArrowRight"]] },
      second: { contexts: ["map"], defaults: [["ArrowLeft"]] },
    });

    expect(fixedShortcuts("plugin.clash.first")).toEqual([["ArrowRight"]]);
    expect(fixedShortcuts("plugin.clash.second")).toEqual([["ArrowLeft"]]);
  });

  it("gives the gallery context to the four Galleries and not to the Notes or Canvas editors", () => {
    expect(ROUTE_CONTEXTS["/"]).toContain("galleryLayout");
    expect(ROUTE_CONTEXTS["/notes"]).toContain("galleryLayout");
    expect(ROUTE_CONTEXTS["/canvas"]).toContain("galleryLayout");
    expect(ROUTE_CONTEXTS["/presentations"]).toContain("galleryLayout");
    expect(ROUTE_CONTEXTS["/notes/:noteId"]).not.toContain("galleryLayout");
    expect(ROUTE_CONTEXTS["/canvas/:canvasId"]).not.toContain("galleryLayout");
  });
});
