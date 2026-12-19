import { cellValue } from "@/features/data-table/columns";
import { filterRows } from "@/features/data-table/filter";
import { resolveSelectedIds } from "@/features/data-table/selection";
import type { Selection } from "@/features/data-table/selection";
import { sortRows } from "@/features/data-table/sort";
import type {
  ColumnKind,
  DataTableColumn,
  FilterModel,
  RowId,
  SortState,
} from "@/features/data-table/types";

const DATE_KINDS: ReadonlySet<ColumnKind> = new Set(["date", "datetime", "relative-time"]);
const FORMULA_PREFIXES = ["=", "+", "-", "@"];

export interface CsvExportOptions<Row> {
  rows: Row[];
  columns: DataTableColumn<Row>[];
  getRowId: (row: Row) => RowId;
  filter: FilterModel;
  sort: SortState;
  locale: string;
  selection?: Selection;
  headers?: Record<string, string>;
  /** Visible column ids in view order. Filter and sort still see every column, so a hidden column's filter applies. */
  visibleColumnIds?: string[];
}

export function exportCsv<Row>(options: CsvExportOptions<Row>): string {
  const { rows, columns, getRowId, filter, sort, locale, selection, headers, visibleColumnIds } =
    options;
  const baseRows = rowsToExport(rows, columns, getRowId, filter, selection);
  const sortedRows = sortRows(baseRows, columns, sort, locale);
  const exportColumns = (
    visibleColumnIds === undefined
      ? columns
      : visibleColumnIds.flatMap((id) => columns.filter((column) => column.id === id))
  ).filter(canExportColumn);
  const lines = [
    exportColumns.map((column) => quoteField(headers?.[column.id] ?? column.id)).join(","),
  ];
  for (const row of sortedRows) {
    lines.push(exportColumns.map((column) => quoteField(csvValue(column, row))).join(","));
  }
  return lines.join("\r\n");
}

function rowsToExport<Row>(
  rows: Row[],
  columns: DataTableColumn<Row>[],
  getRowId: (row: Row) => RowId,
  filter: FilterModel,
  selection: Selection | undefined
): Row[] {
  if (selection !== undefined) {
    const selectedIds = resolveSelectedIds(selection, rows, columns, getRowId);
    if (selectedIds.length > 0) {
      const selected = new Set(selectedIds);
      return rows.filter((row) => selected.has(getRowId(row)));
    }
  }
  return filterRows(rows, columns, filter);
}

function canExportColumn<Row>(column: DataTableColumn<Row>): boolean {
  if (column.kind === "actions") return false;
  if (column.kind === "custom") return column.value !== undefined;
  return true;
}

function csvValue<Row>(column: DataTableColumn<Row>, row: Row): string {
  const raw = cellValue(column, row);
  const text = valueText(column.kind, raw);
  if (typeof raw === "number" || text === "") return text;
  return FORMULA_PREFIXES.some((prefix) => text.startsWith(prefix)) ? `'${text}` : text;
}

function valueText(kind: ColumnKind, value: unknown): string {
  if (value === null || value === undefined) return "";
  if (DATE_KINDS.has(kind)) return isoDate(value);
  return String(value);
}

function isoDate(value: unknown): string {
  if (typeof value !== "number" && typeof value !== "string") return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function quoteField(value: string): string {
  if (!/[",\r\n]/.test(value)) return value;
  return `"${value.replace(/"/g, '""')}"`;
}
