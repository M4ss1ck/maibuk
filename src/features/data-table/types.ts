export type RowId = string;

export type ColumnKind =
  | "text"
  | "number"
  | "date"
  | "datetime"
  | "relative-time"
  | "bytes"
  | "duration"
  | "boolean"
  | "badge"
  | "progress"
  | "link"
  | "actions"
  | "custom";

export type ColumnFilterKind = "text" | "number-range" | "date-range" | "facet";

export interface DataTableColumn<Row> {
  id: string;
  kind: ColumnKind;
  value?: (row: Row) => unknown;
  searchable?: boolean;
  filter?: ColumnFilterKind;
}

export type SortDirection = "asc" | "desc";

export interface SortEntry {
  columnId: string;
  direction: SortDirection;
}

export type SortState = SortEntry[];

export interface FormatContext {
  locale: string;
  now: number;
  labels?: { true: string; false: string };
}
