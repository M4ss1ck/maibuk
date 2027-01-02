// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  DEFAULT_METRICS_SETTINGS,
  DEFAULT_PRIMARY_COLOR,
  PASTE_CLEANUP_PRESETS,
} from "@/features/settings/types";
import {
  ALL_GROUP_IDS,
  DEFAULT_TOOLBAR_CONFIG,
  FLOATING_ELIGIBLE_IDS,
  registerToolbarButtons,
} from "@/features/settings/toolbar-config";

const { mockChangeLanguage } = vi.hoisted(() => ({
  mockChangeLanguage: vi.fn(),
}));

vi.mock("../../../../i18n", () => ({
  default: {
    language: "en",
    changeLanguage: mockChangeLanguage,
  },
  detectSystemLocale: vi.fn().mockResolvedValue("en"),
}));

const applyLaunchOnStartup = vi.fn().mockResolvedValue(undefined);
vi.mock("../../../../lib/platform", () => ({
  setLaunchOnStartup: applyLaunchOnStartup,
  isLaunchOnStartupEnabled: vi.fn().mockResolvedValue(false),
}));

const { useSettingsStore, normalizePasteCleanup, normalizeMetrics } = await import(
  "@/features/settings/store"
);

describe("useSettingsStore", () => {
  beforeEach(() => {
    localStorage.clear();
    mockChangeLanguage.mockClear();

    useSettingsStore.setState({
      appFontSize: 16,
      appFont: "sans",
      primaryColor: "#3B82F6",
      autoSave: true,
      alwaysOnTop: false,
      launchOnStartup: false,
      closeToTray: false,
      language: "en",
      spellCheckEnabled: true,
      customDictionary: [],
      dictionaryOpenInBrowser: false,
      showInlineFootnotes: true,
      showOutlineRail: true,
      showNotesChapter: false,
      hideKeyboardHints: false,
      defaultExportFormat: "epub",
      backupRetention: 20,
      backupDirectory: null,
      backupListPage: 1,
      backupListPageSize: 10,
      mainSidebarMode: "full",
      sidebarWidth: 256,
      notesSidebarWidth: 256,
      toolbarExpanded: false,
      toolbarConfig: DEFAULT_TOOLBAR_CONFIG,
      editorContentWidth: 720,
      editorShowBorder: false,
      editorAutoClose: false,
      editorPagePadding: {
        top: 32,
        right: 32,
        bottom: 32,
        left: 32,
      },
      chapterListView: "normal",
      notesListView: "list",
      notesListSort: "custom",
      notesTreeSort: "custom",
      notesTreeGroupMode: "book",
      pasteCleanup: {
        preset: "keepAll",
        options: { ...PASTE_CLEANUP_PRESETS.keepAll },
        rules: [],
      },
      metrics: DEFAULT_METRICS_SETTINGS,
      lastPath: null,
      lastNoteId: null,
    });
  });

  describe("initial defaults", () => {
    it("has correct default values", () => {
      const state = useSettingsStore.getState();
      expect(state.appFontSize).toBe(16);
      expect(state.appFont).toBe("sans");
      expect(state.autoSave).toBe(true);
      expect(state.alwaysOnTop).toBe(false);
      expect(state.language).toBe("en");
      expect(state.spellCheckEnabled).toBe(true);
      expect(state.customDictionary).toEqual([]);
      expect(state.showInlineFootnotes).toBe(true);
      expect(state.showOutlineRail).toBe(true);
      expect(state.hideKeyboardHints).toBe(false);
      expect(state.defaultExportFormat).toBe("epub");
      expect(state.backupRetention).toBe(20);
      expect(state.backupDirectory).toBeNull();
      expect(state.backupListPage).toBe(1);
      expect(state.backupListPageSize).toBe(10);
      expect(state.chapterListView).toBe("normal");
      expect(state.editorPagePadding).toEqual({
        top: 32,
        right: 32,
        bottom: 32,
        left: 32,
      });
      expect(state.notesListView).toBe("list");
      expect(state.notesTreeGroupMode).toBe("book");
      expect(state.pasteCleanup.preset).toBe("keepAll");
      expect(state.pasteCleanup.rules).toEqual([]);
      expect(state.pasteCleanup.options.strippedProperties).toEqual([]);
      expect(state.metrics).toEqual(DEFAULT_METRICS_SETTINGS);
      expect(state.lastPath).toBeNull();
      expect(state.lastNoteId).toBeNull();
      expect(state.editorAutoClose).toBe(false);
      expect(state.editorOpeningMarks).toBe(false);
      expect(state.mainSidebarMode).toBe("full");
    });
  });

  describe("main sidebar display mode", () => {
    it("switches between full, compact, and hidden", () => {
      const store = useSettingsStore.getState();
      store.setMainSidebarMode("compact");
      expect(useSettingsStore.getState().mainSidebarMode).toBe("compact");

      store.setMainSidebarMode("hidden");
      expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");

      store.setMainSidebarMode("full");
      expect(useSettingsStore.getState().mainSidebarMode).toBe("full");
    });

    it("normalizes unknown persisted sidebar modes to full", async () => {
      localStorage.setItem(
        "maibuk-settings",
        JSON.stringify({
          state: { mainSidebarMode: "floating" },
          version: 0,
        })
      );
      await useSettingsStore.persist.rehydrate();
      const state = useSettingsStore.getState();
      expect(state.mainSidebarMode).toBe("full");
    });

    it("keeps a valid hidden mode on rehydrate", async () => {
      localStorage.setItem(
        "maibuk-settings",
        JSON.stringify({
          state: { mainSidebarMode: "hidden" },
          version: 0,
        })
      );
      await useSettingsStore.persist.rehydrate();
      const state = useSettingsStore.getState();
      expect(state.mainSidebarMode).toBe("hidden");
    });
  });

  describe("saved accent color", () => {
    async function rehydrateAccent(primaryColor: string, version: number): Promise<string> {
      localStorage.setItem(
        "maibuk-settings",
        JSON.stringify({ state: { primaryColor, appFontSize: 18 }, version })
      );
      await useSettingsStore.persist.rehydrate();
      expect(useSettingsStore.getState().appFontSize).toBe(18);
      return useSettingsStore.getState().primaryColor;
    }

    it("moves the previous default blue to the current default once", async () => {
      expect(await rehydrateAccent("#3B82F6", 0)).toBe(DEFAULT_PRIMARY_COLOR);
      expect(JSON.parse(localStorage.getItem("maibuk-settings") ?? "{}").version).toBe(1);
    });

    it("keeps an accent the author picked", async () => {
      expect(await rehydrateAccent("#7C3AED", 0)).toBe("#7C3AED");
    });

    it("keeps the previous default blue when it is picked after the move", async () => {
      expect(await rehydrateAccent("#3B82F6", 1)).toBe("#3B82F6");
    });
  });

  describe("notes list view settings", () => {
    it("persists the notes list/tree view mode", () => {
      useSettingsStore.getState().setNotesListView("tree");
      expect(useSettingsStore.getState().notesListView).toBe("tree");
    });

    it("persists the notes tree grouping mode", () => {
      useSettingsStore.getState().setNotesTreeGroupMode("tag");
      expect(useSettingsStore.getState().notesTreeGroupMode).toBe("tag");
    });
  });

  describe("notes sidebar sort settings (ADR 0028)", () => {
    it("defaults both the list and the tree sort to custom", () => {
      const state = useSettingsStore.getState();
      expect(state.notesListSort).toBe("custom");
      expect(state.notesTreeSort).toBe("custom");
    });

    it("setNotesListSort changes only the list sort", () => {
      useSettingsStore.getState().setNotesListSort("title-desc");
      const state = useSettingsStore.getState();
      expect(state.notesListSort).toBe("title-desc");
      expect(state.notesTreeSort).toBe("custom");
    });

    it("setNotesTreeSort changes only the tree sort", () => {
      useSettingsStore.getState().setNotesTreeSort("date-asc");
      const state = useSettingsStore.getState();
      expect(state.notesTreeSort).toBe("date-asc");
      expect(state.notesListSort).toBe("custom");
    });

    it("normalizes an unknown persisted list or tree sort to custom on rehydrate", async () => {
      localStorage.setItem(
        "maibuk-settings",
        JSON.stringify({
          state: { notesListSort: "by-size", notesTreeSort: "by-size" },
          version: 0,
        })
      );
      await useSettingsStore.persist.rehydrate();
      const state = useSettingsStore.getState();
      expect(state.notesListSort).toBe("custom");
      expect(state.notesTreeSort).toBe("custom");
    });

    it("keeps a valid persisted list and tree sort on rehydrate", async () => {
      localStorage.setItem(
        "maibuk-settings",
        JSON.stringify({
          state: { notesListSort: "title-desc", notesTreeSort: "title-desc" },
          version: 0,
        })
      );
      await useSettingsStore.persist.rehydrate();
      const state = useSettingsStore.getState();
      expect(state.notesListSort).toBe("title-desc");
      expect(state.notesTreeSort).toBe("title-desc");
    });
  });

  describe("Gallery Sorts", () => {
    it("persists the Books, Presentations, Notes and Canvas Sorts", () => {
      useSettingsStore.getState().setBooksSort("title-asc");
      useSettingsStore.getState().setPresentationsSort("slides-desc");
      useSettingsStore.getState().setNotesSort("book-asc");
      useSettingsStore.getState().setCanvasSort("edges-desc");

      const persisted = JSON.parse(localStorage.getItem("maibuk-settings") ?? "{}").state;
      expect(persisted.booksSort).toBe("title-asc");
      expect(persisted.presentationsSort).toBe("slides-desc");
      expect(persisted.notesSort).toBe("book-asc");
      expect(persisted.canvasSort).toBe("edges-desc");
    });

    it("loads Sorts stored by the current release", async () => {
      localStorage.setItem(
        "maibuk-settings",
        JSON.stringify({
          state: { notesSort: "title-asc", canvasSort: "date-asc" },
          version: 0,
        })
      );
      await useSettingsStore.persist.rehydrate();

      expect(useSettingsStore.getState().notesSort).toBe("title-asc");
      expect(useSettingsStore.getState().canvasSort).toBe("date-asc");
    });

    it("falls back to the default for unknown or malformed Sorts", async () => {
      localStorage.setItem(
        "maibuk-settings",
        JSON.stringify({
          state: {
            booksSort: "by-words",
            presentationsSort: 7,
            notesSort: "custom",
            canvasSort: "book-asc",
          },
          version: 0,
        })
      );
      await useSettingsStore.persist.rehydrate();

      expect(useSettingsStore.getState().booksSort).toBe("opened-desc");
      expect(useSettingsStore.getState().presentationsSort).toBe("date-desc");
      expect(useSettingsStore.getState().notesSort).toBe("date-desc");
      expect(useSettingsStore.getState().canvasSort).toBe("date-desc");
    });
  });

  describe("Gallery layouts", () => {
    it("stores the layout of each Gallery on its own", () => {
      useSettingsStore.getState().setGalleryLayout("books", "list");
      useSettingsStore.getState().setGalleryLayout("canvas", "small");

      expect(useSettingsStore.getState().galleryLayouts).toEqual({
        books: "list",
        notes: "cards",
        canvas: "small",
        presentations: "cards",
      });
      const persisted = JSON.parse(localStorage.getItem("maibuk-settings") ?? "{}").state;
      expect(persisted.galleryLayouts.books).toBe("list");
      expect(persisted.galleryLayouts.canvas).toBe("small");
    });

    it("loads stored layouts and falls back to cards for garbage", async () => {
      localStorage.setItem(
        "maibuk-settings",
        JSON.stringify({
          state: { galleryLayouts: { books: "small", notes: "grid", canvas: 4 } },
          version: 0,
        })
      );
      await useSettingsStore.persist.rehydrate();

      expect(useSettingsStore.getState().galleryLayouts).toEqual({
        books: "small",
        notes: "cards",
        canvas: "cards",
        presentations: "cards",
      });
    });
  });

  describe("Canvas Gallery Sort and Filter", () => {
    it("persists the Sort and merges partial Filter changes", () => {
      useSettingsStore.getState().setCanvasSort("title-asc");
      useSettingsStore.getState().setCanvasFilters({ searchTextBoxes: true });
      useSettingsStore.getState().setCanvasFilters({ dateFrom: "2026-05-10" });

      const persisted = JSON.parse(localStorage.getItem("maibuk-settings") ?? "{}").state;
      expect(persisted.canvasSort).toBe("title-asc");
      expect(persisted.canvasFilters).toEqual({
        dateFrom: "2026-05-10",
        dateTo: "",
        searchTextBoxes: true,
        showAdvanced: false,
      });
    });

    it("normalizes an unknown Sort and a malformed Filter on rehydrate", async () => {
      localStorage.setItem(
        "maibuk-settings",
        JSON.stringify({
          state: { canvasSort: "by-size", canvasFilters: { dateFrom: 4, showAdvanced: "no" } },
          version: 0,
        })
      );
      await useSettingsStore.persist.rehydrate();

      expect(useSettingsStore.getState().canvasSort).toBe("date-desc");
      expect(useSettingsStore.getState().canvasFilters).toEqual({
        dateFrom: "",
        dateTo: "",
        searchTextBoxes: false,
        showAdvanced: false,
      });
    });
  });

  describe("metrics settings", () => {
    it("updates a collection category without mutating the other categories", () => {
      useSettingsStore.getState().setMetricsCategoryEnabled("writing", false);

      expect(useSettingsStore.getState().metrics.enabled).toEqual({
        writing: false,
        time: true,
        engagement: true,
      });
    });

    it("normalizes malformed persisted metrics settings", () => {
      const normalized = normalizeMetrics({
        enabled: { writing: false },
        syncMetrics: true,
        streakDailyWordThreshold: 0,
        idleThresholdSec: 0,
      });

      expect(normalized).toEqual({
        enabled: { writing: false, time: true, engagement: true },
        syncMetrics: true,
        streakDailyWordThreshold: 1,
        idleThresholdSec: 1,
      });
    });
  });

  describe("backup settings", () => {
    it("updates backup retention", () => {
      useSettingsStore.getState().setBackupRetention(12);
      expect(useSettingsStore.getState().backupRetention).toBe(12);
    });

    it("clamps backup retention to at least 1", () => {
      useSettingsStore.getState().setBackupRetention(0);
      expect(useSettingsStore.getState().backupRetention).toBe(1);
    });

    it("updates backup directory", () => {
      useSettingsStore.getState().setBackupDirectory("/tmp/maibuk-backups");
      expect(useSettingsStore.getState().backupDirectory).toBe("/tmp/maibuk-backups");
    });

    it("clears backup directory with null", () => {
      useSettingsStore.getState().setBackupDirectory("/tmp/maibuk-backups");
      useSettingsStore.getState().setBackupDirectory(null);
      expect(useSettingsStore.getState().backupDirectory).toBeNull();
    });

    it("stores the selected backup list page", () => {
      useSettingsStore.getState().setBackupListPage(3);
      expect(useSettingsStore.getState().backupListPage).toBe(3);
    });

    it("clamps backup list page to at least 1", () => {
      useSettingsStore.getState().setBackupListPage(0);
      expect(useSettingsStore.getState().backupListPage).toBe(1);
    });

    it("stores allowed backup list page sizes", () => {
      for (const size of [5, 10, 25, 50] as const) {
        useSettingsStore.getState().setBackupListPageSize(size);
        expect(useSettingsStore.getState().backupListPageSize).toBe(size);
      }
    });

    it("falls back to 10 for unsupported backup list page sizes", () => {
      useSettingsStore.getState().setBackupListPageSize(12);
      expect(useSettingsStore.getState().backupListPageSize).toBe(10);
    });
  });

  describe("setAppFontSize()", () => {
    it("updates the font size", () => {
      useSettingsStore.getState().setAppFontSize(20);
      expect(useSettingsStore.getState().appFontSize).toBe(20);
    });
  });

  describe("setAppFont()", () => {
    it("updates the font family", () => {
      useSettingsStore.getState().setAppFont("serif");
      expect(useSettingsStore.getState().appFont).toBe("serif");
    });
  });

  describe("setPrimaryColor()", () => {
    it("sets a valid 6-digit hex color", () => {
      useSettingsStore.getState().setPrimaryColor("#ff5500");
      expect(useSettingsStore.getState().primaryColor).toBe("#FF5500");
    });

    it("expands 3-digit hex to 6-digit", () => {
      useSettingsStore.getState().setPrimaryColor("#f50");
      expect(useSettingsStore.getState().primaryColor).toBe("#FF5500");
    });

    it("falls back to default for invalid color", () => {
      useSettingsStore.getState().setPrimaryColor("not-a-color");
      expect(useSettingsStore.getState().primaryColor).toBe(DEFAULT_PRIMARY_COLOR);
    });

    it("trims whitespace", () => {
      useSettingsStore.getState().setPrimaryColor("  #aabbcc  ");
      expect(useSettingsStore.getState().primaryColor).toBe("#AABBCC");
    });
  });

  describe("setAutoSave()", () => {
    it("toggles auto-save off", () => {
      useSettingsStore.getState().setAutoSave(false);
      expect(useSettingsStore.getState().autoSave).toBe(false);
    });
  });

  describe("setAlwaysOnTop()", () => {
    it("toggles always-on-top", () => {
      useSettingsStore.getState().setAlwaysOnTop(true);
      expect(useSettingsStore.getState().alwaysOnTop).toBe(true);
    });
  });

  it("defaults launchOnStartup and closeToTray to false", () => {
    const s = useSettingsStore.getState();
    expect(s.launchOnStartup).toBe(false);
    expect(s.closeToTray).toBe(false);
  });

  it("setCloseToTray updates state", () => {
    useSettingsStore.getState().setCloseToTray(true);
    expect(useSettingsStore.getState().closeToTray).toBe(true);
  });

  it("keeps Resource Usage out of the tray until the author turns it on", () => {
    expect(useSettingsStore.getState().trayResourceUsage).toBe(false);
    useSettingsStore.getState().setTrayResourceUsage(true);
    expect(useSettingsStore.getState().trayResourceUsage).toBe(true);
    useSettingsStore.getState().resetSettings();
    expect(useSettingsStore.getState().trayResourceUsage).toBe(false);
  });

  it("setLaunchOnStartup updates state and calls the platform helper", () => {
    applyLaunchOnStartup.mockClear();
    useSettingsStore.getState().setLaunchOnStartup(true);
    expect(useSettingsStore.getState().launchOnStartup).toBe(true);
    expect(applyLaunchOnStartup).toHaveBeenCalledWith(true);
  });

  describe("setDefaultExportFormat()", () => {
    it("changes the default export format", () => {
      useSettingsStore.getState().setDefaultExportFormat("pdf");
      expect(useSettingsStore.getState().defaultExportFormat).toBe("pdf");
    });
  });

  describe("setLanguage()", () => {
    it("updates language and calls i18n.changeLanguage", () => {
      useSettingsStore.getState().setLanguage("es");

      expect(useSettingsStore.getState().language).toBe("es");
      expect(mockChangeLanguage).toHaveBeenCalledWith("es");
    });
  });

  describe("setSpellCheckEnabled()", () => {
    it("toggles spell check", () => {
      useSettingsStore.getState().setSpellCheckEnabled(false);
      expect(useSettingsStore.getState().spellCheckEnabled).toBe(false);
    });
  });

  describe("addCustomWord()", () => {
    it("adds a word to custom dictionary", () => {
      useSettingsStore.getState().addCustomWord("Maibuk");
      expect(useSettingsStore.getState().customDictionary).toContain("Maibuk");
    });

    it("trims whitespace from words", () => {
      useSettingsStore.getState().addCustomWord("  spacey  ");
      expect(useSettingsStore.getState().customDictionary).toContain("spacey");
    });

    it("ignores empty strings", () => {
      useSettingsStore.getState().addCustomWord("   ");
      expect(useSettingsStore.getState().customDictionary).toHaveLength(0);
    });

    it("prevents case-insensitive duplicates", () => {
      useSettingsStore.getState().addCustomWord("Hello");
      useSettingsStore.getState().addCustomWord("hello");
      useSettingsStore.getState().addCustomWord("HELLO");

      expect(useSettingsStore.getState().customDictionary).toHaveLength(1);
    });
  });

  describe("removeCustomWord()", () => {
    it("removes a word case-insensitively", () => {
      useSettingsStore.getState().addCustomWord("Remove");
      useSettingsStore.getState().removeCustomWord("remove");

      expect(useSettingsStore.getState().customDictionary).toHaveLength(0);
    });

    it("ignores empty strings", () => {
      useSettingsStore.getState().addCustomWord("Keep");
      useSettingsStore.getState().removeCustomWord("   ");

      expect(useSettingsStore.getState().customDictionary).toHaveLength(1);
    });
  });

  describe("setDictionaryOpenInBrowser()", () => {
    it("enables dictionary browser opening", () => {
      useSettingsStore.getState().setDictionaryOpenInBrowser(true);
      expect(useSettingsStore.getState().dictionaryOpenInBrowser).toBe(true);
    });
  });

  describe("setShowInlineFootnotes()", () => {
    it("toggles inline footnotes", () => {
      useSettingsStore.getState().setShowInlineFootnotes(false);
      expect(useSettingsStore.getState().showInlineFootnotes).toBe(false);
    });
  });

  describe("setShowOutlineRail()", () => {
    it("toggles the outline rail", () => {
      useSettingsStore.getState().setShowOutlineRail(false);
      expect(useSettingsStore.getState().showOutlineRail).toBe(false);
      useSettingsStore.getState().setShowOutlineRail(true);
      expect(useSettingsStore.getState().showOutlineRail).toBe(true);
    });
  });

  describe("setShowNotesChapter()", () => {
    it("toggles notes chapter", () => {
      useSettingsStore.getState().setShowNotesChapter(true);
      expect(useSettingsStore.getState().showNotesChapter).toBe(true);
    });
  });

  describe("setHideKeyboardHints()", () => {
    it("toggles keyboard hints visibility", () => {
      useSettingsStore.getState().setHideKeyboardHints(true);
      expect(useSettingsStore.getState().hideKeyboardHints).toBe(true);
    });
  });

  describe("setSidebarWidth()", () => {
    it("updates sidebar width within bounds", () => {
      useSettingsStore.getState().setSidebarWidth(300);
      expect(useSettingsStore.getState().sidebarWidth).toBe(300);
    });

    it("clamps to minimum of 200", () => {
      useSettingsStore.getState().setSidebarWidth(100);
      expect(useSettingsStore.getState().sidebarWidth).toBe(200);
    });

    it("clamps to maximum of 480", () => {
      useSettingsStore.getState().setSidebarWidth(600);
      expect(useSettingsStore.getState().sidebarWidth).toBe(480);
    });
  });

  describe("setNotesSidebarWidth()", () => {
    it("updates notes sidebar width within bounds", () => {
      useSettingsStore.getState().setNotesSidebarWidth(300);
      expect(useSettingsStore.getState().notesSidebarWidth).toBe(300);
    });

    it("clamps to minimum of 200", () => {
      useSettingsStore.getState().setNotesSidebarWidth(100);
      expect(useSettingsStore.getState().notesSidebarWidth).toBe(200);
    });

    it("clamps to maximum of 480", () => {
      useSettingsStore.getState().setNotesSidebarWidth(600);
      expect(useSettingsStore.getState().notesSidebarWidth).toBe(480);
    });
  });

  describe("setToolbarExpanded()", () => {
    it("toggles toolbar expanded state", () => {
      useSettingsStore.getState().setToolbarExpanded(true);
      expect(useSettingsStore.getState().toolbarExpanded).toBe(true);
    });
  });

  describe("setChapterListView()", () => {
    it("updates the chapter list view", () => {
      useSettingsStore.getState().setChapterListView("compact");
      expect(useSettingsStore.getState().chapterListView).toBe("compact");

      useSettingsStore.getState().setChapterListView("normal");
      expect(useSettingsStore.getState().chapterListView).toBe("normal");
    });
  });

  describe("setHtmlEditorLightTheme()", () => {
    it("sets HTML editor light theme", () => {
      useSettingsStore.getState().setHtmlEditorLightTheme("solarized" as any);
      expect(useSettingsStore.getState().htmlEditorLightTheme).toBe("solarized");
    });
  });

  describe("setHtmlEditorDarkTheme()", () => {
    it("sets HTML editor dark theme", () => {
      useSettingsStore.getState().setHtmlEditorDarkTheme("dracula" as any);
      expect(useSettingsStore.getState().htmlEditorDarkTheme).toBe("dracula");
    });
  });

  describe("setHtmlPanelHeight()", () => {
    it("updates HTML panel height", () => {
      useSettingsStore.getState().setHtmlPanelHeight(300);
      expect(useSettingsStore.getState().htmlPanelHeight).toBe(300);
    });

    it("clamps to minimum of 100", () => {
      useSettingsStore.getState().setHtmlPanelHeight(50);
      expect(useSettingsStore.getState().htmlPanelHeight).toBe(100);
    });
  });

  describe("setPasteCleanupPreset()", () => {
    it("applies the matchBook preset options", () => {
      useSettingsStore.getState().setPasteCleanupPreset("matchBook");
      const { pasteCleanup } = useSettingsStore.getState();
      expect(pasteCleanup.preset).toBe("matchBook");
      expect(pasteCleanup.options).toEqual(PASTE_CLEANUP_PRESETS.matchBook);
    });

    it("leaves options unchanged when selecting custom", () => {
      useSettingsStore.getState().setPasteCleanupPreset("plainText");
      const before = useSettingsStore.getState().pasteCleanup.options;
      useSettingsStore.getState().setPasteCleanupPreset("custom");
      const { pasteCleanup } = useSettingsStore.getState();
      expect(pasteCleanup.preset).toBe("custom");
      expect(pasteCleanup.options).toEqual(before);
    });
  });

  describe("setPasteCleanupOption()", () => {
    it("updates a structural option and flips the preset to custom", () => {
      useSettingsStore.getState().setPasteCleanupOption("demoteHeadings", true);
      const { pasteCleanup } = useSettingsStore.getState();
      expect(pasteCleanup.options.demoteHeadings).toBe(true);
      expect(pasteCleanup.preset).toBe("custom");
    });
  });

  describe("stripped properties", () => {
    it("adds a property and flips the preset to custom", () => {
      useSettingsStore.getState().addStrippedProperty("font-family");
      const { pasteCleanup } = useSettingsStore.getState();
      expect(pasteCleanup.options.strippedProperties).toContain("font-family");
      expect(pasteCleanup.preset).toBe("custom");
    });

    it("normalizes and de-duplicates added properties", () => {
      useSettingsStore.getState().addStrippedProperty("  Font-Size  ");
      useSettingsStore.getState().addStrippedProperty("font-size");
      expect(useSettingsStore.getState().pasteCleanup.options.strippedProperties).toEqual([
        "font-size",
      ]);
    });

    it("removes a property", () => {
      useSettingsStore.getState().addStrippedProperty("color");
      useSettingsStore.getState().removeStrippedProperty("color");
      expect(useSettingsStore.getState().pasteCleanup.options.strippedProperties).not.toContain(
        "color"
      );
    });
  });

  describe("paste cleanup rule CRUD", () => {
    it("appends a rule with an id and sensible defaults", () => {
      useSettingsStore.getState().addPasteCleanupRule();
      const { rules } = useSettingsStore.getState().pasteCleanup;
      expect(rules).toHaveLength(1);
      expect(rules[0].id).toBeTruthy();
      expect(rules[0].enabled).toBe(true);
      expect(rules[0].target).toBe("fontFamily");
      expect(rules[0].action).toBe("removeStyle");
    });

    it("returns the new rule's id", () => {
      const id = useSettingsStore.getState().addPasteCleanupRule();
      expect(useSettingsStore.getState().pasteCleanup.rules[0].id).toBe(id);
    });

    it("applies pre-filled fields from the init argument", () => {
      useSettingsStore.getState().addPasteCleanupRule({
        target: "cssClass",
        value: "MsoNormal",
      });
      const rule = useSettingsStore.getState().pasteCleanup.rules[0];
      expect(rule.target).toBe("cssClass");
      expect(rule.value).toBe("MsoNormal");
      expect(rule.enabled).toBe(true);
      expect(rule.action).toBe("removeStyle");
    });

    it("updates only the targeted rule", () => {
      useSettingsStore.getState().addPasteCleanupRule();
      useSettingsStore.getState().addPasteCleanupRule();
      const [first, second] = useSettingsStore.getState().pasteCleanup.rules;
      useSettingsStore.getState().updatePasteCleanupRule(second.id, {
        label: "Kill Comic Sans",
        value: "Comic Sans MS",
      });
      const rules = useSettingsStore.getState().pasteCleanup.rules;
      expect(rules[0]).toEqual(first);
      expect(rules[1].label).toBe("Kill Comic Sans");
      expect(rules[1].value).toBe("Comic Sans MS");
    });

    it("removes a rule by id", () => {
      useSettingsStore.getState().addPasteCleanupRule();
      const { id } = useSettingsStore.getState().pasteCleanup.rules[0];
      useSettingsStore.getState().removePasteCleanupRule(id);
      expect(useSettingsStore.getState().pasteCleanup.rules).toHaveLength(0);
    });
  });

  describe("movePasteCleanupRule()", () => {
    function addThreeRules(): string[] {
      const store = useSettingsStore.getState();
      store.addPasteCleanupRule();
      store.addPasteCleanupRule();
      store.addPasteCleanupRule();
      return useSettingsStore.getState().pasteCleanup.rules.map((r) => r.id);
    }

    it("moves a rule up", () => {
      const [a, b, c] = addThreeRules();
      useSettingsStore.getState().movePasteCleanupRule(b, "up");
      expect(useSettingsStore.getState().pasteCleanup.rules.map((r) => r.id)).toEqual([b, a, c]);
    });

    it("does not move the first rule up", () => {
      const [a, b, c] = addThreeRules();
      useSettingsStore.getState().movePasteCleanupRule(a, "up");
      expect(useSettingsStore.getState().pasteCleanup.rules.map((r) => r.id)).toEqual([a, b, c]);
    });

    it("does not move the last rule down", () => {
      const [a, b, c] = addThreeRules();
      useSettingsStore.getState().movePasteCleanupRule(c, "down");
      expect(useSettingsStore.getState().pasteCleanup.rules.map((r) => r.id)).toEqual([a, b, c]);
    });
  });

  describe("setLastPath()", () => {
    it("sets the last visited path", () => {
      useSettingsStore.getState().setLastPath("/book/123");
      expect(useSettingsStore.getState().lastPath).toBe("/book/123");
    });

    it("clears the last path with null", () => {
      useSettingsStore.getState().setLastPath("/book/123");
      useSettingsStore.getState().setLastPath(null);
      expect(useSettingsStore.getState().lastPath).toBeNull();
    });
  });

  describe("setLastNoteId()", () => {
    it("sets the last opened note id", () => {
      useSettingsStore.getState().setLastNoteId("note-abc");
      expect(useSettingsStore.getState().lastNoteId).toBe("note-abc");
    });

    it("clears the last note id with null", () => {
      useSettingsStore.getState().setLastNoteId("note-abc");
      useSettingsStore.getState().setLastNoteId(null);
      expect(useSettingsStore.getState().lastNoteId).toBeNull();
    });
  });
});

import { clampEditorZoom } from "@/features/settings/types";

describe("pluginDevelopmentMode", () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.setState({ pluginDevelopmentMode: false } as any);
  });

  it("defaults to off and toggles through the setter", () => {
    expect(useSettingsStore.getState().pluginDevelopmentMode).toBe(false);

    useSettingsStore.getState().setPluginDevelopmentMode(true);
    expect(useSettingsStore.getState().pluginDevelopmentMode).toBe(true);

    useSettingsStore.getState().setPluginDevelopmentMode(false);
    expect(useSettingsStore.getState().pluginDevelopmentMode).toBe(false);
  });
});

describe("editorZoom", () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.setState({ editorZoom: 100 } as any);
  });

  it("clampEditorZoom snaps to the 10% grid and clamps to [30, 300]", () => {
    expect(clampEditorZoom(104)).toBe(100);
    expect(clampEditorZoom(105)).toBe(110);
    expect(clampEditorZoom(7)).toBe(30);
    expect(clampEditorZoom(9999)).toBe(300);
    expect(clampEditorZoom(Number.NaN)).toBe(100);
  });

  it("setEditorZoom clamps and snaps", () => {
    useSettingsStore.getState().setEditorZoom(137);
    expect(useSettingsStore.getState().editorZoom).toBe(140);
    useSettingsStore.getState().setEditorZoom(1000);
    expect(useSettingsStore.getState().editorZoom).toBe(300);
  });

  it("zoomIn / zoomOut step by 10 and respect bounds", () => {
    useSettingsStore.getState().setEditorZoom(290);
    useSettingsStore.getState().zoomIn();
    expect(useSettingsStore.getState().editorZoom).toBe(300);
    useSettingsStore.getState().zoomIn();
    expect(useSettingsStore.getState().editorZoom).toBe(300);

    useSettingsStore.getState().setEditorZoom(40);
    useSettingsStore.getState().zoomOut();
    expect(useSettingsStore.getState().editorZoom).toBe(30);
    useSettingsStore.getState().zoomOut();
    expect(useSettingsStore.getState().editorZoom).toBe(30);
  });

  it("resetZoom returns to 100", () => {
    useSettingsStore.getState().setEditorZoom(200);
    useSettingsStore.getState().resetZoom();
    expect(useSettingsStore.getState().editorZoom).toBe(100);
  });
});

describe("editor content width settings", () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.setState({
      editorContentWidth: 720,
      editorShowBorder: false,
      editorAutoClose: false,
    } as any);
  });

  it("defaults editorContentWidth to 720 and editorShowBorder to false", () => {
    const state = useSettingsStore.getState();
    expect(state.editorContentWidth).toBe(720);
    expect(state.editorShowBorder).toBe(false);
  });

  it("clamps width through setEditorContentWidth", () => {
    useSettingsStore.getState().setEditorContentWidth(100);
    expect(useSettingsStore.getState().editorContentWidth).toBe(480);
  });

  it("toggles editorShowBorder", () => {
    useSettingsStore.getState().setEditorShowBorder(true);
    expect(useSettingsStore.getState().editorShowBorder).toBe(true);
  });

  it("toggles editorAutoClose", () => {
    useSettingsStore.getState().setEditorAutoClose(true);
    expect(useSettingsStore.getState().editorAutoClose).toBe(true);
  });

  it("toggles editorOpeningMarks", () => {
    useSettingsStore.getState().setEditorOpeningMarks(true);
    expect(useSettingsStore.getState().editorOpeningMarks).toBe(true);
  });
});

describe("normalizePasteCleanup()", () => {
  it("repairs a v1 settings blob that has no strippedProperties", () => {
    const v1Blob = {
      preset: "keepAll",
      options: { removeTextColor: true, demoteHeadings: false },
      rules: [],
    };
    const result = normalizePasteCleanup(v1Blob);
    expect(Array.isArray(result.options.strippedProperties)).toBe(true);
    expect(result.options.strippedProperties).toEqual([]);
  });

  it("rebuilds options from the preset table for non-custom presets", () => {
    const result = normalizePasteCleanup({
      preset: "matchBook",
      options: {},
      rules: [],
    });
    expect(result.options).toEqual(PASTE_CLEANUP_PRESETS.matchBook);
  });

  it("coerces a custom-preset options object field by field", () => {
    const result = normalizePasteCleanup({
      preset: "custom",
      options: { demoteHeadings: true, strippedProperties: ["color", 5, "font-size"] },
      rules: [],
    });
    expect(result.options.demoteHeadings).toBe(true);
    expect(result.options.unwrapFormattingTags).toBe(false);
    expect(result.options.strippedProperties).toEqual(["color", "font-size"]);
  });

  it("falls back to keepAll for undefined or malformed input", () => {
    expect(normalizePasteCleanup(undefined).preset).toBe("keepAll");
    expect(normalizePasteCleanup("garbage").preset).toBe("keepAll");
    expect(
      normalizePasteCleanup({ preset: "custom", options: null }).options.strippedProperties
    ).toEqual([]);
  });

  it("drops non-array or malformed rules", () => {
    expect(normalizePasteCleanup({ preset: "keepAll", rules: "nope" }).rules).toEqual([]);
    const result = normalizePasteCleanup({
      preset: "keepAll",
      rules: [
        { id: "ok", enabled: true, label: "", target: "tag", value: "x", action: "delete" },
        { bad: true },
      ],
    });
    expect(result.rules).toHaveLength(1);
  });
});

describe("editorPagePadding", () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.setState({
      editorPagePadding: {
        top: 32,
        right: 32,
        bottom: 32,
        left: 32,
      },
    });
  });

  it("defaults to 32px on all sides", () => {
    expect(useSettingsStore.getState().editorPagePadding).toEqual({
      top: 32,
      right: 32,
      bottom: 32,
      left: 32,
    });
  });

  it("setEditorPagePadding(number) sets all sides", () => {
    useSettingsStore.getState().setEditorPagePadding(64);
    expect(useSettingsStore.getState().editorPagePadding).toEqual({
      top: 64,
      right: 64,
      bottom: 64,
      left: 64,
    });
  });

  it("setEditorPagePadding(object) merges and clamps", () => {
    useSettingsStore.getState().setEditorPagePadding({ left: 100, top: -4 });
    expect(useSettingsStore.getState().editorPagePadding).toEqual({
      top: 0,
      right: 32,
      bottom: 32,
      left: 96,
    });
  });

  it("resetEditorPagePadding restores the default", () => {
    useSettingsStore.getState().setEditorPagePadding(8);
    useSettingsStore.getState().resetEditorPagePadding();
    expect(useSettingsStore.getState().editorPagePadding).toEqual({
      top: 32,
      right: 32,
      bottom: 32,
      left: 32,
    });
  });
});

describe("toolbarConfig actions", () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.setState({
      toolbarConfig: DEFAULT_TOOLBAR_CONFIG,
      toolbarExpanded: false,
    });
  });

  it("initializes to the default config", () => {
    expect(useSettingsStore.getState().toolbarConfig).toEqual(DEFAULT_TOOLBAR_CONFIG);
  });

  it("transferToolbarEntry moves a group to End and updates live", () => {
    const firstGroupIndex = useSettingsStore
      .getState()
      .toolbarConfig.start.findIndex((entry) => entry.kind === "group" && entry.id === "history");
    useSettingsStore.getState().transferToolbarEntry("start", firstGroupIndex);
    const config = useSettingsStore.getState().toolbarConfig;
    expect(config.end.some((entry) => entry.kind === "group" && entry.id === "history")).toBe(true);
    expect(config.start.some((entry) => entry.kind === "group" && entry.id === "history")).toBe(
      false
    );
  });

  it("setSelectionToolbarMember is a no-op for ineligible groups", () => {
    useSettingsStore.getState().setSelectionToolbarMember("history", true);
    expect(useSettingsStore.getState().toolbarConfig.selectionToolbar).not.toContain("history");
    expect(FLOATING_ELIGIBLE_IDS.has("history")).toBe(false);
  });

  it("resetToolbarConfig restores semantic defaults with fresh divider ids without touching toolbarExpanded", () => {
    useSettingsStore.setState({ toolbarExpanded: true });
    useSettingsStore.getState().addToolbarDivider("end");
    useSettingsStore.getState().resetToolbarConfig();
    const config = useSettingsStore.getState().toolbarConfig;
    const semanticLayout = config.start.map((entry) => (entry.kind === "divider" ? "D" : entry.id));
    const defaultLayout = DEFAULT_TOOLBAR_CONFIG.start.map((entry) =>
      entry.kind === "divider" ? "D" : entry.id
    );
    const resetDividerIds = config.start
      .filter((entry) => entry.kind === "divider")
      .map((entry) => entry.id);
    const defaultDividerIds = DEFAULT_TOOLBAR_CONFIG.start
      .filter((entry) => entry.kind === "divider")
      .map((entry) => entry.id);

    expect(semanticLayout).toEqual(defaultLayout);
    expect(config.end).toEqual([]);
    expect(resetDividerIds).not.toEqual(defaultDividerIds);
    expect(useSettingsStore.getState().toolbarExpanded).toBe(true);
  });

  it("resetToolbarConfig keeps live Plugin buttons", () => {
    const unregister = registerToolbarButtons("echoes", { buttons: [{ id: "show" }] });
    try {
      useSettingsStore.getState().resetToolbarConfig();
      const ids = [
        ...useSettingsStore.getState().toolbarConfig.start,
        ...useSettingsStore.getState().toolbarConfig.end,
      ]
        .filter((entry) => entry.kind === "group")
        .map((entry) => entry.id);
      expect(ids).toContain("plugin.echoes.show");
    } finally {
      unregister();
    }
  });

  it("rehydrate keeps live Plugin buttons missing from the stored config", async () => {
    const unregister = registerToolbarButtons("echoes", { buttons: [{ id: "show" }] });
    try {
      localStorage.setItem(
        "maibuk-settings",
        JSON.stringify({
          state: { toolbarConfig: JSON.parse(JSON.stringify(DEFAULT_TOOLBAR_CONFIG)) },
          version: 0,
        })
      );
      await useSettingsStore.persist.rehydrate();
      const ids = [
        ...useSettingsStore.getState().toolbarConfig.start,
        ...useSettingsStore.getState().toolbarConfig.end,
      ]
        .filter((entry) => entry.kind === "group")
        .map((entry) => entry.id);
      expect(ids).toContain("plugin.echoes.show");
    } finally {
      unregister();
    }
  });

  it("rehydrate upgrades a pre-ADR 0038 config without moving the Selection Toolbar", async () => {
    localStorage.setItem(
      "maibuk-settings",
      JSON.stringify({
        state: {
          toolbarConfig: {
            start: [
              { kind: "group", id: "highlight", toolbarVisible: true, floatingVisible: true },
              { kind: "group", id: "basic-marks", toolbarVisible: false, floatingVisible: true },
              { kind: "group", id: "headings", toolbarVisible: true, floatingVisible: false },
            ],
            end: [{ kind: "group", id: "link-code", toolbarVisible: true, floatingVisible: true }],
          },
        },
        version: 0,
      })
    );
    await useSettingsStore.persist.rehydrate();
    const config = useSettingsStore.getState().toolbarConfig;
    expect(config.selectionToolbar).toEqual(["highlight", "basic-marks", "link-code"]);
    expect(config.start.every((entry) => !("floatingVisible" in entry))).toBe(true);

    useSettingsStore.getState().placeSelectionToolbarEntry("link-code", 0);
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().toolbarConfig.selectionToolbar).toEqual([
      "link-code",
      "highlight",
      "basic-marks",
    ]);
  });

  it("merge normalizes a malformed persisted toolbarConfig", async () => {
    localStorage.setItem(
      "maibuk-settings",
      JSON.stringify({
        state: {
          toolbarConfig: {
            start: [{ kind: "group", id: "bogus" }],
            end: 5,
          },
        },
        version: 0,
      })
    );
    await useSettingsStore.persist.rehydrate();
    const config = useSettingsStore.getState().toolbarConfig;
    const ids = [...config.start, ...config.end]
      .filter((entry) => entry.kind === "group")
      .map((entry) => entry.id)
      .sort();
    expect(ids).toEqual([...ALL_GROUP_IDS].sort());
    expect(new Set(ids).size).toBe(ALL_GROUP_IDS.length);
    expect(ids).not.toContain("bogus");
  });
});
