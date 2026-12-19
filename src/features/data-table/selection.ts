import { filterRows } from "@/features/data-table/filter";
import type { DataTableColumn, FilterModel, RowId } from "@/features/data-table/types";

export type Selection =
  | { kind: "ids"; ids: RowId[] }
  | { kind: "all-matching"; filter: FilterModel; excluded: RowId[] };

export function emptySelection(): Selection {
  return { kind: "ids", ids: [] };
}

export function toggleRow(selection: Selection, id: RowId): Selection {
  if (selection.kind === "ids") {
    return {
      kind: "ids",
      ids: selection.ids.includes(id)
        ? selection.ids.filter((entry) => entry !== id)
        : [...selection.ids, id],
    };
  }
  return {
    kind: "all-matching",
    filter: selection.filter,
    excluded: selection.excluded.includes(id)
      ? selection.excluded.filter((entry) => entry !== id)
      : [...selection.excluded, id],
  };
}

export function selectPage(selection: Selection, pageIds: RowId[]): Selection {
  if (selection.kind === "ids") {
    const ids = [...selection.ids];
    const seen = new Set(ids);
    for (const id of pageIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    return { kind: "ids", ids };
  }
  const page = new Set(pageIds);
  return {
    kind: "all-matching",
    filter: selection.filter,
    excluded: selection.excluded.filter((entry) => !page.has(entry)),
  };
}

export function clearSelection(): Selection {
  return emptySelection();
}

export function selectAllMatching(filter: FilterModel): Selection {
  return { kind: "all-matching", filter, excluded: [] };
}

export function reconcileSelection(
  selection: Selection,
  liveRowIds: Iterable<RowId>,
  keepIds?: Iterable<RowId>
): Selection {
  const keep = new Set(liveRowIds);
  if (keepIds !== undefined) {
    for (const id of keepIds) keep.add(id);
  }
  if (selection.kind === "ids") {
    const ids = selection.ids.filter((id) => keep.has(id));
    if (ids.length === selection.ids.length) return selection;
    return { kind: "ids", ids };
  }
  const excluded = selection.excluded.filter((id) => keep.has(id));
  if (excluded.length === selection.excluded.length) return selection;
  return { kind: "all-matching", filter: selection.filter, excluded };
}

export function resolveSelectedIds<Row>(
  selection: Selection,
  rows: Row[],
  columns: DataTableColumn<Row>[],
  getRowId: (row: Row) => RowId
): RowId[] {
  if (selection.kind === "ids") {
    const selected = new Set(selection.ids);
    return rows.map(getRowId).filter((id) => selected.has(id));
  }
  const excluded = new Set(selection.excluded);
  return filterRows(rows, columns, selection.filter)
    .map(getRowId)
    .filter((id) => !excluded.has(id));
}

export function selectedCount<Row>(
  selection: Selection,
  rows: Row[],
  columns: DataTableColumn<Row>[],
  getRowId: (row: Row) => RowId
): number {
  return resolveSelectedIds(selection, rows, columns, getRowId).length;
}
