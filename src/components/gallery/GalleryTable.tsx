import { type Ref, useMemo } from "react";
import type { ItemAction } from "@/components/ui";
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
  actionsColumn?: boolean;
  handleRef?: Ref<DataTableHandle>;
  className?: string;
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
        actionsColumn={actionsColumn}
        handleRef={handleRef}
      />
    </div>
  );
}
