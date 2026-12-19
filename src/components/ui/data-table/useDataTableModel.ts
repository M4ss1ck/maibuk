import {
  type Column,
  type ColumnDef,
  type ColumnPinningState,
  type ColumnVisibilityState,
  type RowData,
  type SortingState,
  type TableOptions,
  type ReactTable,
  columnOrderingFeature,
  columnPinningFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { useMemo } from "react";
import { type TableView, canSort, cellValue, sortRows } from "@/features/data-table";
import type { DataTableColumnDef } from "./types";

export interface DataTableModelInput<Row> {
  columns: readonly DataTableColumnDef<Row>[];
  rows: readonly Row[];
  getRowId: (row: Row) => string;
  locale: string;
  view: TableView;
  manualSorting?: boolean;
}

export interface DataTableModelColumn<Row> {
  column: DataTableColumnDef<Row>;
  side: "left" | "center" | "right";
  width: number;
}

type ModelTableRow<Row> = Row & RowData;

export interface DataTableModel<Row> {
  table: ReactTable<Features, ModelTableRow<Row>>;
  rows: Row[];
  columns: Array<DataTableModelColumn<Row>>;
}

const DEFAULT_COLUMN_WIDTH = 160;

const features = tableFeatures({
  columnOrderingFeature,
  columnPinningFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  rowSortingFeature,
});

type Features = typeof features;

export function orderColumns<Row>(
  columns: readonly DataTableColumnDef<Row>[],
  columnOrder: readonly string[]
): DataTableColumnDef<Row>[] {
  const remaining = new Map(columns.map((column) => [column.id, column]));
  const ordered: DataTableColumnDef<Row>[] = [];
  for (const id of columnOrder) {
    const column = remaining.get(id);
    if (column === undefined) continue;
    ordered.push(column);
    remaining.delete(id);
  }
  for (const column of columns) {
    if (remaining.delete(column.id)) ordered.push(column);
  }
  return ordered;
}

export function useDataTableModel<Row>(input: DataTableModelInput<Row>): DataTableModel<Row> {
  const { columns, rows, getRowId, locale, view, manualSorting = false } = input;
  const { sort, columnOrder, hiddenColumns, pinnedColumns, columnWidths } = view;

  const orderedVisibleColumns = useMemo(() => {
    const hidden = new Set(hiddenColumns);
    return orderColumns(columns, columnOrder).filter((column) => !hidden.has(column.id));
  }, [columns, columnOrder, hiddenColumns]);

  const effectivePinnedColumns = useMemo(() => {
    const hasLeftPin = Object.values(pinnedColumns).includes("left");
    const firstColumn = orderedVisibleColumns[0];
    if (hasLeftPin || firstColumn === undefined) return pinnedColumns;
    if (pinnedColumns[firstColumn.id] !== undefined) return pinnedColumns;
    return { ...pinnedColumns, [firstColumn.id]: "left" as const };
  }, [orderedVisibleColumns, pinnedColumns]);

  const sorting = useMemo<SortingState>(
    () => sort.map((entry) => ({ id: entry.columnId, desc: entry.direction === "desc" })),
    [sort]
  );

  const columnVisibility = useMemo<ColumnVisibilityState>(
    () => Object.fromEntries(hiddenColumns.map((id) => [id, false])),
    [hiddenColumns]
  );

  const columnPinning = useMemo<ColumnPinningState>(() => {
    const start: string[] = [];
    const end: string[] = [];
    for (const column of orderedVisibleColumns) {
      const side = effectivePinnedColumns[column.id];
      if (side === "left") start.push(column.id);
      else if (side === "right") end.push(column.id);
    }
    return { start, end };
  }, [orderedVisibleColumns, effectivePinnedColumns]);

  const sortedRows = useMemo(
    () => (manualSorting ? [...rows] : sortRows([...rows], [...columns], sort, locale)),
    [rows, columns, sort, locale, manualSorting]
  );

  const tableColumns = useMemo<Array<ColumnDef<Features, RowData>>>(
    () =>
      columns.map((column) => ({
        id: column.id,
        header: column.header,
        accessorFn: (row) => cellValue(column, row as Row),
        enableSorting: canSort(column),
        size: column.width ?? DEFAULT_COLUMN_WIDTH,
        minSize: 0,
      })),
    [columns]
  );

  const tableOptions = useMemo<TableOptions<Features, RowData>>(
    () => ({
      features,
      columns: tableColumns,
      data: sortedRows as ReadonlyArray<RowData>,
      manualSorting: true,
      getRowId: (row) => getRowId(row as Row),
      state: {
        sorting,
        columnOrder,
        columnVisibility,
        columnPinning,
        columnSizing: columnWidths,
      },
    }),
    [
      tableColumns,
      sortedRows,
      getRowId,
      sorting,
      columnOrder,
      columnVisibility,
      columnPinning,
      columnWidths,
    ]
  );

  const table = useTable(tableOptions);

  const modelColumns = useMemo<Array<DataTableModelColumn<Row>>>(() => {
    const defsById = new Map(columns.map((column) => [column.id, column]));
    const resolve = (
      tableColumns: Array<Column<Features, RowData>>,
      side: DataTableModelColumn<Row>["side"]
    ): Array<DataTableModelColumn<Row>> => {
      const result: Array<DataTableModelColumn<Row>> = [];
      for (const column of tableColumns) {
        const definition = defsById.get(column.id);
        if (definition === undefined) continue;
        result.push({ column: definition, side, width: column.getSize() });
      }
      return result;
    };
    return [
      ...resolve(table.getStartVisibleLeafColumns(), "left"),
      ...resolve(table.getCenterVisibleLeafColumns(), "center"),
      ...resolve(table.getEndVisibleLeafColumns(), "right"),
    ];
  }, [table, columns]);

  const modelRows = useMemo(
    () => table.getRowModel().rows.map((row) => row.original as Row),
    [table]
  );

  return {
    table: table as unknown as ReactTable<Features, ModelTableRow<Row>>,
    rows: modelRows,
    columns: modelColumns,
  };
}
