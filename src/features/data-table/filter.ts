import { canFilter, cellValue } from "@/features/data-table/columns";
import type {
  ColumnFilter,
  DataTableColumn,
  FilterModel,
  ManualQuery,
  SortState,
} from "@/features/data-table/types";

const SEARCHABLE_KINDS = new Set(["text", "badge", "link"]);
const COMBINING_MARKS = /\p{M}/gu;

export function emptyFilterModel(): FilterModel {
  return { search: "", columns: {} };
}

export function activeFilterCount(model: FilterModel): number {
  let count = model.search.trim() === "" ? 0 : 1;
  for (const filter of Object.values(model.columns)) {
    if (isFilterActive(filter)) count += 1;
  }
  return count;
}

export function serializeFilterModel(model: FilterModel): string {
  return JSON.stringify(model);
}

export function parseFilterModel(input: unknown): FilterModel {
  const raw = parseInput(input);
  if (!isRecord(raw)) return emptyFilterModel();
  const search = typeof raw.search === "string" ? raw.search : "";
  const entries: Array<[string, ColumnFilter]> = [];
  if (isRecord(raw.columns)) {
    for (const [columnId, value] of Object.entries(raw.columns)) {
      const filter = parseColumnFilter(value);
      if (filter !== null) entries.push([columnId, filter]);
    }
  }
  return { search, columns: Object.fromEntries(entries) };
}

export function normalizeSearchText(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(COMBINING_MARKS, "");
}

export function filterRows<Row>(
  rows: Row[],
  columns: DataTableColumn<Row>[],
  model: FilterModel
): Row[] {
  const columnsById = new Map(columns.map((column) => [column.id, column]));
  const search = normalizeSearchText(model.search.trim());
  const searchableColumns = search === "" ? [] : columns.filter(isSearchable);
  const columnFilters: Array<{ column: DataTableColumn<Row>; filter: ColumnFilter }> = [];
  for (const [columnId, filter] of Object.entries(model.columns)) {
    const column = columnsById.get(columnId);
    if (column === undefined || !canFilter(column) || !isFilterActive(filter)) continue;
    columnFilters.push({ column, filter });
  }
  return rows.filter((row) => {
    if (search !== "" && !searchableColumns.some((column) => matchesSearch(column, row, search))) {
      return false;
    }
    return columnFilters.every(({ column, filter }) => matchesColumnFilter(column, row, filter));
  });
}

export function facetCounts<Row>(
  rows: Row[],
  columns: DataTableColumn<Row>[],
  model: FilterModel,
  columnId: string
): Array<{ value: string; count: number }> {
  const column = columns.find((entry) => entry.id === columnId);
  if (column === undefined) return [];
  const columnsWithout = Object.fromEntries(
    Object.entries(model.columns).filter(([id]) => id !== columnId)
  );
  const matchingRows = filterRows(rows, columns, {
    search: model.search,
    columns: columnsWithout,
  });
  const counts = new Map<string, number>();
  for (const row of matchingRows) {
    const value = cellValue(column, row);
    if (value === null || value === undefined) continue;
    const text = String(value);
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || compareText(a.value, b.value));
}

export function toManualQuery(input: {
  sort: SortState;
  filter: FilterModel;
  range?: { start: number; end: number };
}): ManualQuery {
  const query: ManualQuery = {
    sort: input.sort.map((entry) => ({ columnId: entry.columnId, direction: entry.direction })),
    filter: {
      search: input.filter.search,
      columns: Object.fromEntries(
        Object.entries(input.filter.columns).map(([columnId, filter]) => [
          columnId,
          cloneColumnFilter(filter),
        ])
      ),
    },
  };
  if (input.range !== undefined) {
    query.range = { start: input.range.start, end: input.range.end };
  }
  return query;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseInput(input: unknown): unknown {
  if (typeof input !== "string") return input;
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
}

function parseColumnFilter(value: unknown): ColumnFilter | null {
  if (!isRecord(value)) return null;
  switch (value.kind) {
    case "text":
      return typeof value.text === "string" ? { kind: "text", text: value.text } : null;
    case "number-range": {
      const min = value.min;
      const max = value.max;
      if (min !== undefined && !isFiniteNumber(min)) return null;
      if (max !== undefined && !isFiniteNumber(max)) return null;
      return {
        kind: "number-range",
        ...(typeof min === "number" ? { min } : {}),
        ...(typeof max === "number" ? { max } : {}),
      };
    }
    case "date-range": {
      const from = value.from;
      const to = value.to;
      if (from !== undefined && typeof from !== "string") return null;
      if (to !== undefined && typeof to !== "string") return null;
      return {
        kind: "date-range",
        ...(typeof from === "string" ? { from } : {}),
        ...(typeof to === "string" ? { to } : {}),
      };
    }
    case "facet": {
      const values = value.values;
      if (!Array.isArray(values)) return null;
      if (!values.every((entry): entry is string => typeof entry === "string")) return null;
      return { kind: "facet", values: [...values] };
    }
    default:
      return null;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isFilterActive(filter: ColumnFilter): boolean {
  switch (filter.kind) {
    case "text":
      return filter.text.trim() !== "";
    case "number-range":
      return isFiniteNumber(filter.min) || isFiniteNumber(filter.max);
    case "date-range":
      return isDateBound(filter.from) || isDateBound(filter.to);
    case "facet":
      return filter.values.length > 0;
  }
}

function isDateBound(value: string | undefined): boolean {
  return typeof value === "string" && value.trim() !== "";
}

function isSearchable<Row>(column: DataTableColumn<Row>): boolean {
  if (column.searchable !== undefined) return column.searchable;
  return SEARCHABLE_KINDS.has(column.kind);
}

function matchesSearch<Row>(column: DataTableColumn<Row>, row: Row, search: string): boolean {
  const value = cellValue(column, row);
  if (value === null || value === undefined) return false;
  return normalizeSearchText(String(value)).includes(search);
}

function matchesColumnFilter<Row>(
  column: DataTableColumn<Row>,
  row: Row,
  filter: ColumnFilter
): boolean {
  const value = cellValue(column, row);
  switch (filter.kind) {
    case "text": {
      const text = normalizeSearchText(filter.text.trim());
      if (text === "") return true;
      if (value === null || value === undefined) return false;
      return normalizeSearchText(String(value)).includes(text);
    }
    case "number-range": {
      const min = isFiniteNumber(filter.min) ? filter.min : undefined;
      const max = isFiniteNumber(filter.max) ? filter.max : undefined;
      if (min === undefined && max === undefined) return true;
      if (typeof value !== "number" || Number.isNaN(value)) return false;
      if (min !== undefined && value < min) return false;
      if (max !== undefined && value > max) return false;
      return true;
    }
    case "date-range": {
      const from = dateBound(filter.from);
      const to = dateBound(filter.to);
      if (from === undefined && to === undefined) return true;
      const epoch = epochValue(value);
      if (epoch === null) return false;
      if (from !== undefined && (Number.isNaN(from) || epoch < from)) return false;
      if (to !== undefined && (Number.isNaN(to) || epoch > to)) return false;
      return true;
    }
    case "facet": {
      if (filter.values.length === 0) return true;
      if (value === null || value === undefined) return false;
      return filter.values.includes(String(value));
    }
  }
}

function dateBound(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  return Date.parse(value);
}

function epochValue(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

function cloneColumnFilter(filter: ColumnFilter): ColumnFilter {
  switch (filter.kind) {
    case "text":
      return { kind: "text", text: filter.text };
    case "number-range":
      return {
        kind: "number-range",
        ...(filter.min !== undefined ? { min: filter.min } : {}),
        ...(filter.max !== undefined ? { max: filter.max } : {}),
      };
    case "date-range":
      return {
        kind: "date-range",
        ...(filter.from !== undefined ? { from: filter.from } : {}),
        ...(filter.to !== undefined ? { to: filter.to } : {}),
      };
    case "facet":
      return { kind: "facet", values: [...filter.values] };
  }
}

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
