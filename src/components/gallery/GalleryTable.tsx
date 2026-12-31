import { type ReactNode, type Ref, useMemo, useRef, useState } from "react";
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
        const row = (event.target as HTMLElement).closest<HTMLElement>('[role="row"][data-row-id]');
        if (row !== null && row.dataset.rowId !== undefined) setFocusedId(row.dataset.rowId);
      }}
    >
      {children}
    </div>
  );
}

export function preloadGalleryTable(): void {
  void import("@/components/ui/data-table/DataTableGrid");
}

export function GalleryTable<Row, S extends GallerySort>({
  tableId,
  label,
  columns,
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
  const sortColumns = useMemo(
    () =>
      columns.map((column) => {
        const firstSort = FIRST_SORT[column.id];
        return firstSort === undefined ? column : { ...column, firstSort };
      }),
    [columns]
  );
  const sortState = useMemo(() => gallerySortState(sort), [sort]);
  const handleSortChange = (state: SortState) => {
    const next = gallerySortFromState(state, sorts);
    if (next !== undefined) onSortChange(next);
  };
  return (
    <div className={`-mx-3 ${className ?? ""}`}>
      <FocusedRowCommands rows={rows} getRowId={getRowId} rowActions={rowActions}>
        <DataTable
          tableId={tableId}
          label={label}
          columns={sortColumns}
          rows={rows}
          getRowId={getRowId}
          look="plain"
          toolbar={false}
          columnControls={false}
          fitColumns
          headerHeight={36}
          typeahead={false}
          rowHeight={rowHeight}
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
