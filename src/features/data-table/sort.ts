import { canSort, cellValue } from "@/features/data-table/columns";
import type {
  ColumnKind,
  DataTableColumn,
  SortDirection,
  SortState,
} from "@/features/data-table/types";

const NUMERIC_KINDS: ReadonlySet<ColumnKind> = new Set(["number", "bytes", "duration", "progress"]);
const DATE_KINDS: ReadonlySet<ColumnKind> = new Set(["date", "datetime", "relative-time"]);

const collators = new Map<string, Intl.Collator>();

export function compareValues(a: unknown, b: unknown, kind: ColumnKind, locale: string): number {
  const aValid = isValidValue(a, kind);
  const bValid = isValidValue(b, kind);
  if (!aValid && !bValid) return 0;
  if (!aValid) return 1;
  if (!bValid) return -1;
  return compareValidValues(a, b, kind, locale);
}

export function sortRows<Row>(
  rows: Row[],
  columns: DataTableColumn<Row>[],
  sort: SortState,
  locale: string
): Row[] {
  const columnsById = new Map(columns.map((column) => [column.id, column]));
  const entries: Array<{ column: DataTableColumn<Row>; direction: SortDirection }> = [];
  for (const entry of sort) {
    const column = columnsById.get(entry.columnId);
    if (column === undefined || !canSort(column)) continue;
    entries.push({ column, direction: entry.direction });
  }
  if (entries.length === 0) return rows.slice();
  const decorated = rows.map((row, index) => ({
    row,
    index,
    values: entries.map((entry) => cellValue(entry.column, row)),
  }));
  decorated.sort((left, right) => {
    for (let i = 0; i < entries.length; i++) {
      const { column, direction } = entries[i];
      const leftValue = left.values[i];
      const rightValue = right.values[i];
      const leftValid = isValidValue(leftValue, column.kind);
      const rightValid = isValidValue(rightValue, column.kind);
      if (!leftValid && !rightValid) continue;
      if (!leftValid) return 1;
      if (!rightValid) return -1;
      const difference = compareValidValues(leftValue, rightValue, column.kind, locale);
      if (difference !== 0) return direction === "asc" ? difference : -difference;
    }
    return left.index - right.index;
  });
  return decorated.map((item) => item.row);
}

function collatorFor(locale: string): Intl.Collator {
  let collator = collators.get(locale);
  if (collator === undefined) {
    collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
    collators.set(locale, collator);
  }
  return collator;
}

function isValidValue(value: unknown, kind: ColumnKind): boolean {
  if (value === null || value === undefined) return false;
  if (NUMERIC_KINDS.has(kind)) return typeof value === "number" && !Number.isNaN(value);
  if (DATE_KINDS.has(kind)) return epochValue(value) !== null;
  if (kind === "boolean") return typeof value === "boolean";
  return true;
}

function compareValidValues(a: unknown, b: unknown, kind: ColumnKind, locale: string): number {
  if (NUMERIC_KINDS.has(kind)) return compareNumbers(a as number, b as number);
  if (DATE_KINDS.has(kind)) {
    return compareNumbers(epochValue(a) as number, epochValue(b) as number);
  }
  if (kind === "boolean") return Number(a) - Number(b);
  return collatorFor(locale).compare(String(a), String(b));
}

function compareNumbers(a: number, b: number): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function epochValue(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}
