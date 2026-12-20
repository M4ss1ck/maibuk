// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  DATA_TABLE_VIEWS_STORAGE_KEY,
  resolveTableView,
  useDataTableViewStore,
} from "@/features/data-table/view-store";
import type { TableView } from "@/features/data-table/view-store";

const DEFAULT_VIEW = {
  sort: [],
  filter: { search: "", columns: {} },
  columnOrder: [],
  columnWidths: {},
  hiddenColumns: [],
  pinnedColumns: {},
  density: "comfortable",
};

const VIEW_FIELDS = [
  "columnOrder",
  "columnWidths",
  "density",
  "filter",
  "hiddenColumns",
  "pinnedColumns",
  "sort",
];

function views() {
  return useDataTableViewStore.getState().views;
}

beforeEach(() => {
  localStorage.clear();
  useDataTableViewStore.setState({ views: {} });
});

describe("the Table View store", () => {
  it("resolves the default view for an unknown table", () => {
    expect(resolveTableView(views(), "settings.backups")).toEqual(DEFAULT_VIEW);
  });

  it("normalizes pinned columns keeping none and dropping junk, and clears them on resetView", () => {
    useDataTableViewStore.getState().setView("settings.backups", {
      pinnedColumns: {
        name: "left",
        size: "right",
        pages: "none",
        title: "middle",
        author: 3,
      },
    } as unknown as Partial<TableView>);

    expect(resolveTableView(views(), "settings.backups").pinnedColumns).toEqual({
      name: "left",
      size: "right",
      pages: "none",
    });

    useDataTableViewStore.getState().resetView("settings.backups");

    expect(resolveTableView(views(), "settings.backups").pinnedColumns).toEqual({});
  });

  it("merges a partial view onto the current view", () => {
    useDataTableViewStore.getState().setView("settings.backups", {
      sort: [{ columnId: "date", direction: "desc" }],
      filter: { search: "dune", columns: {} },
    });
    useDataTableViewStore.getState().setView("settings.backups", {
      density: "compact",
      hiddenColumns: ["size"],
    });

    expect(resolveTableView(views(), "settings.backups")).toEqual({
      ...DEFAULT_VIEW,
      sort: [{ columnId: "date", direction: "desc" }],
      filter: { search: "dune", columns: {} },
      density: "compact",
      hiddenColumns: ["size"],
    });
  });

  it("persists the view under the storage key at version 1", () => {
    useDataTableViewStore.getState().setView("settings.backups", {
      columnOrder: ["date", "size"],
      columnWidths: { date: 180 },
    });

    const raw = localStorage.getItem(DATA_TABLE_VIEWS_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const stored = JSON.parse(raw ?? "{}") as { state?: unknown; version?: number };
    expect(stored.version).toBe(1);
    expect(stored.state).toEqual({
      views: {
        "settings.backups": {
          ...DEFAULT_VIEW,
          columnOrder: ["date", "size"],
          columnWidths: { date: 180 },
        },
      },
    });
  });

  it("stores only the view and never row data", () => {
    useDataTableViewStore.getState().setView("settings.backups", {
      density: "compact",
    });
    useDataTableViewStore.getState().setView("settings.backups", {
      rows: [{ id: "book-1", title: "Dune" }],
    } as unknown as Partial<TableView>);

    const stored = JSON.parse(localStorage.getItem(DATA_TABLE_VIEWS_STORAGE_KEY) ?? "{}") as {
      state?: { views?: Record<string, Record<string, unknown>> };
    };
    expect(Object.keys(stored.state?.views?.["settings.backups"] ?? {}).sort()).toEqual(
      VIEW_FIELDS
    );
    expect(localStorage.getItem(DATA_TABLE_VIEWS_STORAGE_KEY)).not.toContain("book-1");
  });

  it("resets one table to the default view without touching others", () => {
    const store = useDataTableViewStore.getState();
    store.setView("settings.backups", { density: "compact" });
    store.setView("plugin.tracer.report", { density: "compact" });

    useDataTableViewStore.getState().resetView("settings.backups");

    expect(Object.keys(views())).toEqual(["plugin.tracer.report"]);
    expect(resolveTableView(views(), "settings.backups")).toEqual(DEFAULT_VIEW);
  });

  it("removes only the removed Plugin's tables, not a Plugin sharing its prefix", () => {
    const store = useDataTableViewStore.getState();
    store.setView("plugin.a.tasks", { density: "compact" });
    store.setView("plugin.a.tasks.detail", { density: "compact" });
    store.setView("plugin.ab.tasks", { density: "compact" });
    store.setView("settings.backups", { density: "compact" });

    useDataTableViewStore.getState().removePluginTables("a");

    expect(Object.keys(views()).sort()).toEqual(["plugin.ab.tasks", "settings.backups"]);
  });

  it("clears every stored view", () => {
    const store = useDataTableViewStore.getState();
    store.setView("settings.backups", { density: "compact" });
    store.setView("plugin.tracer.report", { density: "compact" });

    useDataTableViewStore.getState().clearAll();

    expect(views()).toEqual({});
  });

  it("normalizes garbage persisted state to an empty view map", async () => {
    localStorage.setItem(
      DATA_TABLE_VIEWS_STORAGE_KEY,
      JSON.stringify({
        state: { views: { "settings.backups": "not a view", "settings.other": 42 } },
        version: 1,
      })
    );
    await useDataTableViewStore.persist.rehydrate();

    expect(views()).toEqual({});
  });

  it("normalizes a stored state that is not an object to an empty view map", async () => {
    localStorage.setItem(DATA_TABLE_VIEWS_STORAGE_KEY, JSON.stringify({ state: "garbage" }));
    await useDataTableViewStore.persist.rehydrate();

    expect(views()).toEqual({});
  });

  it("normalizes an entry with bad fields to the defaults on rehydrate", async () => {
    localStorage.setItem(
      DATA_TABLE_VIEWS_STORAGE_KEY,
      JSON.stringify({
        state: {
          views: {
            "settings.backups": {
              sort: [
                { columnId: "date", direction: "desc" },
                { columnId: "name", direction: "sideways" },
                "junk",
              ],
              filter: {
                search: 7,
                columns: { name: { kind: "text", text: "dune" }, bad: { kind: "unknown" } },
              },
              columnOrder: ["date", 3, "name"],
              columnWidths: { date: 180, name: 0, size: -4, pages: null, title: "wide" },
              hiddenColumns: "size",
              pinnedColumns: {
                date: "left",
                name: "middle",
                size: 3,
                pages: "right",
                title: "none",
              },
              density: "roomy",
            },
            "settings.other": {
              sort: "newest",
              filter: 42,
              columnOrder: "date",
              columnWidths: [],
              hiddenColumns: 1,
              pinnedColumns: "left",
              density: 3,
            },
          },
        },
        version: 1,
      })
    );
    await useDataTableViewStore.persist.rehydrate();

    expect(views()).toEqual({
      "settings.backups": {
        sort: [{ columnId: "date", direction: "desc" }],
        filter: { search: "", columns: { name: { kind: "text", text: "dune" } } },
        columnOrder: ["date", "name"],
        columnWidths: { date: 180 },
        hiddenColumns: [],
        pinnedColumns: { date: "left", pages: "right", title: "none" },
        density: "comfortable",
      },
      "settings.other": DEFAULT_VIEW,
    });
  });

  it("normalizes groupBy keeping a column id or null and dropping anything else", async () => {
    localStorage.setItem(
      DATA_TABLE_VIEWS_STORAGE_KEY,
      JSON.stringify({
        state: {
          views: {
            "grouped.by-id": { ...DEFAULT_VIEW, groupBy: "status" },
            "grouped.ungrouped": { ...DEFAULT_VIEW, groupBy: null },
            "grouped.garbage": { ...DEFAULT_VIEW, groupBy: 42 },
          },
        },
        version: 1,
      })
    );
    await useDataTableViewStore.persist.rehydrate();

    expect(resolveTableView(views(), "grouped.by-id").groupBy).toBe("status");
    expect(resolveTableView(views(), "grouped.ungrouped").groupBy).toBeNull();
    expect(resolveTableView(views(), "grouped.garbage").groupBy).toBeUndefined();
  });

  it("strips extra keys such as rows when rehydrating", async () => {
    localStorage.setItem(
      DATA_TABLE_VIEWS_STORAGE_KEY,
      JSON.stringify({
        state: {
          views: {
            "settings.backups": {
              ...DEFAULT_VIEW,
              sort: [{ columnId: "date", direction: "desc" }],
              rows: [{ id: "book-1", title: "Dune" }],
              futureField: true,
            },
          },
        },
        version: 1,
      })
    );
    await useDataTableViewStore.persist.rehydrate();

    const view = resolveTableView(views(), "settings.backups");
    expect(view).toEqual({ ...DEFAULT_VIEW, sort: [{ columnId: "date", direction: "desc" }] });
    expect(view).not.toHaveProperty("rows");
    expect(view).not.toHaveProperty("futureField");
    expect(Object.keys(view).sort()).toEqual(VIEW_FIELDS);
  });
});
