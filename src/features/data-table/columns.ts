import type {
  ColumnFilterKind,
  ColumnKind,
  DataTableColumn,
  FormatContext,
} from "@/features/data-table/types";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["year", YEAR],
  ["month", MONTH],
  ["day", DAY],
  ["hour", HOUR],
  ["minute", MINUTE],
  ["second", SECOND],
];

type ByteUnit = "byte" | "kilobyte" | "megabyte" | "gigabyte";

const BYTE_UNITS: Array<[ByteUnit, number]> = [
  ["gigabyte", 1024 ** 3],
  ["megabyte", 1024 ** 2],
  ["kilobyte", 1024],
  ["byte", 1],
];

export function canSort<Row>(column: DataTableColumn<Row>): boolean {
  if (column.sortable === false) return false;
  if (column.kind === "actions") return false;
  if (column.kind === "custom") return column.value !== undefined;
  return true;
}

export function canFilter<Row>(column: DataTableColumn<Row>): boolean {
  if (column.filterable === false) return false;
  if (column.kind === "actions") return false;
  if (column.kind === "custom") return column.value !== undefined;
  return true;
}

export function columnFilterKind<Row>(column: DataTableColumn<Row>): ColumnFilterKind {
  if (column.filter !== undefined) return column.filter;
  switch (column.kind) {
    case "number":
    case "bytes":
    case "duration":
    case "progress":
      return "number-range";
    case "date":
    case "datetime":
    case "relative-time":
      return "date-range";
    case "boolean":
    case "badge":
      return "facet";
    default:
      return "text";
  }
}

export function cellValue<Row>(column: DataTableColumn<Row>, row: Row): unknown {
  return column.value?.(row);
}

export function formatCell<Row>(
  column: DataTableColumn<Row>,
  value: unknown,
  context: FormatContext
): string {
  if (value === null || value === undefined || value === "") return "";
  try {
    return formatTypedValue(column.kind, value, context);
  } catch {
    return "";
  }
}

function formatTypedValue(kind: ColumnKind, value: unknown, context: FormatContext): string {
  switch (kind) {
    case "number": {
      const number = numericValue(value);
      return number === null ? "" : new Intl.NumberFormat(context.locale).format(number);
    }
    case "progress": {
      const number = numericValue(value);
      return number === null
        ? ""
        : new Intl.NumberFormat(context.locale, { style: "percent" }).format(number);
    }
    case "date":
      return formatDate(value, context.locale, { dateStyle: "medium" });
    case "datetime":
      return formatDate(value, context.locale, { dateStyle: "medium", timeStyle: "short" });
    case "relative-time":
      return formatRelativeTime(value, context);
    case "bytes": {
      const number = numericValue(value);
      return number === null ? "" : formatBytes(number, context.locale);
    }
    case "duration": {
      const number = numericValue(value);
      return number === null ? "" : formatDuration(number, context.locale);
    }
    case "boolean":
      if (typeof value !== "boolean") return "";
      if (context.labels) return value ? context.labels.true : context.labels.false;
      return value ? "true" : "false";
    case "text":
    case "badge":
    case "link":
    case "custom":
      return String(value);
    default:
      return "";
  }
}

function numericValue(value: unknown): number | null {
  return typeof value === "number" && !Number.isNaN(value) ? value : null;
}

function toDate(value: unknown): Date | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value: unknown, locale: string, options: Intl.DateTimeFormatOptions): string {
  const date = toDate(value);
  return date === null ? "" : new Intl.DateTimeFormat(locale, options).format(date);
}

function formatRelativeTime(value: unknown, context: FormatContext): string {
  const date = toDate(value);
  if (date === null) return "";
  const diff = date.getTime() - context.now;
  const formatter = new Intl.RelativeTimeFormat(context.locale, { numeric: "auto" });
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(diff) >= size) {
      return formatter.format(Math.round(diff / size), unit);
    }
  }
  return formatter.format(0, "second");
}

function formatBytes(value: number, locale: string): string {
  const magnitude = Math.abs(value);
  let unit: ByteUnit = "byte";
  let size = 1;
  for (const [candidate, candidateSize] of BYTE_UNITS) {
    if (magnitude >= candidateSize) {
      unit = candidate;
      size = candidateSize;
      break;
    }
  }
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    maximumFractionDigits: 1,
  }).format(value / size);
}

function formatDuration(value: number, locale: string): string {
  const total = Math.abs(value);
  const hours = Math.floor(total / HOUR);
  const minutes = Math.floor((total % HOUR) / MINUTE);
  const seconds = Math.floor((total % MINUTE) / SECOND);
  const formatUnit = (amount: number, unit: "hour" | "minute" | "second") =>
    new Intl.NumberFormat(locale, { style: "unit", unit }).format(amount);
  const parts: string[] = [];
  if (hours > 0) parts.push(formatUnit(hours, "hour"));
  if (hours > 0 || minutes > 0) parts.push(formatUnit(minutes, "minute"));
  if (hours > 0 || minutes > 0 || seconds > 0) parts.push(formatUnit(seconds, "second"));
  return parts.length === 0 ? formatUnit(0, "second") : parts.join(" ");
}
