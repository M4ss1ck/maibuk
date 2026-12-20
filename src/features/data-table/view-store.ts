import { create } from "zustand";
import { persist } from "zustand/middleware";
import { emptyFilterModel, parseFilterModel } from "@/features/data-table/filter";
import type { FilterModel, SortState } from "@/features/data-table/types";

export const DATA_TABLE_VIEWS_STORAGE_KEY = "maibuk-data-table-views";

export interface TableView {
  sort: SortState;
  filter: FilterModel;
  groupBy?: string | null;
  columnOrder: string[];
  columnWidths: Record<string, number>;
  hiddenColumns: string[];
  pinnedColumns: Record<string, "left" | "right" | "none">;
  density: "compact" | "comfortable";
}

interface DataTableViewState {
  views: Record<string, TableView>;
  setView: (tableId: string, patch: Partial<TableView>) => void;
  resetView: (tableId: string) => void;
  removePluginTables: (pluginId: string) => void;
  clearAll: () => void;
}

function defaultView(): TableView {
  return {
    sort: [],
    filter: emptyFilterModel(),
    columnOrder: [],
    columnWidths: {},
    hiddenColumns: [],
    pinnedColumns: {},
    density: "comfortable",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeSort(raw: unknown): SortState {
  if (!Array.isArray(raw)) return [];
  const sort: SortState = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    if (typeof entry.columnId !== "string" || entry.columnId === "") continue;
    if (entry.direction !== "asc" && entry.direction !== "desc") continue;
    sort.push({ columnId: entry.columnId, direction: entry.direction });
  }
  return sort;
}

function normalizeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is string => typeof entry === "string");
}

function normalizeColumnWidths(raw: unknown): Record<string, number> {
  if (!isRecord(raw)) return {};
  const widths: Record<string, number> = {};
  for (const [columnId, width] of Object.entries(raw)) {
    if (typeof width === "number" && Number.isFinite(width) && width > 0) {
      widths[columnId] = width;
    }
  }
  return widths;
}

function normalizePinnedColumns(raw: unknown): TableView["pinnedColumns"] {
  if (!isRecord(raw)) return {};
  const pinned: TableView["pinnedColumns"] = {};
  for (const [columnId, side] of Object.entries(raw)) {
    if (side === "left" || side === "right" || side === "none") pinned[columnId] = side;
  }
  return pinned;
}

function normalizeDensity(raw: unknown): TableView["density"] {
  return raw === "compact" || raw === "comfortable" ? raw : "comfortable";
}

function normalizeGroupBy(raw: unknown): string | null | undefined {
  if (typeof raw === "string" || raw === null) return raw;
  return undefined;
}

function normalizeView(raw: unknown): TableView {
  if (!isRecord(raw)) return defaultView();
  const groupBy = normalizeGroupBy(raw.groupBy);
  return {
    sort: normalizeSort(raw.sort),
    filter: parseFilterModel(raw.filter),
    columnOrder: normalizeStringList(raw.columnOrder),
    columnWidths: normalizeColumnWidths(raw.columnWidths),
    hiddenColumns: normalizeStringList(raw.hiddenColumns),
    pinnedColumns: normalizePinnedColumns(raw.pinnedColumns),
    density: normalizeDensity(raw.density),
    ...(groupBy === undefined ? {} : { groupBy }),
  };
}

function normalizeViews(raw: unknown): Record<string, TableView> {
  if (!isRecord(raw)) return {};
  const views: Record<string, TableView> = {};
  for (const [tableId, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue;
    views[tableId] = normalizeView(value);
  }
  return views;
}

export function resolveTableView(views: Record<string, TableView>, tableId: string): TableView {
  const stored = views[tableId];
  return stored === undefined ? defaultView() : normalizeView(stored);
}

export const useDataTableViewStore = create<DataTableViewState>()(
  persist(
    (set) => ({
      views: {},
      setView: (tableId, patch) =>
        set((state) => ({
          views: {
            ...state.views,
            [tableId]: normalizeView({ ...resolveTableView(state.views, tableId), ...patch }),
          },
        })),
      resetView: (tableId) =>
        set((state) => {
          if (!(tableId in state.views)) return state;
          const { [tableId]: _removed, ...views } = state.views;
          return { views };
        }),
      removePluginTables: (pluginId) =>
        set((state) => {
          const prefix = `plugin.${pluginId}.`;
          const remaining = Object.entries(state.views).filter(
            ([tableId]) => !tableId.startsWith(prefix)
          );
          if (remaining.length === Object.keys(state.views).length) return state;
          return { views: Object.fromEntries(remaining) };
        }),
      clearAll: () => set({ views: {} }),
    }),
    {
      name: DATA_TABLE_VIEWS_STORAGE_KEY,
      version: 1,
      partialize: (state) => ({ views: state.views }),
      merge: (persisted, current) => ({
        ...current,
        views: normalizeViews((persisted as { views?: unknown } | undefined)?.views),
      }),
    }
  )
);
