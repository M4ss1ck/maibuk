export type RowId = string;

export type ColumnEditorKind = "text" | "number" | "select" | "switch" | "date";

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
  sortable?: boolean;
  filterable?: boolean;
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

export type ColumnFilter =
  | { kind: "text"; text: string }
  | { kind: "number-range"; min?: number; max?: number }
  | { kind: "date-range"; from?: string; to?: string }
  | { kind: "facet"; values: string[] };

export interface FilterModel {
  search: string;
  columns: Record<string, ColumnFilter>;
}

export interface ManualQuery {
  sort: SortState;
  filter: FilterModel;
  range?: { start: number; end: number };
}
