import { useEffect, useRef } from "react";
import { cellValue, formatCell, normalizeSearchText } from "@/features/data-table";
import type { FormatContext } from "@/features/data-table";
import type { DataTableColumnDef } from "./types";

const TYPEAHEAD_RESET_MS = 800;

export interface TypeaheadKeyEvent {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

interface UseTypeaheadOptions<Row> {
  rows: readonly Row[];
  currentRowIndex: number;
  column: DataTableColumnDef<Row> | undefined;
  formatContext: FormatContext;
  onMatch: (rowIndex: number) => void;
}

function searchText<Row>(
  column: DataTableColumnDef<Row>,
  row: Row,
  formatContext: FormatContext
): string {
  const value = cellValue(column, row);
  if (column.cell !== undefined) return value === null || value === undefined ? "" : String(value);
  return formatCell(column, value, formatContext);
}

export function useTypeahead<Row>({
  rows,
  currentRowIndex,
  column,
  formatContext,
  onMatch,
}: UseTypeaheadOptions<Row>): (event: TypeaheadKeyEvent) => boolean {
  const bufferRef = useRef("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    []
  );

  return (event) => {
    const { key, altKey = false, ctrlKey = false, metaKey = false } = event;
    if (key.length !== 1 || altKey || ctrlKey || metaKey) return false;
    if (column === undefined || column.value === undefined) return false;
    if (currentRowIndex <= 0 || rows.length === 0) return false;
    if (key === " " && bufferRef.current === "") return false;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    if (bufferRef.current.length > 0 && [...bufferRef.current].every((char) => char === key)) {
      bufferRef.current = key;
    } else {
      bufferRef.current += key;
    }
    timerRef.current = setTimeout(() => {
      bufferRef.current = "";
      timerRef.current = null;
    }, TYPEAHEAD_RESET_MS);
    const prefix = normalizeSearchText(bufferRef.current);
    const startIndex = currentRowIndex - 1;
    for (let offset = 1; offset <= rows.length; offset += 1) {
      const rowIndex = (startIndex + offset) % rows.length;
      const row = rows[rowIndex];
      if (row === undefined) continue;
      if (normalizeSearchText(searchText(column, row, formatContext)).startsWith(prefix)) {
        onMatch(rowIndex + 1);
        return true;
      }
    }
    return true;
  };
}
