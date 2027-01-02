import { afterEach, describe, expect, it } from "vitest";
import {
  getPluginCanvasReferenceSources,
  getPluginCommand,
  getPluginItemMenuEntries,
  getPluginPage,
  getPluginPages,
  getKnownCanvasReferenceSource,
  getPluginSidebarEntries,
  getPluginTools,
  resetPluginContributionsForTests,
} from "@/features/plugins/contributions-registry";
import { registerPluginContributions } from "@/features/plugins/contributions";
import { readPluginManifest } from "@/features/plugins/runtime";
import type { PluginFolder, PluginManifest } from "@/features/plugins/types";
import { getPluginSettingsOwners, getPluginSettingsRows } from "@/features/settings/rows";
import { registeredToolbarButtons } from "@/features/settings/toolbar-config";
import { pluginCommandId } from "@/features/plugins/commands";
import { getLiveShortcuts } from "@/lib/command-keys";
import { commandLabel, getCommand, isCommandId, isPluginCommandDef } from "@/lib/shortcut-registry";
import { platformMismatchManifest, pluginFolder } from "@/test/support/plugin-fixtures";
import i18n from "@/i18n";

const cleanups: Array<() => void> = [];

afterEach(async () => {
  while (cleanups.length > 0) cleanups.pop()?.();
  resetPluginContributionsForTests();
  await i18n.changeLanguage("en");
});

function sourceOf(folder: PluginFolder): { manifest: PluginManifest; folder: PluginFolder } {
  const result = readPluginManifest(folder);
  if (!result.ok)
    throw new Error(`fixture manifest is invalid: ${JSON.stringify(result.problems)}`);
  return { manifest: result.manifest, folder };
}

function sampleFolder(overrides: Partial<PluginManifest> = {}): PluginFolder {
  return pluginFolder(
    {
      "locales/es.json": JSON.stringify({
        name: "Muestra",
        "commands.report.label": "Informe",
        "pages.report.title": "Informe de la muestra",
        "settingsRows.threshold.label": "Umbral",
        "canvasReferenceSources.swatches.label": "Muestras",
      }),
    },
    {
      id: "sample",
      name: "Sample",
      platforms: ["desktop"],
      lifecycle: "on-demand",
      contributes: {
        commands: [
          { id: "open", label: "Open report", contexts: ["global"], navigates: true },
          { id: "report", label: "Report", contexts: ["global"], targets: ["chapter", "note"] },
        ],
        pages: [{ id: "report", title: "Report", command: "open" }],
        sidebarEntries: [{ page: "report", icon: "book-open" }],
        settingsRows: [{ id: "threshold", label: "Threshold" }],
        toolbarButtons: [{ id: "reportButton", command: "report", icon: "book-open" }],
        itemMenuEntries: [{ command: "report" }],
        canvasReferenceSources: [{ id: "swatches", label: "Swatches", icon: "swatch-book" }],
      },
      ...overrides,
    }
  );
}

function reproSource(): { manifest: PluginManifest; folder: PluginFolder } {
  return { manifest: platformMismatchManifest(), folder: { name: "probe", files: [] } };
}

describe("registerPluginContributions", () => {
  it("admits Commands with derived ids and every locale's label", () => {
    cleanups.push(registerPluginContributions(sourceOf(sampleFolder())));

    const id = "plugin.sample.report" as const;
    expect(isCommandId(id)).toBe(true);
    const definition = getCommand(id);
    if (!isPluginCommandDef(definition)) throw new Error("expected a Plugin Command");
    expect(definition.label).toBe("Report");
    expect(definition.labels.es).toBe("Informe");
  });

  it("registers Settings rows, toolbar buttons, pages, sidebar entries, and Item Menu entries", () => {
    cleanups.push(registerPluginContributions(sourceOf(sampleFolder())));

    expect(getPluginSettingsOwners().map((owner) => owner.pluginId)).toContain("sample");
    expect(getPluginSettingsRows("sample").map((row) => row.id)).toEqual([
      "plugin.sample.threshold",
    ]);
    expect(registeredToolbarButtons().map((button) => button.id)).toEqual([
      "plugin.sample.reportButton",
    ]);
    expect(getPluginPages().map((page) => page.localId)).toEqual(["report"]);
    expect(getPluginSidebarEntries().map((entry) => entry.pageRoute)).toEqual([
      "/plugin/sample/report",
    ]);
    expect(getPluginItemMenuEntries("chapter").map((entry) => entry.localId)).toEqual(["report"]);
    expect(getPluginItemMenuEntries("canvasNode")).toEqual([]);
    expect(getPluginPage("sample", "report")?.title).toBe("Report");
  });

  it("localizes page titles, sidebar labels, and Settings rows for the UI language", async () => {
    cleanups.push(registerPluginContributions(sourceOf(sampleFolder())));
    await i18n.changeLanguage("es");

    expect(getPluginPage("sample", "report")?.title).toBe("Informe de la muestra");
    expect(getPluginSettingsRows("sample")[0].label).toBe("Umbral");
    const definition = getCommand("plugin.sample.report" as const);
    if (!isPluginCommandDef(definition)) throw new Error("expected a Plugin Command");
    expect(definition.label).toBe("Report");
    expect(definition.labels.es).toBe("Informe");
    const translate = (key: string) => key;
    expect(commandLabel("plugin.sample.report" as const, translate, "en")).toBe("Report");
    expect(commandLabel("plugin.sample.report" as const, translate, "es")).toBe("Informe");
  });

  it("filters out a contribution that does not run on this platform", () => {
    const folder = sampleFolder({
      platforms: ["desktop", "android"],
      contributes: {
        commands: [
          { id: "open", label: "Open report", contexts: ["global"], navigates: true },
          {
            id: "report",
            label: "Report",
            contexts: ["global"],
            targets: ["chapter"],
            platforms: ["android"],
          },
        ],
        pages: [{ id: "report", title: "Report", command: "open" }],
        settingsRows: [{ id: "threshold", label: "Threshold" }],
        itemMenuEntries: [{ command: "report", platforms: ["android"] }],
      },
    });
    cleanups.push(registerPluginContributions(sourceOf(folder)));

    expect(isCommandId("plugin.sample.report")).toBe(false);
    expect(isCommandId("plugin.sample.open")).toBe(true);
    expect(getPluginItemMenuEntries("chapter")).toEqual([]);
  });

  it("drops a toolbar button, page, and sidebar entry whose Command the platform filter removed", () => {
    cleanups.push(registerPluginContributions(reproSource()));

    expect(isCommandId("plugin.probe.run")).toBe(false);
    expect(isCommandId("plugin.probe.open")).toBe(false);
    expect(registeredToolbarButtons()).toEqual([]);
    expect(getPluginPages()).toEqual([]);
    expect(getPluginSidebarEntries()).toEqual([]);
    expect(getPluginItemMenuEntries("chapter")).toEqual([]);
  });

  it("never points a registered surface at a Command the registry does not hold", () => {
    cleanups.push(registerPluginContributions(reproSource()));
    const translate = (key: string) => key;

    for (const button of registeredToolbarButtons()) {
      if (button.command === undefined) continue;
      const id = pluginCommandId(button.pluginId, button.command);
      expect(isCommandId(id)).toBe(true);
      expect(() => commandLabel(id, translate, "en")).not.toThrow();
    }
    for (const page of getPluginPages()) {
      expect(isCommandId(page.commandId)).toBe(true);
      expect(() => commandLabel(page.commandId, translate, "en")).not.toThrow();
    }
    for (const entry of getPluginSidebarEntries()) {
      expect(isCommandId(entry.commandId)).toBe(true);
      expect(() => getLiveShortcuts(entry.commandId)).not.toThrow();
    }
  });

  it("orders owners Maibuk first, then by display name, then id", () => {
    const rows = { settingsRows: [{ id: "a", label: "A" }] };
    const zebra = pluginFolder(
      {},
      { id: "zebra", name: "Zebra", platforms: ["desktop"], contributes: rows }
    );
    const alpha = pluginFolder(
      {},
      { id: "alpha", name: "Alpha", platforms: ["desktop"], contributes: rows }
    );
    const builtIn = pluginFolder(
      {},
      { id: "maibuk", name: "Zulu", platforms: ["desktop"], contributes: rows }
    );
    cleanups.push(registerPluginContributions(sourceOf(zebra)));
    cleanups.push(registerPluginContributions(sourceOf(alpha)));
    cleanups.push(registerPluginContributions(sourceOf(builtIn)));

    expect(getPluginSettingsOwners().map((owner) => owner.pluginId)).toEqual([
      "maibuk",
      "alpha",
      "zebra",
    ]);
  });

  it("orders sidebar and Item Menu entries Maibuk first, then Plugin name, then declared order", () => {
    const make = (id: string, name: string) =>
      sourceOf(
        pluginFolder(
          {},
          {
            id,
            name,
            platforms: ["desktop"],
            contributes: {
              commands: [
                { id: "open", label: "Open", contexts: ["global"], navigates: true },
                { id: "tag", label: "Tag", contexts: ["chapterItem"], targets: ["chapter"] },
              ],
              pages: [{ id: "page", title: `${name} page`, command: "open" }],
              sidebarEntries: [{ page: "page", icon: "book-open" }],
              itemMenuEntries: [{ command: "tag" }],
            },
          }
        )
      );
    cleanups.push(registerPluginContributions(make("zebra", "Zebra")));
    cleanups.push(registerPluginContributions(make("alpha", "Alpha")));
    cleanups.push(registerPluginContributions(make("maibuk", "Zulu")));

    expect(getPluginSidebarEntries().map((entry) => entry.pluginId)).toEqual([
      "maibuk",
      "alpha",
      "zebra",
    ]);
    expect(getPluginItemMenuEntries("chapter").map((entry) => entry.pluginId)).toEqual([
      "maibuk",
      "alpha",
      "zebra",
    ]);
  });

  it("registers canvas reference sources with a derived id and a localized label", async () => {
    cleanups.push(registerPluginContributions(sourceOf(sampleFolder())));

    const [source] = getPluginCanvasReferenceSources();
    expect(source.id).toBe("plugin.sample.swatches");
    expect(source.pluginId).toBe("sample");
    expect(source.localId).toBe("swatches");
    expect(source.label).toBe("Swatches");
    expect(source.icon).toBe("swatch-book");

    await i18n.changeLanguage("es");
    expect(getPluginCanvasReferenceSources()[0].label).toBe("Muestras");
  });

  it("carries a declared preview to the registered source", () => {
    const folder = sampleFolder({
      contributes: {
        canvasReferenceSources: [
          { id: "swatches", label: "Swatches", icon: "swatch-book", preview: "portrait" },
        ],
      },
    });
    cleanups.push(registerPluginContributions(sourceOf(folder)));

    expect(getPluginCanvasReferenceSources()[0].preview).toBe("portrait");
  });

  it("leaves preview off a source that does not declare one", () => {
    cleanups.push(registerPluginContributions(sourceOf(sampleFolder())));

    expect(getPluginCanvasReferenceSources()[0]).not.toHaveProperty("preview");
  });

  it("remembers a source's preview after its Plugin unregisters", () => {
    const folder = sampleFolder({
      contributes: {
        canvasReferenceSources: [
          { id: "swatches", label: "Swatches", icon: "swatch-book", preview: "landscape" },
        ],
      },
    });
    const unregister = registerPluginContributions(sourceOf(folder));
    unregister();

    expect(getPluginCanvasReferenceSources()).toEqual([]);
    expect(getKnownCanvasReferenceSource("plugin.sample.swatches")).toMatchObject({
      preview: "landscape",
      icon: "swatch-book",
    });
  });

  it("orders canvas reference sources by Plugin display name, then declared order, and removes them on unregister", () => {
    const make = (id: string, name: string) =>
      sourceOf(
        pluginFolder(
          {},
          {
            id,
            name,
            platforms: ["desktop"],
            contributes: {
              canvasReferenceSources: [
                { id: "first", label: `${name} first`, icon: "palette" },
                { id: "second", label: `${name} second`, icon: "swatch-book" },
              ],
            },
          }
        )
      );
    cleanups.push(registerPluginContributions(make("zebra", "Zebra")));
    const unregisterAlpha = registerPluginContributions(make("alpha", "Alpha"));

    expect(getPluginCanvasReferenceSources().map((source) => source.id)).toEqual([
      "plugin.alpha.first",
      "plugin.alpha.second",
      "plugin.zebra.first",
      "plugin.zebra.second",
    ]);

    unregisterAlpha();
    expect(getPluginCanvasReferenceSources().map((source) => source.id)).toEqual([
      "plugin.zebra.first",
      "plugin.zebra.second",
    ]);
  });

  it("removes every surface when unregistered", () => {
    const unregister = registerPluginContributions(sourceOf(sampleFolder()));
    expect(isCommandId("plugin.sample.open")).toBe(true);

    unregister();

    expect(isCommandId("plugin.sample.open")).toBe(false);
    expect(getPluginSettingsOwners().map((owner) => owner.pluginId)).not.toContain("sample");
    expect(registeredToolbarButtons()).toEqual([]);
    expect(getPluginPages()).toEqual([]);
    expect(getPluginSidebarEntries()).toEqual([]);
    expect(getPluginItemMenuEntries("chapter")).toEqual([]);
  });

  it("registers a tools-only Plugin under its own ids and removes its tools on unregister", () => {
    const folder = pluginFolder(
      {},
      {
        id: "sample",
        name: "Sample",
        platforms: ["desktop"],
        contributes: {
          tools: [
            {
              id: "findWords",
              summary: "Finds repeated words",
              description: "Returns the repeated words.",
              input: { type: "object", properties: {} },
              writes: false,
            },
          ],
        },
      }
    );
    const unregister = registerPluginContributions(sourceOf(folder));

    expect(getPluginTools()).toEqual([
      expect.objectContaining({
        id: "plugin.sample.findWords",
        pluginId: "sample",
        displayName: "Sample",
        localId: "findWords",
        writes: false,
      }),
    ]);

    unregister();
    expect(getPluginTools()).toEqual([]);
  });

  it("offers no tools from a Plugin whose platforms exclude this one", () => {
    const manifest: PluginManifest = {
      ...platformMismatchManifest(),
      platforms: ["android"],
      contributes: {
        tools: [
          {
            id: "findWords",
            summary: "Finds repeated words",
            description: "Returns the repeated words.",
            input: { type: "object", properties: {} },
            writes: false,
          },
        ],
      },
    };
    cleanups.push(registerPluginContributions({ manifest, folder: { name: "probe", files: [] } }));

    expect(getPluginTools()).toEqual([]);
  });

  it("matches a Command to its page by full id, not by suffix", () => {
    const folder = sampleFolder({
      contributes: {
        commands: [
          { id: "open", label: "Open report", contexts: ["global"], navigates: true },
          { id: "pen", label: "Pen", contexts: ["global"] },
          { id: "openExtra", label: "Open extra", contexts: ["global"] },
        ],
        pages: [{ id: "report", title: "Report", command: "open" }],
      },
    });
    cleanups.push(registerPluginContributions(sourceOf(folder)));

    expect(getPluginCommand("sample", "open")?.pageId).toBe("report");
    expect(getPluginCommand("sample", "pen")?.pageId).toBeUndefined();
    expect(getPluginCommand("sample", "openExtra")?.pageId).toBeUndefined();
  });
});
