import { type ReactNode, type Ref, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ItemAction } from "@/components/ui";
import { useItemCommands } from "@/hooks/useItemCommands";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef, DataTableHandle } from "@/components/ui/data-table/types";
import { gallerySortFromState, gallerySortState, type GallerySort } from "@/features/gallery";
import type { RowId, SortState } from "@/features/data-table";

const FIRST_SORT: Record<string, "asc" | "desc"> = {
  title: "asc",
  book: "asc",
  status: "asc",
  date: "desc",
  words: "desc",
  slides: "desc",
  nodes: "desc",
  edges: "desc",
  size: "desc",
};

interface GalleryTableProps<Row, S extends GallerySort> {
  tableId: string;
  label: string;
  columns: readonly DataTableColumnDef<Row>[];
  narrowColumns: readonly DataTableColumnDef<Row>[];
  minWidths?: Readonly<Record<string, number>>;
  rows: readonly Row[];
  getRowId: (row: Row) => RowId;
  rowHeight: number;
  sort: S;
  sorts: readonly S[];
  onSortChange: (sort: S) => void;
  onOpen: (row: Row) => void;
  rowActions?: (row: Row) => ItemAction[];
  rowActionsLabel?: (row: Row) => string;
  actionsColumn?: boolean;
  handleRef?: Ref<DataTableHandle>;
  className?: string;
}

interface FocusedRowCommandsProps<Row> {
  rows: readonly Row[];
  getRowId: (row: Row) => RowId;
  rowActions?: (row: Row) => ItemAction[];
  children: ReactNode;
}

function FocusedRowCommands<Row>({
  rows,
  getRowId,
  rowActions,
  children,
}: FocusedRowCommandsProps<Row>) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const focusedRow = rows.find((row) => String(getRowId(row)) === focusedId);
  const actions =
    focusedRow !== undefined && rowActions !== undefined ? rowActions(focusedRow) : [];
  useItemCommands(wrapperRef, actions);
  return (
    <div
      ref={wrapperRef}
      onFocusCapture={(event) => {
        const target = event.target as HTMLElement;
        if (!event.currentTarget.contains(target)) return;
        const row = target.closest<HTMLElement>('[role="row"][data-row-id]');
        setFocusedId(row?.dataset.rowId ?? null);
      }}
    >
      {children}
    </div>
  );
}

const NO_MIN_WIDTHS: Readonly<Record<string, number>> = {};
const TITLE_MIN_WIDTH = 160;
const COLUMN_MIN_WIDTH = 64;
const NARROW_WIDTH = 700;
const SIDE_BLEED = 24;
const NARROW_ROW_HEIGHT = 64;
const NARROW_ACTIONS_WIDTH = 44;

function withFirstSort<Row>(
  columns: readonly DataTableColumnDef<Row>[]
): DataTableColumnDef<Row>[] {
  return columns.map((column) => {
    const firstSort = FIRST_SORT[column.id];
    return firstSort === undefined ? column : { ...column, firstSort };
  });
}

function fitNarrowColumns<Row>(
  columns: readonly DataTableColumnDef<Row>[],
  measured: number,
  actionsWidth: number
): DataTableColumnDef<Row>[] {
  const fixed = columns.reduce(
    (sum, column) => (column.id === "title" ? sum : sum + (column.width ?? 0)),
    0
  );
  return columns.map((column) => {
    if (column.id === "title") {
      const titleWidth = measured - fixed - actionsWidth;
      return { ...column, width: (titleWidth / measured) * 100 };
    }
    return { ...column, width: ((column.width ?? 0) / measured) * 100 };
  });
}

export function fitWideColumns<Row>(
  columns: readonly DataTableColumnDef<Row>[],
  measured: number,
  minWidths: Readonly<Record<string, number>>
): DataTableColumnDef<Row>[] {
  if (measured === 0) return [...columns];
  const percents = columns.map((column) =>
    Math.max(column.width ?? 0, ((minWidths[column.id] ?? 0) / measured) * 100)
  );
  const added = percents.reduce(
    (sum, percent, index) => sum + percent - (columns[index]?.width ?? 0),
    0
  );
  return columns.map((column, index) => ({
    ...column,
    width: (percents[index] ?? 0) - (column.id === "title" ? added : 0),
  }));
}

function withColumnLimits<Row>(
  columns: readonly DataTableColumnDef<Row>[]
): DataTableColumnDef<Row>[] {
  return columns.map((column) =>
    column.id === "title"
      ? { ...column, minWidth: TITLE_MIN_WIDTH, alwaysVisible: true }
      : { ...column, minWidth: COLUMN_MIN_WIDTH }
  );
}

export function preloadGalleryTable(): void {
  void import("@/components/ui/data-table/DataTableGrid");
}

export function GalleryTable<Row, S extends GallerySort>({
  tableId,
  label,
  columns,
  narrowColumns,
  minWidths = NO_MIN_WIDTHS,
  rows,
  getRowId,
  rowHeight,
  sort,
  sorts,
  onSortChange,
  onOpen,
  rowActions,
  rowActionsLabel,
  actionsColumn,
  handleRef,
  className,
}: GalleryTableProps<Row, S>) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState(0);
  useLayoutEffect(() => {
    const element = wrapperRef.current;
    if (element === null) return;
    const measure = () => setMeasuredWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const narrow = measuredWidth > 0 && measuredWidth - SIDE_BLEED < NARROW_WIDTH;
  const hasActions = actionsColumn !== false && rowActions !== undefined;
  const tableColumns = useMemo(
    () =>
      narrow
        ? fitNarrowColumns(
            withFirstSort(narrowColumns),
            measuredWidth,
            hasActions ? NARROW_ACTIONS_WIDTH : 0
          )
        : withColumnLimits(withFirstSort(fitWideColumns(columns, measuredWidth, minWidths))),
    [narrow, narrowColumns, columns, minWidths, measuredWidth, hasActions]
  );
  const sortState = useMemo(() => gallerySortState(sort), [sort]);
  const handleSortChange = (state: SortState) => {
    const next = gallerySortFromState(state, sorts);
    if (next !== undefined) onSortChange(next);
  };
  return (
    <div ref={wrapperRef} className={`-mx-3 ${className ?? ""}`}>
      <FocusedRowCommands rows={rows} getRowId={getRowId} rowActions={rowActions}>
        <DataTable
          tableId={tableId}
          label={label}
          columns={tableColumns}
          rows={rows}
          getRowId={getRowId}
          look="plain"
          toolbar={false}
          columnControls={!narrow}
          fitColumns
          header={!narrow}
          headerHeight={36}
          typeahead={false}
          rowHeight={narrow ? NARROW_ROW_HEIGHT : rowHeight}
          sort={sortState}
          onSortChange={handleSortChange}
          onRowAction={onOpen}
          rowActions={rowActions}
          rowActionsLabel={rowActionsLabel}
          actionsColumn={actionsColumn}
          handleRef={handleRef}
        />
      </FocusedRowCommands>
    </div>
  );
}
