import type { ReactNode, Ref } from "react";
import type { ItemAction } from "@/components/ui";
import type {
  AggregationSpec,
  ColumnEditorKind,
  DataTableColumn,
  FilterModel,
  RowId,
  SortState,
} from "@/features/data-table";

export interface DataTableEditorOption {
  value: string;
  label: string;
}

export interface DataTableColumnEditor<Row> {
  kind: ColumnEditorKind;
  options?: readonly DataTableEditorOption[];
  validate?: (value: unknown, row: Row) => string | null | undefined;
}

export interface DataTableCellEdit<Row> {
  rowId: RowId;
  columnId: string;
  value: unknown;
  row: Row;
}

export interface DataTableColumnDef<Row> extends DataTableColumn<Row> {
  header: string;
  priority?: number;
  pinned?: "left" | "right";
  width?: number;
  minWidth?: number;
  alwaysVisible?: boolean;
  align?: "end";
  headerHidden?: boolean;
  firstSort?: "asc" | "desc";
  control?: boolean;
  rich?: boolean;
  cell?: (row: Row) => ReactNode;
  editor?: DataTableColumnEditor<Row>;
}

export interface DataTablePageSizeOption {
  value: number;
  label: string;
}

export interface DataTableWindow {
  start: number;
  end: number;
  rowIds: RowId[];
}

export interface DataTableBulkActionTarget {
  ids: RowId[] | null;
  filter: FilterModel;
  sort: SortState;
  count: number;
}

// command-exempt: bulk actions are supplied by the Data Table owner, not menu entries
export interface DataTableBulkAction {
  id: string;
  label: string;
  isDestructive?: boolean;
  onAction: (target: DataTableBulkActionTarget) => void;
}

export interface DataTableHandle {
  focusRow: (rowId: RowId) => boolean;
  showRow: (rowId: RowId) => boolean;
}

export interface DataTableProps<Row> {
  tableId: string;
  label: string;
  columns: readonly DataTableColumnDef<Row>[];
  rows: readonly Row[];
  getRowId: (row: Row) => RowId;
  locale?: string;
  className?: string;
  look?: "boxed" | "plain";
  toolbar?: boolean;
  columnControls?: boolean;
  rowHeight?: number;
  headerHeight?: number;
  header?: boolean;
  fitColumns?: boolean;
  actionsColumn?: boolean;
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  handleRef?: Ref<DataTableHandle>;
  selectable?: boolean;
  readOnly?: boolean;
  bulkActions?: readonly DataTableBulkAction[];
  pageSize?: number;
  pageSizeLabel?: string;
  pageSizeOptions?: readonly DataTablePageSizeOption[];
  onPageSizeChange?: (pageSize: number) => void;
  rowActions?: (row: Row) => ItemAction[];
  rowActionsLabel?: (row: Row) => string;
  onExport?: (csv: string) => void;
  onSelectionChange?: (ids: readonly RowId[]) => void;
  manual?: boolean;
  rowCount?: number;
  onRangeChange?: (range: { start: number; end: number }) => void;
  onWindowChange?: (window: DataTableWindow) => void;
  getParentId?: (row: Row) => RowId | null | undefined;
  groupBy?: string;
  aggregations?: readonly AggregationSpec[];
  hasChildren?: (row: Row) => boolean;
  onExpand?: (id: RowId) => void;
  onRowAction?: (row: Row) => void;
  onCellEdit?: (change: DataTableCellEdit<Row>) => void | Promise<void>;
  showMore?: { label: string; onPress: () => void };
  typeahead?: boolean;
}
