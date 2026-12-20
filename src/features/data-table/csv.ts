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
const DEFAULT_CHUNK_SIZE = 1000;

export interface CsvExportOptions<Row> {
  rows: Row[];
  columns: DataTableColumn<Row>[];
  getRowId: (row: Row) => RowId;
  filter: FilterModel;
  sort: SortState;
  locale: string;
  selection?: Selection;
  headers?: Record<string, string>;
  visibleColumnIds?: string[];
}

interface PreparedCsvExport<Row> {
  sortedRows: Row[];
  exportColumns: DataTableColumn<Row>[];
  headers?: Record<string, string>;
}

function prepareCsvExport<Row>(
  options: CsvExportOptions<Row>,
  baseRows: Row[]
): PreparedCsvExport<Row> {
  const { columns, sort, locale, headers, visibleColumnIds } = options;
  const sortedRows = sortRows(baseRows, columns, sort, locale);
  const exportColumns = (
    visibleColumnIds === undefined
      ? columns
      : visibleColumnIds.flatMap((id) => columns.filter((column) => column.id === id))
  ).filter(canExportColumn);
  return { sortedRows, exportColumns, headers };
}

function headerLine<Row>(
  exportColumns: DataTableColumn<Row>[],
  headers: Record<string, string> | undefined
): string {
  return exportColumns.map((column) => quoteField(headers?.[column.id] ?? column.id)).join(",");
}

function rowLine<Row>(exportColumns: DataTableColumn<Row>[], row: Row): string {
  return exportColumns.map((column) => quoteField(csvValue(column, row))).join(",");
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function exportCsv<Row>(options: CsvExportOptions<Row>): string {
  const baseRows =
    selectedRows(options) ?? filterRows(options.rows, options.columns, options.filter);
  const { sortedRows, exportColumns, headers } = prepareCsvExport(options, baseRows);
  const lines = [headerLine(exportColumns, headers)];
  for (const row of sortedRows) {
    lines.push(rowLine(exportColumns, row));
  }
  return lines.join("\r\n");
}

export async function exportCsvAsync<Row>(
  options: CsvExportOptions<Row>,
  schedule?: { chunkSize?: number; yieldToMain?: () => Promise<void> }
): Promise<string> {
  const chunkSize = schedule?.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const yieldToMain = schedule?.yieldToMain ?? yieldToEventLoop;
  let baseRows = selectedRows(options);
  if (baseRows === undefined) {
    baseRows = [];
    for (let index = 0; index < options.rows.length; index += chunkSize) {
      if (index > 0) await yieldToMain();
      const chunk = options.rows.slice(index, index + chunkSize);
      baseRows.push(...filterRows(chunk, options.columns, options.filter));
    }
  }
  const { sortedRows, exportColumns, headers } = prepareCsvExport(options, baseRows);
  const lines = [headerLine(exportColumns, headers)];
  for (let index = 0; index < sortedRows.length; index += chunkSize) {
    if (index === 0 && sortedRows.length > chunkSize) await yieldToMain();
    const chunk = sortedRows.slice(index, index + chunkSize);
    for (const row of chunk) {
      lines.push(rowLine(exportColumns, row));
    }
    if (index + chunkSize < sortedRows.length) {
      await yieldToMain();
    }
  }
  return lines.join("\r\n");
}

function selectedRows<Row>(options: CsvExportOptions<Row>): Row[] | undefined {
  const { rows, columns, getRowId, selection } = options;
  if (selection === undefined) return undefined;
  const selectedIds = resolveSelectedIds(selection, rows, columns, getRowId);
  if (selectedIds.length === 0) return undefined;
  const selected = new Set(selectedIds);
  return rows.filter((row) => selected.has(getRowId(row)));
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
