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
  const keyed = entries.map((entry) => {
    const kind = entry.column.kind;
    const textual = !NUMERIC_KINDS.has(kind) && !DATE_KINDS.has(kind) && kind !== "boolean";
    const keys: Array<number | string | null> = new Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const value = cellValue(entry.column, rows[i]);
      keys[i] = isValidValue(value, kind) ? sortKey(value, kind) : null;
    }
    return { keys, textual, sign: entry.direction === "asc" ? 1 : -1 };
  });
  const collator = collatorFor(locale);
  const order = rows.map((_, index) => index);
  order.sort((left, right) => {
    for (const { keys, textual, sign } of keyed) {
      const leftKey = keys[left];
      const rightKey = keys[right];
      if (leftKey === null && rightKey === null) continue;
      if (leftKey === null) return 1;
      if (rightKey === null) return -1;
      const difference = textual
        ? collator.compare(leftKey as string, rightKey as string)
        : (leftKey as number) - (rightKey as number);
      if (difference !== 0) return sign * difference;
    }
    return left - right;
  });
  return order.map((index) => rows[index]);
}

function sortKey(value: unknown, kind: ColumnKind): number | string {
  if (NUMERIC_KINDS.has(kind)) return value as number;
  if (DATE_KINDS.has(kind)) return epochValue(value) as number;
  if (kind === "boolean") return Number(value);
  return String(value);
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
