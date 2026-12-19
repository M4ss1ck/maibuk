import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useFocusRing, useKeyboard } from "react-aria";
import { useTranslation } from "react-i18next";
import {
  cellValue,
  formatCell,
  resolveTableView,
  useDataTableViewStore,
} from "@/features/data-table";
import type { FormatContext } from "@/features/data-table";
import type { DataTableColumnDef, DataTableProps } from "./types";

const DEFAULT_COLUMN_WIDTH = 160;
const ROW_HEIGHTS = { compact: 32, comfortable: 44 } as const;
const OVERSCAN = 5;

interface CellPosition {
  rowIndex: number;
  columnIndex: number;
}

function resolveColumns<Row>(
  columns: readonly DataTableColumnDef<Row>[],
  columnOrder: readonly string[],
  hiddenColumns: readonly string[]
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
  const hidden = new Set(hiddenColumns);
  return ordered.filter((column) => !hidden.has(column.id));
}

function columnWidth<Row>(column: DataTableColumnDef<Row>, widths: Record<string, number>): number {
  return widths[column.id] ?? column.width ?? DEFAULT_COLUMN_WIDTH;
}

interface GridCellProps {
  rowIndex: number;
  columnIndex: number;
  focused: boolean;
  width: number;
  rowHeight: number;
  children: ReactNode;
  onFocusCell: (rowIndex: number, columnIndex: number) => void;
}

function GridCell({
  rowIndex,
  columnIndex,
  focused,
  width,
  rowHeight,
  children,
  onFocusCell,
}: GridCellProps) {
  const { isFocusVisible, focusProps } = useFocusRing();
  const style: CSSProperties = { width, height: rowHeight };
  return (
    // biome-ignore lint/a11y/useSemanticElements: the grid is virtualized, so cells are positioned divs.
    <div
      role="gridcell"
      data-row-index={rowIndex}
      data-col-index={columnIndex}
      tabIndex={focused ? 0 : -1}
      {...focusProps}
      onFocus={(event) => {
        focusProps.onFocus?.(event);
        onFocusCell(rowIndex, columnIndex);
      }}
      className={`flex shrink-0 items-center overflow-hidden whitespace-nowrap px-2 text-sm text-foreground outline-none ${
        isFocusVisible ? "ring-2 ring-inset ring-primary" : ""
      }`}
      style={style}
    >
      <span className="truncate">{children}</span>
    </div>
  );
}

export default function DataTableGrid<Row>({
  tableId,
  label,
  columns,
  rows,
  getRowId,
  locale: localeProp,
  className,
}: DataTableProps<Row>) {
  const { t, i18n } = useTranslation();
  const locale = localeProp ?? i18n.language;

  const views = useDataTableViewStore((state) => state.views);
  const view = useMemo(() => resolveTableView(views, tableId), [views, tableId]);
  const visibleColumns = useMemo(
    () => resolveColumns(columns, view.columnOrder, view.hiddenColumns),
    [columns, view.columnOrder, view.hiddenColumns]
  );
  const rowHeight = ROW_HEIGHTS[view.density];
  const totalWidth = visibleColumns.reduce(
    (sum, column) => sum + columnWidth(column, view.columnWidths),
    0
  );

  const [focusedCell, setFocusedCell] = useState<CellPosition>({ rowIndex: 0, columnIndex: 0 });
  const pendingFocusRef = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const rowCount = rows.length;
  const columnCount = visibleColumns.length;
  const focusedRowIndex = rowCount === 0 ? null : Math.min(focusedCell.rowIndex, rowCount - 1);

  const rangeExtractor = useCallback(
    (range: Parameters<typeof defaultRangeExtractor>[0]) => {
      const indexes = defaultRangeExtractor(range);
      if (focusedRowIndex === null || indexes.includes(focusedRowIndex)) return indexes;
      return [...indexes, focusedRowIndex].sort((a, b) => a - b);
    },
    [focusedRowIndex]
  );
  const estimateSize = useCallback(() => rowHeight, [rowHeight]);

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize,
    overscan: OVERSCAN,
    rangeExtractor,
  });

  const previousRowHeightRef = useRef(rowHeight);
  useLayoutEffect(() => {
    if (previousRowHeightRef.current === rowHeight) return;
    previousRowHeightRef.current = rowHeight;
    virtualizer.measure();
  }, [rowHeight, virtualizer]);

  const cellSelector = useCallback(
    (rowIndex: number, columnIndex: number) =>
      `[role="gridcell"][data-row-index="${rowIndex}"][data-col-index="${columnIndex}"]`,
    []
  );

  const virtualItems = virtualizer.getVirtualItems();
  const virtualStart = virtualItems[0]?.index ?? -1;
  const virtualEnd = virtualItems[virtualItems.length - 1]?.index ?? -1;

  useLayoutEffect(() => {
    if (!pendingFocusRef.current) return;
    const element = gridRef.current?.querySelector<HTMLElement>(
      cellSelector(focusedCell.rowIndex, focusedCell.columnIndex)
    );
    if (!element) return;
    pendingFocusRef.current = false;
    element.focus();
  }, [focusedCell, virtualStart, virtualEnd, cellSelector]);

  const moveFocus = (rowIndex: number, columnIndex: number): boolean => {
    if (rowCount === 0 || columnCount === 0) return false;
    const next: CellPosition = {
      rowIndex: Math.min(Math.max(rowIndex, 0), rowCount - 1),
      columnIndex: Math.min(Math.max(columnIndex, 0), columnCount - 1),
    };
    if (next.rowIndex === focusedCell.rowIndex && next.columnIndex === focusedCell.columnIndex) {
      return false;
    }
    const rendered = virtualizer.getVirtualItems().some((item) => item.index === next.rowIndex);
    if (!rendered) virtualizer.scrollToIndex(next.rowIndex, { align: "auto" });
    pendingFocusRef.current = true;
    setFocusedCell(next);
    return true;
  };

  const pageRowCount = (): number => {
    const height = scrollRef.current?.clientHeight ?? rowHeight;
    return Math.max(1, Math.floor(height / rowHeight));
  };

  const { keyboardProps } = useKeyboard({
    onKeyDown: (event) => {
      if (rowCount === 0 || columnCount === 0) {
        event.continuePropagation();
        return;
      }
      const { key } = event;
      if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown") {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
          event.continuePropagation();
          return;
        }
        let { rowIndex, columnIndex } = focusedCell;
        if (key === "ArrowLeft") columnIndex -= 1;
        if (key === "ArrowRight") columnIndex += 1;
        if (key === "ArrowUp") rowIndex -= 1;
        if (key === "ArrowDown") rowIndex += 1;
        if (!moveFocus(rowIndex, columnIndex)) {
          event.continuePropagation();
          return;
        }
        event.preventDefault();
        return;
      }
      if (key === "Home" || key === "End") {
        if (event.altKey || event.shiftKey) {
          event.continuePropagation();
          return;
        }
        const toGridEdge = event.ctrlKey || event.metaKey;
        const rowIndex = toGridEdge ? (key === "Home" ? 0 : rowCount - 1) : focusedCell.rowIndex;
        const columnIndex = key === "Home" ? 0 : columnCount - 1;
        event.preventDefault();
        moveFocus(rowIndex, columnIndex);
        return;
      }
      if (key === "PageUp" || key === "PageDown") {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
          event.continuePropagation();
          return;
        }
        const delta = pageRowCount();
        const rowIndex =
          key === "PageDown" ? focusedCell.rowIndex + delta : focusedCell.rowIndex - delta;
        event.preventDefault();
        moveFocus(rowIndex, focusedCell.columnIndex);
        return;
      }
      event.continuePropagation();
    },
  });

  const formatContext: FormatContext = {
    locale,
    now: Date.now(),
    labels: { true: t("common.yes"), false: t("common.no") },
  };

  const handleCellFocus = (rowIndex: number, columnIndex: number) => {
    setFocusedCell((current) =>
      current.rowIndex === rowIndex && current.columnIndex === columnIndex
        ? current
        : { rowIndex, columnIndex }
    );
  };

  const activeColumnIndex =
    columnCount === 0 ? 0 : Math.min(focusedCell.columnIndex, columnCount - 1);

  return (
    // biome-ignore lint/a11y/useSemanticElements: the grid is virtualized and uses div markup.
    <div
      ref={gridRef}
      role="grid"
      aria-label={label}
      aria-rowcount={rowCount + 1}
      aria-colcount={columnCount}
      className={`rounded-lg border border-border bg-card text-sm text-foreground ${className ?? ""}`}
      {...keyboardProps}
    >
      <div ref={scrollRef} className="max-h-[60vh] overflow-auto">
        {/* biome-ignore lint/a11y/useSemanticElements: the grid is virtualized and uses div markup. */}
        {/* biome-ignore lint/a11y/useFocusableInteractive: grid cells take focus, not the row. */}
        <div
          role="row"
          aria-rowindex={1}
          className="sticky top-0 z-10 flex border-b border-border bg-card"
          style={{ height: rowHeight, minWidth: totalWidth }}
        >
          {visibleColumns.map((column) => (
            // biome-ignore lint/a11y/useSemanticElements: the grid is virtualized and uses div markup.
            // biome-ignore lint/a11y/useFocusableInteractive: grid cells take focus, not the column header.
            <div
              key={column.id}
              role="columnheader"
              className="flex shrink-0 items-center overflow-hidden whitespace-nowrap px-2 text-left text-xs font-medium text-muted-foreground"
              style={{ width: columnWidth(column, view.columnWidths) }}
            >
              <span className="truncate">{column.header}</span>
            </div>
          ))}
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: the grid body is a virtualized positioned div. */}
        <div
          role="rowgroup"
          style={{
            position: "relative",
            height: virtualizer.getTotalSize(),
            minWidth: totalWidth,
          }}
        >
          {virtualItems.map((virtualItem) => {
            const row = rows[virtualItem.index];
            if (row === undefined) return null;
            const rowIndex = virtualItem.index;
            return (
              // biome-ignore lint/a11y/useSemanticElements: virtualized rows are absolutely positioned divs.
              // biome-ignore lint/a11y/useFocusableInteractive: grid cells take focus, not the row.
              <div
                key={getRowId(row)}
                role="row"
                aria-rowindex={rowIndex + 2}
                className="absolute top-0 left-0 flex w-full border-b border-border"
                style={{
                  height: rowHeight,
                  transform: `translateY(${virtualItem.start}px)`,
                }}
              >
                {visibleColumns.map((column, columnIndex) => (
                  <GridCell
                    key={column.id}
                    rowIndex={rowIndex}
                    columnIndex={columnIndex}
                    focused={focusedCell.rowIndex === rowIndex && activeColumnIndex === columnIndex}
                    width={columnWidth(column, view.columnWidths)}
                    rowHeight={rowHeight}
                    onFocusCell={handleCellFocus}
                  >
                    {column.cell
                      ? column.cell(row)
                      : formatCell(column, cellValue(column, row), formatContext)}
                  </GridCell>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
