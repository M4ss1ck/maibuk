import type { ReactNode } from "react";
import type { DataTableColumn, RowId } from "@/features/data-table";

export interface DataTableColumnDef<Row> extends DataTableColumn<Row> {
  header: string;
  priority?: number;
  width?: number;
  cell?: (row: Row) => ReactNode;
}

export interface DataTableProps<Row> {
  tableId: string;
  label: string;
  columns: readonly DataTableColumnDef<Row>[];
  rows: readonly Row[];
  getRowId: (row: Row) => RowId;
  locale?: string;
  className?: string;
}
