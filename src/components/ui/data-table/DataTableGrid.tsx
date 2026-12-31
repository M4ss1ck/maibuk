import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  CSSProperties,
  FocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
} from "react";
import { useFocusRing, useKeyboard } from "react-aria";
import { useTranslation } from "react-i18next";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
} from "lucide-react";
import { Checkbox, ItemActionsPopover } from "@/components/ui";
import type { ItemAction } from "@/components/ui";
import { toast } from "@/components/ui/Toast";
import { useItemContextMenu } from "@/hooks";
import { useItemCommands } from "@/hooks/useItemCommands";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";
import {
  buildGroups,
  buildTree,
  canSort,
  cellValue,
  clearSelection,
  emptyFilterModel,
  emptySelection,
  exportCsvAsync,
  filterRows,
  flattenGroups,
  flattenTree,
  formatCell,
  reconcileSelection,
  resolveHierarchy,
  resolveSelectedIds,
  resolveTableView,
  saveCsvFile,
  selectAllMatching,
  selectPage,
  serializeFilterModel,
  toggleRow,
  useDataTableViewStore,
} from "@/features/data-table";
import type {
  FormatContext,
  RowId,
  Selection,
  SortDirection,
  SortState,
} from "@/features/data-table";
import { DataTableBulkBar } from "./DataTableBulkBar";
import { DataTableCellEditor } from "./DataTableCellEditor";
import { DataTablePager } from "./DataTablePager";
import { DataTableRowMenu, ROW_ACTIONS_COLUMN_WIDTH } from "./DataTableRowMenu";
import { DataTableToolbar } from "./DataTableToolbar";
import type {
  DataTableBulkAction,
  DataTableCellEdit,
  DataTableColumnDef,
  DataTableProps,
} from "./types";
import { useDataTableMaxHeight } from "./useDataTableMaxHeight";
import { useResponsiveColumns } from "./useResponsiveColumns";
import { useColumnResize, COLUMN_WIDTH_STEP, MIN_COLUMN_WIDTH } from "./useColumnResize";
import {
  type DataTableModelColumn,
  DEFAULT_COLUMN_WIDTH,
  orderColumns,
  useDataTableModel,
} from "./useDataTableModel";
import { useTypeahead } from "./useTypeahead";

const ROW_HEIGHTS = { compact: 32, comfortable: 44 } as const;
const OVERSCAN = 5;
const SELECTION_COLUMN_ID = "__data_table_selection__";
const SELECTION_COLUMN_WIDTH = 44;
const CONTROL_REDIRECT_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Escape",
]);

interface StretchableColumn {
  column: { id: string };
  width: number;
}

function stretchColumns<T extends StretchableColumn>(
  columns: readonly T[],
  scrollerWidth: number,
  fixedWidth: number,
  viewWidths: Readonly<Record<string, number>>
): T[] {
  const totalWidth = columns.reduce((sum, entry) => sum + entry.width, 0) + fixedWidth;
  if (scrollerWidth <= totalWidth) return [...columns];
  const dataColumns = columns.filter((entry) => entry.column.id !== SELECTION_COLUMN_ID);
  if (dataColumns.length === 0) return [...columns];
  const unstoredColumns = dataColumns.filter(
    (entry) => !Object.hasOwn(viewWidths, entry.column.id)
  );
  const stretchableColumns = unstoredColumns.length > 0 ? unstoredColumns : dataColumns;
  const stretchableWidth = stretchableColumns.reduce((sum, entry) => sum + entry.width, 0);
  if (stretchableWidth <= 0) return [...columns];
  const targetWidth = stretchableWidth + (scrollerWidth - totalWidth);
  const stretchedWidths = new Map<string, number>();
  let cumulative = 0;
  let previousEnd = 0;
  stretchableColumns.forEach((entry, index) => {
    cumulative += entry.width;
    const end =
      index === stretchableColumns.length - 1
        ? targetWidth
        : Math.round((cumulative / stretchableWidth) * targetWidth);
    stretchedWidths.set(entry.column.id, end - previousEnd);
    previousEnd = end;
  });
  return columns.map((entry) => {
    const width = stretchedWidths.get(entry.column.id);
    return width === undefined ? entry : { ...entry, width };
  });
}

export const FIT_FALLBACK_WIDTH = 1000;
const FIT_ACTIONS_MIN_WIDTH = 44;

export function fitPercentWidths(
  percents: readonly number[],
  available: number,
  hasActions: boolean
): { widths: number[]; actionsWidth: number } {
  const widths = percents.map((percent) => Math.round((available * percent) / 100));
  if (!hasActions) {
    const last = widths.length - 1;
    if (last >= 0) {
      const othersWidth = widths.slice(0, last).reduce((sum, width) => sum + width, 0);
      widths[last] = available - othersWidth;
    }
    return { widths, actionsWidth: 0 };
  }
  let actionsWidth = available - widths.reduce((sum, width) => sum + width, 0);
  if (actionsWidth < FIT_ACTIONS_MIN_WIDTH) {
    const shortfall = FIT_ACTIONS_MIN_WIDTH - actionsWidth;
    if (widths.length > 0) widths[0] = (widths[0] ?? 0) - shortfall;
    actionsWidth = FIT_ACTIONS_MIN_WIDTH;
  }
  return { widths, actionsWidth };
}

interface FitColumn {
  id: string;
  width?: number;
  minWidth?: number;
}

interface FitLayout {
  widths: number[];
  minWidths: number[];
  actionsWidth: number;
  dataWidth: number;
}

function roundToTotal(widths: readonly number[]): number[] {
  let cumulative = 0;
  let previousEnd = 0;
  return widths.map((width) => {
    cumulative += width;
    const end = Math.round(cumulative);
    const rounded = end - previousEnd;
    previousEnd = end;
    return rounded;
  });
}

export function fitColumnLayout({
  columns,
  visibleIds,
  storedPercents,
  available,
  hasActions,
}: {
  columns: readonly FitColumn[];
  visibleIds: readonly string[];
  storedPercents: Readonly<Record<string, number>>;
  available: number;
  hasActions: boolean;
}): FitLayout {
  const base = fitPercentWidths(
    columns.map((column) => column.width ?? DEFAULT_COLUMN_WIDTH),
    available,
    hasActions
  );
  const dataWidth = available - base.actionsWidth;
  const columnsById = new Map(columns.map((column, index) => [column.id, { column, index }]));
  const baseWidth = (id: string) => base.widths[columnsById.get(id)?.index ?? -1] ?? 0;
  const minWidths = visibleIds.map((id) =>
    Math.max(0, Math.min(columnsById.get(id)?.column.minWidth ?? MIN_COLUMN_WIDTH, baseWidth(id)))
  );
  const weights = visibleIds.map((id) => {
    const percent = storedPercents[id];
    return percent === undefined ? baseWidth(id) : (percent * dataWidth) / 100;
  });
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const scale = totalWeight > 0 ? dataWidth / totalWeight : 1;
  const scaled = weights.map((weight) => weight * scale);
  const excess = scaled.map((width, index) => width - (minWidths[index] ?? 0));
  const shortfall = excess.reduce((sum, value) => sum + Math.max(0, -value), 0);
  const spare = excess.reduce((sum, value) => sum + Math.max(0, value), 0);
  const kept = spare > 0 ? Math.max(0, 1 - shortfall / spare) : 1;
  const widths = scaled.map((width, index) => {
    const value = excess[index] ?? 0;
    return shortfall === 0 ? width : (minWidths[index] ?? 0) + Math.max(0, value) * kept;
  });
  return {
    widths: roundToTotal(widths),
    minWidths,
    actionsWidth: base.actionsWidth,
    dataWidth,
  };
}

function fitNeighborIndex(widths: readonly number[], index: number): number {
  return index + 1 < widths.length ? index + 1 : index - 1;
}

function maxFitWidth({ widths, minWidths }: FitLayout, index: number): number {
  const neighbor = fitNeighborIndex(widths, index);
  return (widths[index] ?? 0) + (widths[neighbor] ?? 0) - (minWidths[neighbor] ?? 0);
}

export function resizeFitColumn(layout: FitLayout, index: number, width: number): number[] {
  const neighbor = fitNeighborIndex(layout.widths, index);
  const current = layout.widths[index];
  const neighborWidth = layout.widths[neighbor];
  if (current === undefined || neighborWidth === undefined) return layout.widths;
  const minimum = layout.minWidths[index] ?? 0;
  const maximum = maxFitWidth(layout, index);
  if (maximum < minimum) return layout.widths;
  const next = Math.min(Math.max(Math.round(width), minimum), maximum);
  const widths = [...layout.widths];
  widths[index] = next;
  widths[neighbor] = neighborWidth + current - next;
  return widths;
}

interface CellPosition {
  rowIndex: number;
  columnIndex: number;
}

interface EditingCell<Row> {
  token: number;
  rowId: RowId;
  columnId: string;
  column: DataTableColumnDef<Row>;
  row: Row;
  value: unknown;
  error: string | null;
  pending: boolean;
  focusToken: number;
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  if (value === null || (typeof value !== "object" && typeof value !== "function")) return false;
  return typeof (value as { then?: unknown }).then === "function";
}

function padDatePart(value: number): string {
  return String(value).padStart(2, "0");
}

function dateDraftValue(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") return "";
  if (typeof raw === "string") {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
    if (match !== null) return match[1] ?? "";
  }
  const date = raw instanceof Date ? raw : new Date(String(raw));
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())}`;
}

function initialDraftValue<Row>(column: DataTableColumnDef<Row>, row: Row): unknown {
  const kind = column.editor?.kind;
  const raw = cellValue(column, row);
  if (kind === "switch") return Boolean(raw);
  if (kind === "date") return dateDraftValue(raw);
  if (raw === null || raw === undefined) return "";
  return String(raw);
}

type GridEntry<Row> =
  | { type: "row"; id: RowId; row: Row; groupKey?: string }
  | {
      type: "group";
      key: string;
      count: number;
      aggregates: Record<string, number | undefined>;
      expanded: boolean;
    };

function formatAggregate(formatter: Intl.NumberFormat, value: number | undefined): string {
  return value === undefined ? "" : formatter.format(value);
}

interface PinLayoutEntry {
  side: "left" | "right";
  offset: number;
}

function pinStyle(pin: PinLayoutEntry | undefined): CSSProperties | undefined {
  if (pin === undefined) return undefined;
  return pin.side === "left"
    ? { position: "sticky", left: pin.offset }
    : { position: "sticky", right: pin.offset };
}

interface CellCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}

function CellCheckbox({ checked, indeterminate = false, label, onChange }: CellCheckboxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (inputRef.current !== null) inputRef.current.tabIndex = -1;
  });
  return (
    <Checkbox
      checked={checked}
      indeterminate={indeterminate}
      label={label}
      onChange={onChange}
      inputRef={inputRef}
    />
  );
}

interface SelectionHeaderCellProps {
  focused: boolean;
  checked: boolean;
  indeterminate: boolean;
  label: string;
  width: number;
  rowHeight: number;
  pin?: PinLayoutEntry;
  plain?: boolean;
  onCheckedChange: (checked: boolean) => void;
  onFocusCell: (columnIndex: number) => void;
  registerRef: (node: HTMLElement | null) => void;
}

function SelectionHeaderCell({
  focused,
  checked,
  indeterminate,
  label,
  width,
  rowHeight,
  pin,
  plain = false,
  onCheckedChange,
  onFocusCell,
  registerRef,
}: SelectionHeaderCellProps) {
  const { isFocusVisible, focusProps } = useFocusRing();
  const style: CSSProperties = { width, height: rowHeight - 1, ...pinStyle(pin) };
  return (
    // biome-ignore lint/a11y/useSemanticElements: the grid is virtualized and uses div markup.
    <div
      role="columnheader"
      ref={registerRef}
      data-row-index={0}
      data-col-index={0}
      tabIndex={focused ? 0 : -1}
      {...focusProps}
      onFocus={(event) => {
        focusProps.onFocus?.(event);
        onFocusCell(0);
      }}
      className={`flex shrink-0 items-center justify-center overflow-hidden whitespace-nowrap ${plain ? "px-3" : "px-2"} text-left text-xs font-medium text-muted-foreground outline-none ${
        pin === undefined ? "" : "z-10 bg-card"
      } ${isFocusVisible ? "ring-2 ring-inset ring-primary" : ""}`}
      style={style}
    >
      <CellCheckbox
        checked={checked}
        indeterminate={indeterminate}
        label={label}
        onChange={onCheckedChange}
      />
    </div>
  );
}

interface GridCellProps {
  rowIndex: number;
  columnIndex: number;
  focused: boolean;
  readOnly: boolean;
  width: number;
  rowHeight: number;
  pin?: PinLayoutEntry;
  indent?: number;
  centered?: boolean;
  alignEnd?: boolean;
  afterEnd?: boolean;
  plain?: boolean;
  control?: boolean;
  ringsRow?: boolean;
  rich?: boolean;
  editing?: boolean;
  busy?: boolean;
  onActivate?: () => void;
  onStartEdit?: () => void;
  children: ReactNode;
  onFocusCell: (rowIndex: number, columnIndex: number) => void;
}

function startsAfterEnd<Row>(
  entries: readonly { column: DataTableColumnDef<Row> }[],
  index: number
): boolean {
  return entries[index - 1]?.column.align === "end" && entries[index]?.column.align !== "end";
}

function GridCell({
  rowIndex,
  columnIndex,
  focused,
  readOnly,
  width,
  rowHeight,
  pin,
  indent,
  centered = false,
  alignEnd = false,
  afterEnd = false,
  plain = false,
  control = false,
  ringsRow = false,
  rich = false,
  editing = false,
  busy = false,
  onActivate,
  onStartEdit,
  children,
  onFocusCell,
}: GridCellProps) {
  const { isFocusVisible, focusProps } = useFocusRing();
  const style: CSSProperties = {
    width,
    minHeight: rowHeight - 1,
    ...pinStyle(pin),
    ...(indent === undefined ? {} : { paddingLeft: 8 + indent * 16 }),
  };
  const interactiveProps = readOnly
    ? {}
    : {
        ...focusProps,
        onFocus: (event: FocusEvent<HTMLDivElement>) => {
          focusProps.onFocus?.(event);
          onFocusCell(rowIndex, columnIndex);
        },
      };
  const ignoresEditStart = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    target.closest(
      "button, input, textarea, select, a, [role='button'], [role='checkbox'], [role='switch']"
    ) !== null;
  const redirectControlKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || target === event.currentTarget) return;
    if (!event.currentTarget.contains(target)) return;
    if (target.getAttribute("aria-expanded") === "true") return;
    if (!CONTROL_REDIRECT_KEYS.has(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const cell = event.currentTarget;
    cell.focus();
    cell.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: event.key,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        bubbles: true,
        cancelable: true,
      })
    );
  };
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Enter on a grid cell is handled by the grid keyboard handler.
    <div
      role={readOnly ? "cell" : "gridcell"}
      data-row-index={rowIndex}
      data-col-index={columnIndex}
      data-editing-cell={editing ? "" : undefined}
      data-lead-cell={ringsRow ? "" : undefined}
      data-row-focus={ringsRow && isFocusVisible ? "" : undefined}
      aria-busy={busy ? true : undefined}
      tabIndex={readOnly ? undefined : focused ? 0 : -1}
      {...interactiveProps}
      onDoubleClick={
        onStartEdit === undefined
          ? undefined
          : (event) => {
              if (ignoresEditStart(event.target)) return;
              onStartEdit();
            }
      }
      onPointerUp={
        onStartEdit === undefined
          ? undefined
          : (event) => {
              if (event.pointerType !== "touch" || ignoresEditStart(event.target)) return;
              onStartEdit();
            }
      }
      onClick={
        onActivate === undefined
          ? undefined
          : (event) => {
              if (
                event.target instanceof Element &&
                (!event.currentTarget.contains(event.target) ||
                  event.target.closest(
                    "button, input, textarea, select, a, [role='button'], [role='checkbox']"
                  ) !== null)
              ) {
                return;
              }
              onActivate();
            }
      }
      onKeyDownCapture={control ? redirectControlKey : undefined}
      className={`flex shrink-0 items-center overflow-hidden whitespace-nowrap ${plain ? (afterEnd ? "pl-9 pr-3" : "px-3") : "px-2"} text-sm text-foreground outline-none ${
        centered ? "justify-center" : alignEnd ? "justify-end text-right tabular-nums" : ""
      } ${pin === undefined ? "" : "z-10 bg-card"} ${
        !readOnly && isFocusVisible && !ringsRow ? "ring-2 ring-inset ring-primary" : ""
      }`}
      style={style}
    >
      {centered || rich || control ? children : <span className="truncate">{children}</span>}
    </div>
  );
}

interface ShowMoreRowProps {
  rowIndex: number;
  dataIndex: number;
  offset: number;
  width: number;
  rowHeight: number;
  colSpan: number;
  focused: boolean;
  label: string;
  measureElement: (node: HTMLDivElement | null) => void;
  onFocusCell: (rowIndex: number, columnIndex: number) => void;
  onPress: () => void;
}

function ShowMoreRow({
  rowIndex,
  dataIndex,
  offset,
  width,
  rowHeight,
  colSpan,
  focused,
  label,
  measureElement,
  onFocusCell,
  onPress,
}: ShowMoreRowProps) {
  const { isFocusVisible, focusProps } = useFocusRing();
  return (
    // biome-ignore lint/a11y/useSemanticElements: virtualized rows are absolutely positioned divs.
    // biome-ignore lint/a11y/useFocusableInteractive: grid cells take focus, not the row.
    <div
      role="row"
      aria-rowindex={rowIndex + 1}
      data-index={dataIndex}
      ref={measureElement}
      className="absolute top-0 left-0 flex w-full border-b border-border"
      style={{ minHeight: rowHeight, transform: `translateY(${offset}px)` }}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: the grid is virtualized and uses div markup. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Enter and Space are handled by the grid keyboard handler. */}
      <div
        role="gridcell"
        aria-colspan={colSpan}
        data-row-index={rowIndex}
        data-col-index={0}
        tabIndex={focused ? 0 : -1}
        {...focusProps}
        onFocus={(event) => {
          focusProps.onFocus?.(event);
          onFocusCell(rowIndex, 0);
        }}
        onClick={onPress}
        className={`flex shrink-0 items-center justify-center px-2 text-sm text-foreground outline-none ${
          isFocusVisible ? "ring-2 ring-inset ring-primary" : ""
        }`}
        style={{ width, minHeight: rowHeight - 1 }}
      >
        <button
          type="button"
          data-command-exempt="Data Table Commands land in the Commands ticket"
          tabIndex={-1}
          onClick={(event) => {
            event.stopPropagation();
            onPress();
          }}
          className="inline-flex items-center justify-center rounded-md bg-muted px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary pointer-coarse:min-h-10"
        >
          {label}
        </button>
      </div>
    </div>
  );
}

interface HeaderCellProps {
  columnIndex: number;
  label: string;
  focused: boolean;
  readOnly: boolean;
  width: number;
  rowHeight: number;
  pin?: PinLayoutEntry;
  sortable: boolean;
  sortDirection: SortDirection | undefined;
  ariaSort: "ascending" | "descending" | undefined;
  sortAnnouncement: string | undefined;
  triggerLabel?: string;
  menuOpen?: boolean;
  plain?: boolean;
  alignEnd?: boolean;
  afterEnd?: boolean;
  headerHidden?: boolean;
  resizing: boolean;
  resizeAnnouncement: string | undefined;
  onFocusCell: (columnIndex: number) => void;
  onActivate: () => void;
  onOpenMenu?: () => void;
  onEndResize: () => void;
  onResizeTo?: (width: number) => void;
  onPointerColumn: () => void;
  registerRef: (node: HTMLElement | null) => void;
}

function HeaderCell({
  columnIndex,
  label,
  focused,
  readOnly,
  width,
  rowHeight,
  pin,
  sortable,
  sortDirection,
  ariaSort,
  sortAnnouncement,
  triggerLabel,
  menuOpen,
  resizing,
  resizeAnnouncement,
  onFocusCell,
  onActivate,
  onOpenMenu,
  onEndResize,
  onResizeTo,
  onPointerColumn,
  registerRef,
  plain = false,
  alignEnd = false,
  afterEnd = false,
  headerHidden = false,
}: HeaderCellProps) {
  const { isFocusVisible, focusProps } = useFocusRing();
  const dragRef = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null);
  const style: CSSProperties = { width, height: rowHeight - 1, ...pinStyle(pin) };
  const interactiveProps = readOnly
    ? {}
    : {
        ...focusProps,
        onFocus: (event: FocusEvent<HTMLDivElement>) => {
          focusProps.onFocus?.(event);
          onFocusCell(columnIndex);
        },
        onBlur: (event: FocusEvent<HTMLDivElement>) => {
          focusProps.onBlur?.(event);
          if (resizing) onEndResize();
        },
      };
  const SortIcon =
    sortDirection === "asc" ? ArrowUp : sortDirection === "desc" ? ArrowDown : ArrowUpDown;
  return (
    // biome-ignore lint/a11y/useSemanticElements: the grid is virtualized and uses div markup.
    // biome-ignore lint/a11y/useKeyWithClickEvents: Enter and Space on headers are handled by the grid keyboard handler.
    <div
      role="columnheader"
      ref={registerRef}
      data-row-index={0}
      data-col-index={columnIndex}
      tabIndex={readOnly ? undefined : focused ? 0 : -1}
      {...interactiveProps}
      aria-sort={ariaSort}
      onPointerDownCapture={onPointerColumn}
      onContextMenuCapture={onPointerColumn}
      onClick={onActivate}
      className={`group/header relative flex shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap ${plain ? (afterEnd ? "pl-9 pr-3" : "px-3") : "px-2"} ${alignEnd ? "justify-end text-right" : "text-left"} text-xs font-medium ${plain && sortDirection !== undefined ? "text-foreground" : "text-muted-foreground"} outline-none ${
        pin === undefined ? "" : "z-10 bg-card"
      } ${!readOnly && isFocusVisible ? "ring-2 ring-inset ring-primary" : ""}`}
      style={style}
    >
      <span
        className={
          headerHidden
            ? "sr-only"
            : plain || alignEnd
              ? "min-w-0 truncate"
              : "min-w-0 flex-1 truncate"
        }
      >
        {label}
      </span>
      {resizing ? (
        <span
          aria-hidden="true"
          data-resize-indicator=""
          className="h-4 w-0.5 shrink-0 bg-primary"
        />
      ) : null}
      {resizeAnnouncement === undefined ? null : (
        <span aria-live="polite" className="sr-only">
          {resizeAnnouncement}
        </span>
      )}
      {sortAnnouncement === undefined ? null : <span className="sr-only">{sortAnnouncement}</span>}
      {sortable && (!plain || sortDirection !== undefined) ? (
        <SortIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : null}
      {onOpenMenu === undefined ? null : (
        <button
          type="button"
          aria-label={triggerLabel}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          tabIndex={-1}
          onPointerDownCapture={onPointerColumn}
          onKeyDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onOpenMenu();
          }}
          className={`inline-flex shrink-0 items-center justify-center rounded p-1 text-muted-foreground transition-opacity hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary pointer-coarse:min-h-10 pointer-coarse:min-w-10 pointer-coarse:opacity-100 ${
            menuOpen
              ? "opacity-100"
              : "opacity-0 group-hover/header:opacity-100 group-focus-within/header:opacity-100 focus-visible:opacity-100"
          }`}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {onResizeTo === undefined ? null : (
        <div
          aria-hidden="true"
          data-resize-handle=""
          onPointerDown={(event) => {
            event.stopPropagation();
            event.preventDefault();
            event.currentTarget.setPointerCapture?.(event.pointerId);
            dragRef.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startWidth: width,
            };
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (drag === null || drag.pointerId !== event.pointerId) return;
            onResizeTo(
              Math.max(MIN_COLUMN_WIDTH, Math.round(drag.startWidth + event.clientX - drag.startX))
            );
          }}
          onPointerUp={(event) => {
            if (dragRef.current === null) return;
            dragRef.current = null;
            event.currentTarget.releasePointerCapture?.(event.pointerId);
          }}
          onPointerCancel={(event) => {
            if (dragRef.current === null) return;
            dragRef.current = null;
            event.currentTarget.releasePointerCapture?.(event.pointerId);
          }}
          onClick={(event) => event.stopPropagation()}
          className={`absolute inset-y-0 right-0 w-1.5 cursor-col-resize touch-none opacity-0 group-hover/header:opacity-100 pointer-coarse:w-3 pointer-coarse:opacity-100 ${
            plain
              ? "after:absolute after:inset-y-2 after:right-0 after:w-0.5 after:rounded-full after:bg-border hover:after:bg-primary active:opacity-100 active:after:bg-primary"
              : ""
          }`}
        />
      )}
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
  selectable: selectableProp = false,
  readOnly = false,
  bulkActions,
  pageSize,
  pageSizeLabel,
  pageSizeOptions,
  onPageSizeChange,
  rowActions,
  rowActionsLabel,
  onExport,
  onSelectionChange,
  manual = false,
  rowCount: totalRowCount,
  onRangeChange,
  onWindowChange,
  getParentId,
  groupBy: groupByProp,
  aggregations,
  hasChildren,
  onExpand,
  onRowAction,
  onCellEdit,
  showMore,
  typeahead: typeaheadEnabled = true,
  look = "boxed",
  toolbar = true,
  columnControls = true,
  rowHeight: rowHeightProp,
  headerHeight: headerHeightProp,
  header: headerVisible = true,
  fitColumns = false,
  actionsColumn = true,
  sort: sortProp,
  onSortChange,
  handleRef,
}: DataTableProps<Row>) {
  const plain = look === "plain";
  const hasActionsColumn = rowActions !== undefined && actionsColumn;
  const { t, i18n } = useTranslation();
  const locale = localeProp ?? i18n.language;
  const selectable = selectableProp && !readOnly;
  const treeMode = getParentId !== undefined;
  const [expandedIds, setExpandedIds] = useState<Set<RowId>>(() => new Set());
  const [collapsedGroupKeys, setCollapsedGroupKeys] = useState<Set<string>>(() => new Set());

  const views = useDataTableViewStore((state) => state.views);
  const setView = useDataTableViewStore((state) => state.setView);
  const resetView = useDataTableViewStore((state) => state.resetView);
  const view = useMemo(() => {
    const defaults = resolveTableView({}, tableId);
    if (readOnly) return defaults;
    const stored = resolveTableView(views, tableId);
    if (columnControls) return stored;
    const { columnOrder, columnWidths, hiddenColumns, pinnedColumns } = defaults;
    return { ...stored, columnOrder, columnWidths, hiddenColumns, pinnedColumns };
  }, [readOnly, columnControls, views, tableId]);
  const effectiveSort = sortProp ?? view.sort;
  const effectiveGroupBy = view.groupBy === undefined ? (groupByProp ?? null) : view.groupBy;
  resolveHierarchy({ tree: getParentId, groupBy: effectiveGroupBy });
  const groupByColumnId =
    !treeMode && !manual && effectiveGroupBy !== null && effectiveGroupBy !== ""
      ? effectiveGroupBy
      : null;
  const filteredRows = useMemo(
    () =>
      treeMode || manual || readOnly ? [...rows] : filterRows([...rows], [...columns], view.filter),
    [treeMode, manual, readOnly, rows, columns, view.filter]
  );
  const treeRows = useMemo(() => {
    if (!treeMode || getParentId === undefined) return null;
    const nodes = buildTree([...rows], {
      columns: [...columns],
      getRowId,
      getParentId,
      sort: effectiveSort,
      filter: view.filter,
      locale,
    });
    return flattenTree(nodes, expandedIds);
  }, [
    treeMode,
    getParentId,
    rows,
    columns,
    getRowId,
    effectiveSort,
    view.filter,
    locale,
    expandedIds,
  ]);
  const groupRows = useMemo(() => {
    if (groupByColumnId === null) return null;
    const groups = buildGroups([...rows], {
      columns: [...columns],
      groupBy: groupByColumnId,
      aggregations: aggregations === undefined ? undefined : [...aggregations],
      sort: effectiveSort,
      filter: view.filter,
      locale,
    });
    const expandedKeys = new Set(
      groups.map((group) => group.key).filter((key) => !collapsedGroupKeys.has(key))
    );
    return flattenGroups(groups, expandedKeys, getRowId);
  }, [
    groupByColumnId,
    rows,
    columns,
    aggregations,
    effectiveSort,
    view.filter,
    locale,
    collapsedGroupKeys,
    getRowId,
  ]);
  const treeRowsById = useMemo(
    () => new Map((treeRows ?? []).map((entry) => [entry.id, entry])),
    [treeRows]
  );
  const { rows: modelRows, columns: modelColumns } = useDataTableModel({
    columns,
    rows: treeMode || groupByColumnId !== null ? [] : filteredRows,
    getRowId,
    locale,
    view,
    manualSorting:
      manual || readOnly || treeMode || groupByColumnId !== null || sortProp !== undefined,
  });
  const displayedEntries = useMemo<GridEntry<Row>[]>(() => {
    if (groupRows !== null) {
      return groupRows.map((entry) =>
        entry.type === "group"
          ? {
              type: "group",
              key: entry.key,
              count: entry.count,
              aggregates: entry.aggregates,
              expanded: entry.expanded,
            }
          : { type: "row", id: entry.id, row: entry.row, groupKey: entry.groupKey }
      );
    }
    if (treeRows !== null) {
      return treeRows.map((entry) => ({ type: "row", id: entry.id, row: entry.row }));
    }
    return modelRows.map((row) => ({ type: "row", id: getRowId(row), row }));
  }, [groupRows, treeRows, modelRows, getRowId]);
  const displayedRowCount = displayedEntries.reduce(
    (count, entry) => count + (entry.type === "row" ? 1 : 0),
    0
  );
  const numberFormatter = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectionColumn = useMemo<DataTableModelColumn<Row>>(
    () => ({
      column: {
        id: SELECTION_COLUMN_ID,
        kind: "custom",
        header: "",
        width: SELECTION_COLUMN_WIDTH,
      },
      side: "left",
      width: SELECTION_COLUMN_WIDTH,
    }),
    []
  );
  const responsiveColumns = useMemo(
    () =>
      modelColumns.map(({ column, side, width }) => ({
        id: column.id,
        width,
        priority: column.priority,
        pinned: side !== "center",
      })),
    [modelColumns]
  );
  const defaultActionsWidth = !hasActionsColumn ? 0 : ROW_ACTIONS_COLUMN_WIDTH;
  const responsiveFixedWidth = (selectable ? SELECTION_COLUMN_WIDTH : 0) + defaultActionsWidth;
  const { hidden: responsiveHidden, scrollerWidth } = useResponsiveColumns(
    scrollRef,
    responsiveColumns,
    responsiveFixedWidth
  );
  const fitLayout = useMemo(
    () =>
      fitColumns
        ? fitColumnLayout({
            columns,
            visibleIds: modelColumns.map((entry) => entry.column.id),
            storedPercents: view.columnWidths,
            available:
              (scrollerWidth > 0 ? scrollerWidth : FIT_FALLBACK_WIDTH) -
              (selectable ? SELECTION_COLUMN_WIDTH : 0),
            hasActions: hasActionsColumn,
          })
        : null,
    [
      fitColumns,
      columns,
      modelColumns,
      view.columnWidths,
      scrollerWidth,
      selectable,
      hasActionsColumn,
    ]
  );
  const actionsWidth = fitLayout === null ? defaultActionsWidth : fitLayout.actionsWidth;
  const renderedDataColumns = useMemo(
    () => modelColumns.filter((entry) => fitColumns || !responsiveHidden.has(entry.column.id)),
    [fitColumns, modelColumns, responsiveHidden]
  );
  const unstretchedColumns = useMemo(
    () => (selectable ? [selectionColumn, ...renderedDataColumns] : renderedDataColumns),
    [selectable, selectionColumn, renderedDataColumns]
  );
  const visibleColumns = useMemo(() => {
    if (fitLayout === null) {
      return stretchColumns(unstretchedColumns, scrollerWidth, actionsWidth, view.columnWidths);
    }
    let dataIndex = 0;
    return unstretchedColumns.map((entry) => {
      if (entry.column.id === SELECTION_COLUMN_ID) return entry;
      const width = fitLayout.widths[dataIndex] ?? entry.width;
      dataIndex += 1;
      return { ...entry, width };
    });
  }, [unstretchedColumns, scrollerWidth, actionsWidth, view.columnWidths, fitLayout]);
  const firstDataColumnIndex = useMemo(
    () => visibleColumns.findIndex((entry) => entry.column.id !== SELECTION_COLUMN_ID),
    [visibleColumns]
  );
  const leadColumnIndex = useMemo(() => {
    const index = visibleColumns.findIndex((entry) => entry.column.alwaysVisible === true);
    return index === -1 ? firstDataColumnIndex : index;
  }, [visibleColumns, firstDataColumnIndex]);
  const lastDataColumnId = useMemo(() => {
    for (let index = visibleColumns.length - 1; index >= 0; index -= 1) {
      const entry = visibleColumns[index];
      if (entry !== undefined && entry.column.id !== SELECTION_COLUMN_ID) return entry.column.id;
    }
    return null;
  }, [visibleColumns]);
  const setColumnWidth = (columnId: string, width: number) => {
    if (fitLayout === null) {
      setView(tableId, { columnWidths: { ...view.columnWidths, [columnId]: width } });
      return;
    }
    const index = modelColumns.findIndex((entry) => entry.column.id === columnId);
    const widths = resizeFitColumn(fitLayout, index, width);
    const percents = modelColumns.map((entry, position) => [
      entry.column.id,
      ((widths[position] ?? 0) / fitLayout.dataWidth) * 100,
    ]);
    setView(tableId, {
      columnWidths: { ...view.columnWidths, ...Object.fromEntries(percents) },
    });
  };
  const columnWidthLimits = (columnId: string): { min: number; max: number } => {
    const index = modelColumns.findIndex((entry) => entry.column.id === columnId);
    if (fitLayout === null || index === -1) return { min: MIN_COLUMN_WIDTH, max: Infinity };
    return { min: fitLayout.minWidths[index] ?? 0, max: maxFitWidth(fitLayout, index) };
  };
  const columnResize = useColumnResize({
    widthOf: (columnId) => visibleColumns.find((entry) => entry.column.id === columnId)?.width,
    onWidthChange: setColumnWidth,
  });
  const fullOrderedColumns = useMemo(
    () => orderColumns(columns, view.columnOrder),
    [columns, view.columnOrder]
  );
  const pinLayout = useMemo(() => {
    const layout = new Map<string, PinLayoutEntry>();
    let leftOffset = 0;
    for (const entry of visibleColumns) {
      if (entry.side !== "left") continue;
      layout.set(entry.column.id, { side: "left", offset: leftOffset });
      leftOffset += entry.width;
    }
    let rightOffset = 0;
    for (let index = visibleColumns.length - 1; index >= 0; index -= 1) {
      const entry = visibleColumns[index];
      if (entry === undefined || entry.side !== "right") continue;
      layout.set(entry.column.id, { side: "right", offset: rightOffset });
      rightOffset += entry.width;
    }
    return layout;
  }, [visibleColumns]);

  const rowHeight = rowHeightProp ?? ROW_HEIGHTS[view.density];
  const headerRowHeight = headerHeightProp ?? rowHeight;
  const scrollerOverflow = fitColumns ? "overflow-x-hidden overflow-y-auto" : "overflow-auto";
  const totalWidth = visibleColumns.reduce((sum, entry) => sum + entry.width, 0) + actionsWidth;

  const [focusedCell, setFocusedCell] = useState<CellPosition>(() => ({
    rowIndex: rows.length === 0 ? 0 : 1,
    columnIndex: 0,
  }));
  const [editingCell, setEditingCell] = useState<EditingCell<Row> | null>(null);
  const editingRef = useRef<EditingCell<Row> | null>(editingCell);
  editingRef.current = editingCell;
  const editingTokenRef = useRef(0);
  const [menuColumnId, setMenuColumnId] = useState<string | null>(null);
  const [rowMenu, setRowMenu] = useState<{
    rowId: RowId;
    anchor: Element | null;
    actions: ItemAction[];
    label: string;
  } | null>(null);
  const pendingFocusRef = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const tableScopeRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuAnchorRef = useRef<Element | null>(null);
  const rowMenuAnchorRef = useRef<Element | null>(null);
  const previousMenuColumnRef = useRef<string | null>(null);
  const previousRowMenuRef = useRef<typeof rowMenu>(null);
  const headerCellRefs = useRef(new Map<string, HTMLElement>());
  const pressedHeaderColumnRef = useRef<string | null>(null);

  const filterKey = useMemo(() => serializeFilterModel(view.filter), [view.filter]);
  const sortKey = useMemo(() => JSON.stringify(effectiveSort), [effectiveSort]);
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [filterKey, sortKey]);
  const reportedTotal = manual ? (totalRowCount ?? rows.length) : rows.length;
  const pageTotal = manual ? (totalRowCount ?? displayedEntries.length) : displayedEntries.length;
  const isPaged = pageSize !== undefined && pageSize > 0;
  const tableMaxHeight = useDataTableMaxHeight(scrollRef, !isPaged);
  const pageCount = isPaged ? Math.max(1, Math.ceil(pageTotal / pageSize)) : 1;
  const currentPage = Math.min(Math.max(page, 1), pageCount);
  const baseGridEntries = useMemo(() => {
    if (manual || pageSize === undefined || pageSize <= 0) return displayedEntries;
    const start = (currentPage - 1) * pageSize;
    return displayedEntries.slice(start, start + pageSize);
  }, [manual, displayedEntries, pageSize, currentPage]);
  const hasEditingCell = editingCell !== null;
  const editingRowId = editingCell?.rowId;
  const editingRow = editingCell?.row;
  const gridEntries = useMemo(() => {
    if (!hasEditingCell || editingRowId === undefined || editingRow === undefined) {
      return baseGridEntries;
    }
    if (baseGridEntries.some((entry) => entry.type === "row" && entry.id === editingRowId)) {
      return baseGridEntries;
    }
    return [...baseGridEntries, { type: "row" as const, id: editingRowId, row: editingRow }];
  }, [baseGridEntries, hasEditingCell, editingRowId, editingRow]);
  const focusedEntry = focusedCell.rowIndex > 0 ? gridEntries[focusedCell.rowIndex - 1] : undefined;
  const baseGridEntriesRef = useRef(baseGridEntries);
  baseGridEntriesRef.current = baseGridEntries;
  const visibleColumnsRef = useRef(visibleColumns);
  visibleColumnsRef.current = visibleColumns;
  const focusedCellRef = useRef(focusedCell);
  focusedCellRef.current = focusedCell;

  const [selection, setSelection] = useState<Selection>(() => emptySelection());
  const liveRowIds = useMemo(() => rows.map(getRowId), [rows, getRowId]);
  useEffect(() => {
    if (!selectable) return;
    setSelection((current) => reconcileSelection(current, liveRowIds));
  }, [selectable, liveRowIds]);
  const selectedIds = useMemo(
    () => (selectable ? resolveSelectedIds(selection, [...rows], [...columns], getRowId) : []),
    [selectable, selection, rows, columns, getRowId]
  );
  const previousSelectedIdsRef = useRef<readonly RowId[]>([]);
  useEffect(() => {
    const previous = previousSelectedIdsRef.current;
    if (
      previous.length === selectedIds.length &&
      previous.every((id, index) => id === selectedIds[index])
    ) {
      return;
    }
    previousSelectedIdsRef.current = selectedIds;
    onSelectionChange?.(selectedIds);
  }, [selectedIds, onSelectionChange]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectionCount = selectedIds.length;
  const pageRowIds = gridEntries.flatMap((entry) => (entry.type === "row" ? [entry.id] : []));
  const selectedOnPage = pageRowIds.filter((id) => selectedSet.has(id)).length;
  const pageFullySelected = pageRowIds.length > 0 && selectedOnPage === pageRowIds.length;
  const pagePartiallySelected = selectedOnPage > 0 && selectedOnPage < pageRowIds.length;
  const allMatchingSelected = selection.kind === "all-matching";
  const offerSelectAllMatching =
    selectable && !allMatchingSelected && pageFullySelected && reportedTotal > pageRowIds.length;

  const rowCount = gridEntries.length;
  const bodyRowCount = rowCount + (showMore === undefined ? 0 : 1);
  const columnCount = visibleColumns.length;
  const focusedRowIndex = bodyRowCount === 0 ? null : Math.min(focusedCell.rowIndex, bodyRowCount);
  const focusedBodyIndex =
    focusedRowIndex === null || focusedRowIndex === 0 ? null : focusedRowIndex - 1;
  const activeColumnIndex =
    columnCount === 0 ? 0 : Math.min(focusedCell.columnIndex, columnCount - 1);
  const displayedFocusedRow = bodyRowCount === 0 ? 0 : focusedCell.rowIndex;

  const rangeExtractor = useCallback(
    (range: Parameters<typeof defaultRangeExtractor>[0]) => {
      const indexes = defaultRangeExtractor(range);
      if (focusedBodyIndex === null || indexes.includes(focusedBodyIndex)) return indexes;
      return [...indexes, focusedBodyIndex].sort((a, b) => a - b);
    },
    [focusedBodyIndex]
  );
  const estimateSize = useCallback(() => rowHeight, [rowHeight]);

  const virtualizer = useVirtualizer({
    count: bodyRowCount,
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
      `[data-row-index="${rowIndex}"][data-col-index="${columnIndex}"]`,
    []
  );

  const viewport = virtualizer.scrollRect;
  const scrollsByKeyboard =
    readOnly &&
    viewport !== null &&
    (virtualizer.getTotalSize() + rowHeight > viewport.height || totalWidth > viewport.width);

  const tableProps = {
    role: readOnly ? "table" : "grid",
    "aria-label": label,
    "aria-multiselectable": selectable ? true : undefined,
    "aria-rowcount": (manual ? reportedTotal : rowCount) + 1 + (showMore === undefined ? 0 : 1),
    "aria-colcount": columnCount + (!hasActionsColumn ? 0 : 1),
  };

  const virtualItems = virtualizer.getVirtualItems();
  const virtualStart = virtualItems[0]?.index ?? -1;
  const virtualEnd = virtualItems[virtualItems.length - 1]?.index ?? -1;

  const previousRangeKey = useRef<string | null>(null);
  const onRangeChangeRef = useRef(onRangeChange);
  onRangeChangeRef.current = onRangeChange;
  useLayoutEffect(() => {
    const callback = onRangeChangeRef.current;
    if (callback === undefined) return;
    const paged = pageSize !== undefined && pageSize > 0;
    const pageOffset = paged ? (currentPage - 1) * pageSize : 0;
    const viewportRowCount = Math.max(
      1,
      Math.floor((scrollRef.current?.clientHeight ?? rowHeight) / rowHeight)
    );
    const visibleRowCount = paged ? pageSize : viewportRowCount;
    const firstVisibleRow = paged
      ? 0
      : Math.max(0, Math.floor((scrollRef.current?.scrollTop ?? 0) / rowHeight));
    const rangeStart = pageOffset + firstVisibleRow;
    const rangeEnd = rangeStart + visibleRowCount;
    const rangeKey = `${rangeStart}:${rangeEnd}`;
    if (previousRangeKey.current === rangeKey) return;
    previousRangeKey.current = rangeKey;
    callback({ start: rangeStart, end: rangeEnd });
  }, [pageSize, currentPage, rowHeight, virtualStart, virtualEnd]);

  const previousWindowKey = useRef<string | null>(null);
  const virtualRange = virtualizer.range;
  const windowStart = virtualRange?.startIndex ?? -1;
  const windowEnd = virtualRange?.endIndex ?? -1;
  useLayoutEffect(() => {
    if (onWindowChange === undefined) {
      previousWindowKey.current = null;
      return;
    }
    const empty = windowStart < 0 || windowEnd < windowStart;
    const start = empty ? 0 : windowStart;
    const end = empty ? 0 : Math.min(windowEnd + 1, rowCount);
    const rowIds = empty
      ? []
      : gridEntries.slice(start, end).flatMap((entry) => (entry.type === "row" ? [entry.id] : []));
    const windowKey = `${start}:${end}:${rowIds.join("\u0000")}`;
    if (previousWindowKey.current === windowKey) return;
    previousWindowKey.current = windowKey;
    onWindowChange({ start, end, rowIds });
  }, [onWindowChange, windowStart, windowEnd, rowCount, gridEntries]);

  const headerHoldsStop = !headerVisible && bodyRowCount > 0 && focusedCell.rowIndex === 0;
  useLayoutEffect(() => {
    if (!headerHoldsStop) return;
    pendingFocusRef.current ||= gridRef.current?.contains(document.activeElement) ?? false;
    setFocusedCell((current) => ({ ...current, rowIndex: 1 }));
  }, [headerHoldsStop]);

  useLayoutEffect(() => {
    if (!pendingFocusRef.current) return;
    const element = gridRef.current?.querySelector<HTMLElement>(
      cellSelector(focusedCell.rowIndex, focusedCell.columnIndex)
    );
    if (!element) return;
    pendingFocusRef.current = false;
    element.focus();
  }, [focusedCell, virtualStart, virtualEnd, cellSelector]);

  useImperativeHandle(
    handleRef,
    () => ({
      focusRow: (rowId: RowId) => {
        const bodyIndex = gridEntries.findIndex(
          (entry) => entry.type === "row" && entry.id === rowId
        );
        if (bodyIndex === -1 || leadColumnIndex < 0) return false;
        if (!virtualizer.getVirtualItems().some((item) => item.index === bodyIndex)) {
          virtualizer.scrollToIndex(bodyIndex, { align: "auto" });
        }
        pendingFocusRef.current = true;
        setFocusedCell({ rowIndex: bodyIndex + 1, columnIndex: leadColumnIndex });
        return true;
      },
      showRow: (rowId: RowId) => {
        const bodyIndex = gridEntries.findIndex(
          (entry) => entry.type === "row" && entry.id === rowId
        );
        if (bodyIndex === -1) return false;
        virtualizer.scrollToIndex(bodyIndex, { align: "auto" });
        return true;
      },
    }),
    [gridEntries, leadColumnIndex, virtualizer]
  );

  const focusedRowIdRef = useRef<RowId | null>(null);
  const previousEntriesRef = useRef(gridEntries);
  useLayoutEffect(() => {
    if (sortProp === undefined) return;
    const entriesChanged = previousEntriesRef.current !== gridEntries;
    previousEntriesRef.current = gridEntries;
    const focusedId = focusedRowIdRef.current;
    if (entriesChanged && focusedId !== null && focusedCell.rowIndex > 0) {
      const index = gridEntries.findIndex(
        (entry) => entry.type === "row" && entry.id === focusedId
      );
      if (index !== -1 && index + 1 !== focusedCell.rowIndex) {
        setFocusedCell({ rowIndex: index + 1, columnIndex: focusedCell.columnIndex });
        return;
      }
    }
    const current = focusedCell.rowIndex > 0 ? gridEntries[focusedCell.rowIndex - 1] : undefined;
    focusedRowIdRef.current = current?.type === "row" ? current.id : null;
  }, [sortProp, gridEntries, focusedCell]);

  const openColumnMenu = (columnId: string) => {
    if (readOnly || !columnControls || columnId === SELECTION_COLUMN_ID) return;
    menuAnchorRef.current = headerCellRefs.current.get(columnId) ?? null;
    setMenuColumnId(columnId);
  };

  const toggleColumnMenu = (columnId: string) => {
    if (readOnly) return;
    if (menuColumnId === columnId) {
      setMenuColumnId(null);
      return;
    }
    openColumnMenu(columnId);
  };

  useEffect(() => {
    const previous = previousMenuColumnRef.current;
    previousMenuColumnRef.current = menuColumnId;
    if (previous === null || menuColumnId !== null) return;
    const anchor = menuAnchorRef.current?.isConnected
      ? menuAnchorRef.current
      : headerCellRefs.current.get(visibleColumns[activeColumnIndex]?.column.id ?? "");
    if (!(anchor instanceof HTMLElement)) return;
    const active = document.activeElement;
    const activeInMenu = active instanceof Element && active.closest('[role="menu"]') !== null;
    if (active === null || active === document.body || activeInMenu) anchor.focus();
  }, [menuColumnId, visibleColumns, activeColumnIndex]);

  useEffect(() => {
    const previous = previousRowMenuRef.current;
    previousRowMenuRef.current = rowMenu;
    if (previous === null || rowMenu !== null) return;
    const anchor = rowMenuAnchorRef.current;
    if (!(anchor instanceof HTMLElement) || !anchor.isConnected) return;
    const active = document.activeElement;
    const activeInMenu = active instanceof Element && active.closest('[role="menu"]') !== null;
    if (active === null || active === document.body || activeInMenu) anchor.focus();
  }, [rowMenu]);

  const rowMenuLabel = (row: Row) =>
    rowActionsLabel === undefined ? t("dataTable.rowActions") : rowActionsLabel(row);
  const openRowMenu = (
    rowId: RowId,
    anchor: Element | null,
    actions: ItemAction[],
    label: string
  ) => {
    if (actions.length === 0) return;
    rowMenuAnchorRef.current = anchor;
    setRowMenu({ rowId, anchor, actions, label });
  };

  const measureElement = useCallback(
    (node: HTMLDivElement | null) => {
      if (node === null) {
        virtualizer.measureElement(null);
        return;
      }
      if (node.offsetHeight > 0) virtualizer.measureElement(node);
    },
    [virtualizer]
  );

  const maxColumnIndex = (rowIndex: number): number => {
    if (showMore !== undefined && rowIndex === rowCount + 1) return 0;
    return rowIndex > 0 && hasActionsColumn ? columnCount : columnCount - 1;
  };

  const moveFocus = (rowIndex: number, columnIndex: number): boolean => {
    if (columnCount === 0) return false;
    if (!headerVisible && bodyRowCount === 0) return false;
    const clampedRowIndex = Math.min(Math.max(rowIndex, headerVisible ? 0 : 1), bodyRowCount);
    const next: CellPosition = {
      rowIndex: clampedRowIndex,
      columnIndex: Math.min(Math.max(columnIndex, 0), Math.max(maxColumnIndex(clampedRowIndex), 0)),
    };
    if (next.rowIndex === focusedCell.rowIndex && next.columnIndex === focusedCell.columnIndex) {
      return false;
    }
    if (next.rowIndex > 0) {
      const bodyIndex = next.rowIndex - 1;
      const rendered = virtualizer.getVirtualItems().some((item) => item.index === bodyIndex);
      if (!rendered) virtualizer.scrollToIndex(bodyIndex, { align: "auto" });
    }
    pendingFocusRef.current = true;
    setFocusedCell(next);
    return true;
  };

  const pageRowCount = (): number => {
    const height = scrollRef.current?.clientHeight ?? rowHeight;
    return Math.max(1, Math.floor(height / rowHeight));
  };

  const writeSort = (next: SortState) => {
    if (sortProp !== undefined) {
      onSortChange?.(next);
      return;
    }
    setView(tableId, { sort: next });
  };

  const cycleSort = (column: DataTableColumnDef<Row>, additive: boolean) => {
    if (readOnly || !canSort(column)) return;
    if (sortProp !== undefined) {
      const owned = sortProp.find((entry) => entry.columnId === column.id);
      const direction: SortDirection =
        owned === undefined
          ? (column.firstSort ?? "asc")
          : owned.direction === "asc"
            ? "desc"
            : "asc";
      onSortChange?.([{ columnId: column.id, direction }]);
      return;
    }
    const current = effectiveSort.find((entry) => entry.columnId === column.id);
    const nextDirection: SortDirection | null =
      current === undefined ? "asc" : current.direction === "asc" ? "desc" : null;
    let nextSort: SortState;
    if (additive) {
      if (nextDirection === null) {
        nextSort = effectiveSort.filter((entry) => entry.columnId !== column.id);
      } else if (current === undefined) {
        nextSort = [...effectiveSort, { columnId: column.id, direction: nextDirection }];
      } else {
        nextSort = effectiveSort.map((entry) =>
          entry.columnId === column.id ? { ...entry, direction: nextDirection } : entry
        );
      }
    } else {
      nextSort = nextDirection === null ? [] : [{ columnId: column.id, direction: nextDirection }];
    }
    writeSort(nextSort);
  };

  const pinGroupNeighbor = (columnId: string, delta: -1 | 1): string | null => {
    const index = visibleColumns.findIndex((entry) => entry.column.id === columnId);
    if (index < 0) return null;
    const side = visibleColumns[index]?.side;
    for (let probe = index + delta; probe >= 0 && probe < visibleColumns.length; probe += delta) {
      const candidate = visibleColumns[probe];
      if (candidate === undefined || candidate.column.id === SELECTION_COLUMN_ID) continue;
      return candidate.side === side ? candidate.column.id : null;
    }
    return null;
  };

  const moveColumn = (column: DataTableColumnDef<Row>, delta: -1 | 1) => {
    const neighborId = pinGroupNeighbor(column.id, delta);
    if (neighborId === null) return;
    const ids = fullOrderedColumns.map((entry) => entry.id);
    const index = ids.indexOf(column.id);
    const neighborIndex = ids.indexOf(neighborId);
    const moved = ids[index];
    const neighbor = ids[neighborIndex];
    if (index < 0 || neighborIndex < 0 || moved === undefined || neighbor === undefined) return;
    ids[index] = neighbor;
    ids[neighborIndex] = moved;
    setView(tableId, { columnOrder: ids });
  };

  // command-exempt: one entry per hidden column, named by the table's owner
  const showColumnAction = (column: DataTableColumnDef<Row>): ItemAction => ({
    id: `show-${column.id}`,
    label: column.header,
    onAction: () =>
      setView(tableId, {
        hiddenColumns: view.hiddenColumns.filter((id) => id !== column.id),
      }),
  });

  const buildMenuActions = (entry: DataTableModelColumn<Row>): ItemAction[] => {
    const { column, width, side } = entry;
    const widthLimits = columnWidthLimits(column.id);
    const sortEntry = effectiveSort.find((sort) => sort.columnId === column.id);
    const actions: ItemAction[] = [];
    if (canSort(column)) {
      // command-exempt: Data Table Commands land in the Commands ticket
      actions.push({
        id: "sort-asc",
        label: t("dataTable.sortAscending"),
        icon: ArrowUp,
        isDisabled: effectiveSort.length === 1 && sortEntry?.direction === "asc",
        onAction: () => writeSort([{ columnId: column.id, direction: "asc" }]),
      });
      // command-exempt: Data Table Commands land in the Commands ticket
      actions.push({
        id: "sort-desc",
        label: t("dataTable.sortDescending"),
        icon: ArrowDown,
        isDisabled: effectiveSort.length === 1 && sortEntry?.direction === "desc",
        onAction: () => writeSort([{ columnId: column.id, direction: "desc" }]),
      });
      if (sortProp === undefined) {
        // command-exempt: Data Table Commands land in the Commands ticket
        actions.push({
          id: "sort-clear",
          label: t("dataTable.clearSort"),
          isDisabled: sortEntry === undefined,
          onAction: () => writeSort(effectiveSort.filter((entry) => entry.columnId !== column.id)),
        });
      }
    }
    if (!treeMode && !manual && sortProp === undefined) {
      if (effectiveGroupBy === column.id) {
        // command-exempt: Data Table Commands land in the Commands ticket
        actions.push({
          id: "ungroup",
          label: t("dataTable.ungroup"),
          onAction: () => setView(tableId, { groupBy: null }),
        });
      } else {
        // command-exempt: Data Table Commands land in the Commands ticket
        actions.push({
          id: "group-by",
          label: t("dataTable.groupByColumn"),
          onAction: () => setView(tableId, { groupBy: column.id }),
        });
      }
    }
    // command-exempt: Data Table Commands land in the Commands ticket
    actions.push({
      id: "move-left",
      label: t("dataTable.moveLeft"),
      isDisabled: pinGroupNeighbor(column.id, -1) === null,
      onAction: () => moveColumn(column, -1),
    });
    // command-exempt: Data Table Commands land in the Commands ticket
    actions.push({
      id: "move-right",
      label: t("dataTable.moveRight"),
      isDisabled: pinGroupNeighbor(column.id, 1) === null,
      onAction: () => moveColumn(column, 1),
    });
    if (!fitColumns) {
      // command-exempt: Data Table Commands land in the Commands ticket
      actions.push({
        id: "pin-left",
        label: t("dataTable.pinLeft"),
        isDisabled: side === "left",
        onAction: () =>
          setView(tableId, {
            pinnedColumns: { ...view.pinnedColumns, [column.id]: "left" },
          }),
      });
      // command-exempt: Data Table Commands land in the Commands ticket
      actions.push({
        id: "pin-right",
        label: t("dataTable.pinRight"),
        isDisabled: side === "right",
        onAction: () =>
          setView(tableId, {
            pinnedColumns: { ...view.pinnedColumns, [column.id]: "right" },
          }),
      });
      // command-exempt: Data Table Commands land in the Commands ticket
      actions.push({
        id: "unpin",
        label: t("dataTable.unpin"),
        isDisabled: side === "center",
        onAction: () =>
          setView(tableId, {
            pinnedColumns: { ...view.pinnedColumns, [column.id]: "none" },
          }),
      });
    }
    // command-exempt: Data Table Commands land in the Commands ticket
    actions.push({
      id: "hide",
      label: t("dataTable.hideColumn"),
      isDisabled: visibleColumns.length <= 1 || column.alwaysVisible === true,
      onAction: () => {
        setMenuColumnId(null);
        setView(tableId, {
          hiddenColumns: [...view.hiddenColumns, column.id],
        });
      },
    });
    const hiddenColumns = fullOrderedColumns.filter((entry) =>
      view.hiddenColumns.includes(entry.id)
    );
    if (!toolbar && hiddenColumns.length > 0) {
      // command-exempt: Data Table Commands land in the Commands ticket
      actions.push({
        id: "show-column",
        label: t("dataTable.showColumn"),
        children: hiddenColumns.map(showColumnAction),
      });
    }
    // command-exempt: Data Table Commands land in the Commands ticket
    actions.push({
      id: "resize",
      label: t("dataTable.resizeColumn"),
      onAction: () => {
        setMenuColumnId(null);
        columnResize.startResize(column.id);
        headerCellRefs.current.get(column.id)?.focus();
      },
    });
    // command-exempt: Data Table Commands land in the Commands ticket
    actions.push({
      id: "wider",
      label: t("dataTable.wider"),
      isDisabled: width >= widthLimits.max,
      onAction: () => setColumnWidth(column.id, width + COLUMN_WIDTH_STEP),
    });
    // command-exempt: Data Table Commands land in the Commands ticket
    actions.push({
      id: "narrower",
      label: t("dataTable.narrower"),
      isDisabled: width <= widthLimits.min,
      onAction: () =>
        setColumnWidth(column.id, Math.max(MIN_COLUMN_WIDTH, width - COLUMN_WIDTH_STEP)),
    });
    if (!toolbar) {
      actions.push({
        id: "reset-view",
        commandId: "dataTable.resetView",
        label: t("dataTable.resetView"),
        onAction: () => resetView(tableId),
      });
    }
    return actions;
  };

  const clearPressedColumn = () => {
    pressedHeaderColumnRef.current = null;
  };

  const { itemProps: headerMenuProps, setOwnerRef: setHeaderOwnerRef } = useItemContextMenu({
    onOpen: (source) => {
      let columnId: string | null = null;
      if (source === "keyboard") {
        if (focusedCell.rowIndex === 0) {
          columnId = visibleColumns[activeColumnIndex]?.column.id ?? null;
        }
      } else {
        columnId = pressedHeaderColumnRef.current;
      }
      if (columnId !== null) openColumnMenu(columnId);
    },
    isDisabled: readOnly || !columnControls,
  });

  const toggleRowSelection = (rowId: RowId) => {
    setSelection((current) => toggleRow(reconcileSelection(current, liveRowIds), rowId));
  };

  const toggleExpanded = (rowId: RowId) => {
    const expanded = expandedIds.has(rowId);
    setExpandedIds((current) => {
      const next = new Set(current);
      if (expanded) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
    if (!expanded) onExpand?.(rowId);
  };

  const toggleGroupExpanded = (groupKey: string) => {
    setCollapsedGroupKeys((current) => {
      const next = new Set(current);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  const togglePageSelection = () => {
    if (pageRowIds.length === 0) return;
    setSelection((current) => {
      const live = reconcileSelection(current, liveRowIds);
      return pageFullySelected ? clearSelection() : selectPage(live, pageRowIds);
    });
  };

  const handleSelectAllMatching = () => {
    setSelection(selectAllMatching(view.filter));
  };

  const handleBulkAction = (action: DataTableBulkAction) => {
    action.onAction({
      ids: selection.kind === "ids" ? selectedIds : null,
      filter: view.filter,
      sort: effectiveSort,
      count: selectionCount,
    });
  };

  const handleClearSelection = () => {
    setSelection(clearSelection());
    const rowIndex = Math.min(focusedCell.rowIndex, bodyRowCount);
    const columnIndex = Math.min(
      Math.max(focusedCell.columnIndex, 0),
      Math.max(columnCount - 1, 0)
    );
    const element = gridRef.current?.querySelector<HTMLElement>(
      cellSelector(rowIndex, columnIndex)
    );
    element?.focus();
  };

  const formatContext: FormatContext = {
    locale,
    now: Date.now(),
    labels: { true: t("common.yes"), false: t("common.no") },
  };

  const rejectionMessage = (reason: unknown): string =>
    reason instanceof Error && reason.message !== "" ? reason.message : t("dataTable.editRejected");

  const finishEditing = (rowId: RowId, columnId: string) => {
    const entries = baseGridEntriesRef.current;
    const visible = visibleColumnsRef.current;
    const entryIndex = entries.findIndex((entry) => entry.type === "row" && entry.id === rowId);
    const fallbackRowIndex = Math.min(
      Math.max(focusedCellRef.current.rowIndex, 0),
      entries.length + (showMore === undefined ? 0 : 1)
    );
    const rowIndex = entryIndex === -1 ? fallbackRowIndex : entryIndex + 1;
    const visibleColumnIndex = visible.findIndex((entry) => entry.column.id === columnId);
    const fallbackColumnIndex = Math.min(
      Math.max(focusedCellRef.current.columnIndex, 0),
      Math.max(visible.length - 1, 0)
    );
    const columnIndex = visibleColumnIndex === -1 ? fallbackColumnIndex : visibleColumnIndex;
    setEditingCell(null);
    pendingFocusRef.current = true;
    setFocusedCell({ rowIndex, columnIndex });
  };

  const startEditing = (
    rowIndex: number,
    entry: { id: RowId; row: Row },
    column: DataTableColumnDef<Row>,
    columnIndex: number
  ) => {
    if (readOnly || column.editor === undefined) return;
    editingTokenRef.current += 1;
    setEditingCell({
      token: editingTokenRef.current,
      rowId: entry.id,
      columnId: column.id,
      column,
      row: entry.row,
      value: initialDraftValue(column, entry.row),
      error: null,
      pending: false,
      focusToken: 0,
    });
    setFocusedCell({ rowIndex, columnIndex });
  };

  const changeEditingValue = (value: unknown) => {
    setEditingCell((current) => (current === null ? null : { ...current, value, error: null }));
  };

  const rejectEditing = (current: EditingCell<Row>, value: unknown, message: string) => {
    setEditingCell((candidate) =>
      candidate !== null && candidate.token === current.token
        ? {
            ...candidate,
            value,
            pending: false,
            error: message,
            focusToken: candidate.focusToken + 1,
          }
        : candidate
    );
  };

  const commitEditing = (value: unknown) => {
    const current = editingRef.current;
    if (current === null || current.pending) return;
    const validation = current.column.editor?.validate?.(value, current.row);
    if (typeof validation === "string" && validation !== "") {
      setEditingCell((candidate) =>
        candidate !== null && candidate.token === current.token
          ? {
              ...candidate,
              value,
              error: validation,
              focusToken: candidate.focusToken + 1,
            }
          : candidate
      );
      return;
    }
    const change: DataTableCellEdit<Row> = {
      rowId: current.rowId,
      columnId: current.columnId,
      value,
      row: current.row,
    };
    let result: void | Promise<void> | undefined;
    try {
      result = onCellEdit?.(change);
    } catch (reason) {
      rejectEditing(current, value, rejectionMessage(reason));
      return;
    }
    if (isThenable(result)) {
      setEditingCell((candidate) =>
        candidate !== null && candidate.token === current.token
          ? { ...candidate, value, error: null, pending: true }
          : candidate
      );
      void Promise.resolve(result).then(
        () => {
          if (editingRef.current?.token !== current.token) return;
          finishEditing(current.rowId, current.columnId);
        },
        (reason: unknown) => {
          if (editingRef.current?.token !== current.token) return;
          rejectEditing(current, value, rejectionMessage(reason));
        }
      );
      return;
    }
    finishEditing(current.rowId, current.columnId);
  };

  const cancelEditing = () => {
    const current = editingRef.current;
    if (current === null || current.pending) return;
    finishEditing(current.rowId, current.columnId);
  };

  const typeaheadColumn = visibleColumns.find(
    (entry) => entry.column.id !== SELECTION_COLUMN_ID
  )?.column;
  const typeaheadRowEntries = useMemo(
    () => gridEntries.flatMap((entry) => (entry.type === "row" ? [entry] : [])),
    [gridEntries]
  );
  const focusedTypeaheadIndex =
    focusedEntry?.type === "row" ? typeaheadRowEntries.indexOf(focusedEntry) + 1 : 0;
  const handleTypeahead = useTypeahead<Row>({
    rows: typeaheadRowEntries.map((entry) => entry.row),
    currentRowIndex: focusedTypeaheadIndex,
    column: typeaheadColumn,
    formatContext,
    onMatch: (rowIndex) => {
      const target = typeaheadRowEntries[rowIndex - 1];
      if (target === undefined) return;
      const entryIndex = gridEntries.indexOf(target);
      if (entryIndex !== -1) moveFocus(entryIndex + 1, focusedCell.columnIndex);
    },
  });

  const { keyboardProps } = useKeyboard({
    onKeyDown: (event) => {
      if (columnCount === 0) {
        event.continuePropagation();
        return;
      }
      if (columnControls && columnResize.handleResizeKey(event)) return;
      const { key } = event;
      if (event.target instanceof Element && event.target.closest("[data-editing-cell]") !== null) {
        event.continuePropagation();
        return;
      }
      if (editingRef.current?.pending === true) {
        event.continuePropagation();
        return;
      }
      if (
        event.target instanceof Element &&
        event.target.closest(
          "button, input, textarea, select, a[href], [role='button'], [role='checkbox'], [contenteditable='true']"
        ) !== null
      ) {
        event.continuePropagation();
        return;
      }
      const focusedRow = focusedEntry?.type === "row" ? focusedEntry.row : undefined;
      if (
        rowActions !== undefined &&
        focusedRow !== undefined &&
        (key === "ContextMenu" || (key === "F10" && event.shiftKey))
      ) {
        event.preventDefault();
        const anchor =
          gridRef.current?.querySelector<HTMLElement>(
            cellSelector(focusedCell.rowIndex, focusedCell.columnIndex)
          ) ?? null;
        openRowMenu(getRowId(focusedRow), anchor, rowActions(focusedRow), rowMenuLabel(focusedRow));
        return;
      }
      if (
        focusedRow !== undefined &&
        focusedCell.rowIndex > 0 &&
        visibleColumns[focusedCell.columnIndex]?.column.control === true &&
        (key === "Enter" || key === " ")
      ) {
        const control = gridRef.current?.querySelector<HTMLElement>(
          `${cellSelector(focusedCell.rowIndex, focusedCell.columnIndex)} button`
        );
        if (control !== null && control !== undefined) {
          event.preventDefault();
          control.focus();
          control.click();
          return;
        }
      }
      if (
        hasActionsColumn &&
        rowActions !== undefined &&
        focusedRow !== undefined &&
        focusedCell.columnIndex === columnCount &&
        (key === "Enter" || key === " ")
      ) {
        event.preventDefault();
        const anchor =
          gridRef.current?.querySelector<HTMLElement>(
            cellSelector(focusedCell.rowIndex, columnCount)
          ) ?? (event.target instanceof Element ? event.target : null);
        openRowMenu(getRowId(focusedRow), anchor, rowActions(focusedRow), rowMenuLabel(focusedRow));
        return;
      }
      const focusedColumn =
        focusedCell.rowIndex > 0 && focusedCell.columnIndex < columnCount
          ? visibleColumns[focusedCell.columnIndex]?.column
          : undefined;
      if (
        !readOnly &&
        focusedEntry !== undefined &&
        focusedEntry.type === "row" &&
        focusedCell.rowIndex > 0 &&
        focusedColumn !== undefined &&
        focusedColumn.id !== SELECTION_COLUMN_ID &&
        focusedColumn.editor !== undefined &&
        (key === "Enter" || key === "F2")
      ) {
        if (key === "Enter" && isIgnoredKeyEvent(event.nativeEvent)) {
          event.continuePropagation();
          return;
        }
        event.preventDefault();
        startEditing(focusedCell.rowIndex, focusedEntry, focusedColumn, focusedCell.columnIndex);
        return;
      }
      const targetInInput =
        event.target instanceof Element &&
        event.target.closest("input, textarea, select, [contenteditable='true']") !== null;
      if (typeaheadEnabled && !targetInInput && handleTypeahead(event)) {
        event.preventDefault();
        return;
      }
      if (key === " " && selectable && !event.altKey && !event.ctrlKey && !event.metaKey) {
        if (focusedCell.rowIndex === 0) {
          if (activeColumnIndex === 0) {
            event.preventDefault();
            togglePageSelection();
            return;
          }
        } else {
          const entry = gridEntries[focusedCell.rowIndex - 1];
          if (entry?.type === "row") {
            event.preventDefault();
            toggleRowSelection(entry.id);
            return;
          }
        }
      }
      if (key === "ArrowDown" && event.altKey) {
        if (focusedCell.rowIndex === 0) {
          const column = visibleColumns[activeColumnIndex]?.column;
          if (column !== undefined && !readOnly && columnControls) {
            event.preventDefault();
            openColumnMenu(column.id);
            return;
          }
        }
        event.continuePropagation();
        return;
      }
      if (
        treeMode &&
        focusedRow !== undefined &&
        focusedCell.columnIndex === firstDataColumnIndex &&
        (key === "ArrowLeft" || key === "ArrowRight") &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        const treeMeta = treeRowsById.get(getRowId(focusedRow));
        if (treeMeta !== undefined) {
          const expandable = treeMeta.hasChildren || hasChildren?.(focusedRow) === true;
          const expanded = expandable && expandedIds.has(treeMeta.id);
          if (key === "ArrowRight") {
            if (expandable && !expanded) {
              event.preventDefault();
              toggleExpanded(treeMeta.id);
              return;
            }
            if (expandable && expanded) {
              const nextEntry = gridEntries[focusedCell.rowIndex];
              const nextMeta =
                nextEntry?.type === "row" ? treeRowsById.get(nextEntry.id) : undefined;
              if (
                nextMeta !== undefined &&
                nextMeta.depth === treeMeta.depth + 1 &&
                moveFocus(focusedCell.rowIndex + 1, focusedCell.columnIndex)
              ) {
                event.preventDefault();
                return;
              }
            }
          }
          if (key === "ArrowLeft") {
            if (expandable && expanded) {
              event.preventDefault();
              toggleExpanded(treeMeta.id);
              return;
            }
            if (treeMeta.depth > 0) {
              const parentId = getParentId?.(focusedRow) ?? null;
              if (parentId !== null) {
                const parentIndex = gridEntries.findIndex(
                  (entry) => entry.type === "row" && entry.id === parentId
                );
                if (parentIndex !== -1) {
                  if (moveFocus(parentIndex + 1, focusedCell.columnIndex)) {
                    event.preventDefault();
                  }
                  return;
                }
              }
            }
          }
        }
      }
      if (
        groupByColumnId !== null &&
        focusedEntry !== undefined &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        if (focusedEntry.type === "group" && key === "Enter") {
          event.preventDefault();
          toggleGroupExpanded(focusedEntry.key);
          return;
        }
        if (
          focusedCell.columnIndex === firstDataColumnIndex &&
          (key === "ArrowLeft" || key === "ArrowRight")
        ) {
          if (focusedEntry.type === "group") {
            if (key === "ArrowRight") {
              if (!focusedEntry.expanded) {
                event.preventDefault();
                toggleGroupExpanded(focusedEntry.key);
                return;
              }
              const nextEntry = gridEntries[focusedCell.rowIndex];
              if (
                nextEntry?.type === "row" &&
                nextEntry.groupKey === focusedEntry.key &&
                moveFocus(focusedCell.rowIndex + 1, focusedCell.columnIndex)
              ) {
                event.preventDefault();
                return;
              }
            }
            if (key === "ArrowLeft" && focusedEntry.expanded) {
              event.preventDefault();
              toggleGroupExpanded(focusedEntry.key);
              return;
            }
          } else if (key === "ArrowLeft" && focusedEntry.groupKey !== undefined) {
            const groupIndex = gridEntries.findIndex(
              (entry) => entry.type === "group" && entry.key === focusedEntry.groupKey
            );
            if (groupIndex !== -1 && moveFocus(groupIndex + 1, focusedCell.columnIndex)) {
              event.preventDefault();
              return;
            }
          }
        }
      }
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
      if (key === "Enter" || key === " ") {
        if (focusedCell.rowIndex === 0) {
          const column = visibleColumns[activeColumnIndex]?.column;
          if (
            column !== undefined &&
            canSort(column) &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey
          ) {
            event.preventDefault();
            cycleSort(column, event.shiftKey);
            return;
          }
        }
        if (
          showMore !== undefined &&
          focusedCell.rowIndex === rowCount + 1 &&
          (key === "Enter" || key === " ")
        ) {
          event.preventDefault();
          showMore.onPress();
          return;
        }
        if (
          key === "Enter" &&
          onRowAction !== undefined &&
          focusedRow !== undefined &&
          focusedCell.columnIndex < columnCount &&
          visibleColumns[activeColumnIndex]?.column.id !== SELECTION_COLUMN_ID
        ) {
          event.preventDefault();
          onRowAction(focusedRow);
          return;
        }
        event.continuePropagation();
        return;
      }
      if (key === "Home" || key === "End") {
        if (event.altKey || event.shiftKey) {
          event.continuePropagation();
          return;
        }
        const toGridEdge = event.ctrlKey || event.metaKey;
        const rowIndex = toGridEdge
          ? key === "Home"
            ? focusedCell.rowIndex === 0
              ? 0
              : 1
            : bodyRowCount
          : focusedCell.rowIndex;
        const columnIndex = key === "Home" ? 0 : maxColumnIndex(rowIndex);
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

  const handleCellFocus = (rowIndex: number, columnIndex: number) => {
    setFocusedCell((current) =>
      current.rowIndex === rowIndex && current.columnIndex === columnIndex
        ? current
        : { rowIndex, columnIndex }
    );
  };

  const menuColumn =
    menuColumnId === null || !columnControls
      ? undefined
      : visibleColumns.find((entry) => entry.column.id === menuColumnId);

  const handleExport = async () => {
    try {
      const csv = await exportCsvAsync({
        rows: [...rows],
        columns: [...columns],
        getRowId,
        filter: view.filter,
        sort: effectiveSort,
        locale,
        selection: selection.kind === "ids" ? { kind: "ids", ids: selectedIds } : selection,
        headers: Object.fromEntries(columns.map((column) => [column.id, column.header])),
        visibleColumnIds: modelColumns.map((entry) => entry.column.id),
      });
      if (onExport !== undefined) {
        onExport(csv);
        return;
      }
      const filename = `${label.replace(/[\\/:*?"<>|]/g, "-")}.csv`;
      if (await saveCsvFile(filename, csv)) toast.success(t("dataTable.exportSuccess"));
    } catch (error) {
      console.error("CSV export failed:", error);
      toast.error(t("dataTable.exportFailed"));
    }
  };

  useItemCommands(
    tableScopeRef,
    [
      {
        commandId: "dataTable.focusFilter",
        isDisabled: !toolbar,
        onAction: () => searchInputRef.current?.focus(),
      },
      {
        commandId: "dataTable.selectAll",
        isDisabled: !selectable,
        onAction: handleSelectAllMatching,
      },
      {
        commandId: "dataTable.clearSelection",
        isDisabled: selectionCount === 0,
        onAction: handleClearSelection,
      },
      {
        commandId: "dataTable.toggleDensity",
        isDisabled: !toolbar,
        onAction: () =>
          setView(tableId, { density: view.density === "compact" ? "comfortable" : "compact" }),
      },
      {
        commandId: "dataTable.export",
        isDisabled: !toolbar,
        onAction: handleExport,
      },
      {
        commandId: "dataTable.resetView",
        isDisabled: !toolbar && !columnControls,
        onAction: () => resetView(tableId),
      },
      {
        commandId: "dataTable.openColumnMenu",
        isDisabled: !columnControls,
        onAction: () => {
          const column = visibleColumns[activeColumnIndex]?.column;
          if (column !== undefined) openColumnMenu(column.id);
        },
      },
    ],
    { enabled: !readOnly }
  );

  return (
    <>
      <div ref={tableScopeRef} className="contents">
        {readOnly || !toolbar ? null : (
          <DataTableToolbar
            columns={columns}
            rows={rows}
            filter={view.filter}
            onFilterChange={(filter) => setView(tableId, { filter })}
            searchInputRef={searchInputRef}
            onExport={handleExport}
            onResetView={() => resetView(tableId)}
          />
        )}
        <DataTableBulkBar
          selectedCount={selectionCount}
          matchingCount={manual ? reportedTotal : displayedRowCount}
          allMatchingSelected={allMatchingSelected}
          offerSelectAllMatching={offerSelectAllMatching}
          actions={bulkActions ?? []}
          onSelectAllMatching={handleSelectAllMatching}
          onClearSelection={handleClearSelection}
          onAction={handleBulkAction}
        />
        <p role="status" aria-live="polite" className="sr-only">
          {t("dataTable.rowCount", { shown: rowCount, total: reportedTotal })}
          {selectionCount > 0 ? ` ${t("dataTable.selected", { count: selectionCount })}` : ""}
        </p>
        <div
          ref={gridRef}
          {...(readOnly ? {} : tableProps)}
          className={`${plain ? "" : "rounded-lg border border-border bg-card "}text-sm text-foreground ${className ?? ""}`}
          {...(readOnly ? {} : keyboardProps)}
        >
          {columnResize.resizingColumnId === null ? null : (
            <p
              role="status"
              data-resize-hint=""
              className="border-b border-border px-2 py-1 text-xs text-muted-foreground"
            >
              {t("dataTable.resizeHint")}
            </p>
          )}
          <div
            ref={scrollRef}
            {...(readOnly ? tableProps : {})}
            tabIndex={scrollsByKeyboard ? 0 : undefined}
            className={`${isPaged ? scrollerOverflow : `max-h-[60vh] ${scrollerOverflow}`} ${
              scrollsByKeyboard
                ? "rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                : ""
            }`}
            style={tableMaxHeight === null ? undefined : { maxHeight: tableMaxHeight }}
          >
            {/* biome-ignore lint/a11y/useSemanticElements: the grid is virtualized and uses div markup. */}
            {/* biome-ignore lint/a11y/useFocusableInteractive: grid cells take focus, not the row. */}
            <div
              role="row"
              aria-rowindex={1}
              ref={setHeaderOwnerRef}
              {...headerMenuProps}
              className={
                headerVisible
                  ? `sticky top-0 z-20 flex border-b border-border ${plain ? "bg-background" : "bg-card"}`
                  : "sr-only"
              }
              style={headerVisible ? { height: headerRowHeight, minWidth: totalWidth } : undefined}
            >
              {visibleColumns.map((entry, columnIndex) => {
                const column = entry.column;
                if (column.id === SELECTION_COLUMN_ID) {
                  return (
                    <SelectionHeaderCell
                      key={column.id}
                      focused={
                        headerVisible &&
                        displayedFocusedRow === 0 &&
                        activeColumnIndex === columnIndex
                      }
                      checked={pageFullySelected}
                      indeterminate={pagePartiallySelected}
                      label={t("dataTable.selectPage")}
                      width={entry.width}
                      rowHeight={headerRowHeight}
                      plain={plain}
                      pin={pinLayout.get(column.id)}
                      onCheckedChange={togglePageSelection}
                      onFocusCell={(nextColumnIndex) => handleCellFocus(0, nextColumnIndex)}
                      registerRef={(node) => {
                        if (node === null) headerCellRefs.current.delete(column.id);
                        else headerCellRefs.current.set(column.id, node);
                      }}
                    />
                  );
                }
                const sortIndex = effectiveSort.findIndex((sort) => sort.columnId === column.id);
                const sortEntry = sortIndex === -1 ? undefined : effectiveSort[sortIndex];
                const sortDirection = sortEntry?.direction;
                const sortAnnouncement =
                  sortEntry === undefined
                    ? undefined
                    : effectiveSort.length > 1
                      ? t("dataTable.sortPosition", {
                          direction:
                            sortEntry.direction === "asc"
                              ? t("dataTable.sortedAscending")
                              : t("dataTable.sortedDescending"),
                          position: sortIndex + 1,
                        })
                      : sortEntry.direction === "asc"
                        ? t("dataTable.sortedAscending")
                        : t("dataTable.sortedDescending");
                return (
                  <HeaderCell
                    key={column.id}
                    columnIndex={columnIndex}
                    label={column.header}
                    focused={
                      headerVisible &&
                      displayedFocusedRow === 0 &&
                      activeColumnIndex === columnIndex
                    }
                    readOnly={readOnly}
                    width={entry.width}
                    rowHeight={headerRowHeight}
                    pin={pinLayout.get(column.id)}
                    plain={plain}
                    alignEnd={column.align === "end"}
                    afterEnd={startsAfterEnd(visibleColumns, columnIndex)}
                    headerHidden={column.headerHidden === true}
                    sortable={!readOnly && canSort(column)}
                    sortDirection={readOnly ? undefined : sortDirection}
                    ariaSort={
                      !readOnly && sortEntry !== undefined && effectiveSort.length === 1
                        ? sortEntry.direction === "asc"
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                    sortAnnouncement={readOnly ? undefined : sortAnnouncement}
                    triggerLabel={t("dataTable.columnOptions", { column: column.header })}
                    menuOpen={!readOnly && menuColumnId === column.id}
                    resizing={columnResize.resizingColumnId === column.id}
                    resizeAnnouncement={
                      columnResize.resizingColumnId === column.id
                        ? t("dataTable.resizingColumn", {
                            column: column.header,
                            width: entry.width,
                          })
                        : undefined
                    }
                    onFocusCell={(nextColumnIndex) => handleCellFocus(0, nextColumnIndex)}
                    onActivate={() => cycleSort(column, false)}
                    onOpenMenu={
                      readOnly || !columnControls || plain
                        ? undefined
                        : () => toggleColumnMenu(column.id)
                    }
                    onEndResize={columnResize.endResize}
                    onResizeTo={
                      readOnly || !columnControls || column.id === lastDataColumnId
                        ? undefined
                        : (nextWidth) => setColumnWidth(column.id, nextWidth)
                    }
                    onPointerColumn={() => {
                      pressedHeaderColumnRef.current = column.id;
                    }}
                    registerRef={(node) => {
                      if (node === null) headerCellRefs.current.delete(column.id);
                      else headerCellRefs.current.set(column.id, node);
                    }}
                  />
                );
              })}
              {!hasActionsColumn ? null : (
                // biome-ignore lint/a11y/useSemanticElements: the grid is virtualized and uses div markup.
                <div
                  role="columnheader"
                  data-row-index={0}
                  data-col-index={columnCount}
                  tabIndex={-1}
                  onPointerDownCapture={clearPressedColumn}
                  onContextMenuCapture={clearPressedColumn}
                  className="flex shrink-0 items-center justify-center overflow-hidden px-1 text-xs font-medium text-muted-foreground"
                  style={{ width: actionsWidth, height: headerRowHeight - 1 }}
                >
                  <span className={plain ? "sr-only" : "truncate"}>
                    {t("dataTable.actionsHeader")}
                  </span>
                </div>
              )}
            </div>
            {displayedEntries.length === 0 && showMore === undefined ? (
              readOnly ? null : (
                <div
                  className="flex flex-col items-center gap-2 p-6 text-sm text-muted-foreground"
                  style={{ minWidth: totalWidth }}
                >
                  <p>{t("dataTable.noRowsMatch")}</p>
                  <button
                    type="button"
                    data-command-exempt="Data Table Commands land in the Commands ticket"
                    onClick={() => setView(tableId, { filter: emptyFilterModel() })}
                    className="inline-flex items-center justify-center rounded-lg bg-muted px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/80 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 pointer-coarse:min-h-10"
                  >
                    {t("dataTable.clearFilters")}
                  </button>
                </div>
              )
            ) : (
              // biome-ignore lint/a11y/useSemanticElements: the grid body is a virtualized positioned div.
              <div
                role="rowgroup"
                style={{
                  position: "relative",
                  height: virtualizer.getTotalSize(),
                  minWidth: totalWidth,
                }}
              >
                {virtualItems.map((virtualItem) => {
                  if (showMore !== undefined && virtualItem.index === rowCount) {
                    return (
                      <ShowMoreRow
                        key="__data_table_show_more__"
                        rowIndex={rowCount + 1}
                        dataIndex={virtualItem.index}
                        offset={virtualItem.start}
                        width={totalWidth}
                        rowHeight={rowHeight}
                        colSpan={columnCount + (!hasActionsColumn ? 0 : 1)}
                        focused={
                          focusedCell.rowIndex === rowCount + 1 && focusedCell.columnIndex === 0
                        }
                        label={showMore.label}
                        measureElement={measureElement}
                        onFocusCell={handleCellFocus}
                        onPress={showMore.onPress}
                      />
                    );
                  }
                  const entry = gridEntries[virtualItem.index];
                  if (entry === undefined) return null;
                  const rowIndex = virtualItem.index + 1;
                  if (entry.type === "group") {
                    const groupValue = entry.key === "" ? t("dataTable.groupEmpty") : entry.key;
                    return (
                      <DataTableRowMenu
                        key={`group:${entry.key}:${virtualItem.index}`}
                        rowId={entry.key}
                        rowIndex={rowIndex}
                        dataIndex={virtualItem.index}
                        rowHeight={rowHeight}
                        offset={virtualItem.start}
                        measureElement={measureElement}
                        level={1}
                        expanded={entry.expanded}
                        actionsLabel={t("dataTable.rowActions")}
                        actionsColumnIndex={columnCount}
                        showActionsCell={hasActionsColumn}
                        actionsWidth={actionsWidth}
                        fitColumns={fitColumns}
                        plain={plain}
                        isLastRow={virtualItem.index === bodyRowCount - 1}
                        focused={false}
                        onFocusCell={handleCellFocus}
                        menuOpen={false}
                        onOpenMenu={openRowMenu}
                      >
                        {visibleColumns.map((columnEntry, columnIndex) => {
                          const column = columnEntry.column;
                          const isSelectionCell = column.id === SELECTION_COLUMN_ID;
                          const isLeadCell =
                            !isSelectionCell && columnIndex === firstDataColumnIndex;
                          const aggregateValues = (aggregations ?? [])
                            .filter((spec) => spec.columnId === column.id)
                            .map((spec) =>
                              formatAggregate(
                                numberFormatter,
                                entry.aggregates[`${column.id}:${spec.fn}`]
                              )
                            )
                            .filter((text) => text !== "");
                          const hasContent = isLeadCell || aggregateValues.length > 0;
                          return (
                            <GridCell
                              key={column.id}
                              rowIndex={rowIndex}
                              columnIndex={columnIndex}
                              focused={
                                focusedCell.rowIndex === rowIndex &&
                                focusedCell.columnIndex === columnIndex
                              }
                              readOnly={readOnly}
                              width={columnEntry.width}
                              rowHeight={rowHeight}
                              pin={pinLayout.get(column.id)}
                              centered={isSelectionCell}
                              alignEnd={column.align === "end"}
                              afterEnd={startsAfterEnd(visibleColumns, columnIndex)}
                              plain={plain}
                              control={column.control === true}
                              ringsRow={plain && columnIndex === leadColumnIndex}
                              onFocusCell={handleCellFocus}
                            >
                              {isSelectionCell || !hasContent ? null : (
                                <span className="flex min-w-0 items-center gap-1">
                                  {isLeadCell ? (
                                    <>
                                      <span className="truncate">{groupValue}</span>
                                      <span className="ml-auto inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                                        {t("dataTable.groupCount", { count: entry.count })}
                                      </span>
                                    </>
                                  ) : null}
                                  {aggregateValues.length > 0 ? (
                                    <span className="truncate">{aggregateValues.join(" ")}</span>
                                  ) : null}
                                </span>
                              )}
                            </GridCell>
                          );
                        })}
                      </DataTableRowMenu>
                    );
                  }
                  const row = entry.row;
                  const rowId = entry.id;
                  const treeMeta = treeMode ? treeRowsById.get(rowId) : undefined;
                  const treeExpandable =
                    treeMeta !== undefined && (treeMeta.hasChildren || hasChildren?.(row) === true);
                  const treeExpanded = treeExpandable && expandedIds.has(rowId);
                  const rowLevel =
                    treeMeta !== undefined
                      ? treeMeta.depth + 1
                      : entry.groupKey === undefined
                        ? undefined
                        : 2;
                  return (
                    <DataTableRowMenu
                      key={rowId}
                      rowId={rowId}
                      rowIndex={rowIndex}
                      dataIndex={virtualItem.index}
                      rowHeight={rowHeight}
                      offset={virtualItem.start}
                      measureElement={measureElement}
                      level={rowLevel}
                      expanded={treeExpandable ? treeExpanded : undefined}
                      selected={selectable ? selectedSet.has(rowId) : undefined}
                      actions={rowActions === undefined ? undefined : rowActions(row)}
                      actionsLabel={rowMenuLabel(row)}
                      actionsColumnIndex={columnCount}
                      showActionsCell={hasActionsColumn}
                      actionsWidth={actionsWidth}
                      fitColumns={fitColumns}
                      plain={plain}
                      isLastRow={virtualItem.index === bodyRowCount - 1}
                      focused={
                        focusedCell.rowIndex === rowIndex && focusedCell.columnIndex === columnCount
                      }
                      onFocusCell={handleCellFocus}
                      menuOpen={rowMenu?.rowId === rowId}
                      onOpenMenu={openRowMenu}
                    >
                      {visibleColumns.map((entry, columnIndex) => {
                        const column = entry.column;
                        const isSelectionCell = column.id === SELECTION_COLUMN_ID;
                        const isTreeLeadCell =
                          treeMeta !== undefined &&
                          !isSelectionCell &&
                          columnIndex === firstDataColumnIndex;
                        const activeEditing =
                          editingCell !== null &&
                          editingCell.rowId === rowId &&
                          editingCell.columnId === column.id
                            ? editingCell
                            : null;
                        const cellContent =
                          activeEditing !== null ? (
                            <DataTableCellEditor
                              column={column}
                              value={activeEditing.value}
                              error={activeEditing.error ?? undefined}
                              pending={activeEditing.pending}
                              focusToken={activeEditing.focusToken}
                              onCommit={commitEditing}
                              onCancel={cancelEditing}
                              onChangeDraft={changeEditingValue}
                            />
                          ) : isSelectionCell ? (
                            <CellCheckbox
                              checked={selectedSet.has(rowId)}
                              label={t("dataTable.selectRow")}
                              onChange={() => toggleRowSelection(rowId)}
                            />
                          ) : column.cell ? (
                            column.cell(row)
                          ) : (
                            formatCell(column, cellValue(column, row), formatContext)
                          );
                        return (
                          <GridCell
                            key={column.id}
                            rowIndex={rowIndex}
                            columnIndex={columnIndex}
                            focused={
                              focusedCell.rowIndex === rowIndex &&
                              focusedCell.columnIndex === columnIndex
                            }
                            readOnly={readOnly}
                            width={entry.width}
                            rowHeight={rowHeight}
                            pin={pinLayout.get(column.id)}
                            indent={isTreeLeadCell ? treeMeta?.depth : undefined}
                            centered={isSelectionCell}
                            alignEnd={column.align === "end"}
                            afterEnd={startsAfterEnd(visibleColumns, columnIndex)}
                            plain={plain}
                            control={column.control === true}
                            ringsRow={plain && columnIndex === leadColumnIndex}
                            rich={column.rich === true || activeEditing !== null}
                            editing={activeEditing !== null}
                            busy={activeEditing?.pending === true}
                            onActivate={
                              onRowAction === undefined || isSelectionCell
                                ? undefined
                                : () => onRowAction(row)
                            }
                            onStartEdit={
                              readOnly || isSelectionCell || column.editor === undefined
                                ? undefined
                                : () =>
                                    startEditing(rowIndex, { id: rowId, row }, column, columnIndex)
                            }
                            onFocusCell={handleCellFocus}
                          >
                            {isTreeLeadCell && treeMeta !== undefined ? (
                              <span className="flex min-w-0 items-center gap-1">
                                {treeExpandable ? (
                                  <span
                                    data-disclosure=""
                                    aria-hidden="true"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      toggleExpanded(rowId);
                                    }}
                                    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                                  >
                                    {treeExpanded ? (
                                      <ChevronDown className="h-4 w-4" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4" />
                                    )}
                                  </span>
                                ) : (
                                  <span
                                    aria-hidden="true"
                                    className="inline-flex h-4 w-4 shrink-0"
                                  />
                                )}
                                <span className={column.rich === true ? "min-w-0" : "truncate"}>
                                  {cellContent}
                                </span>
                                {treeExpandable && !treeExpanded && treeMeta.matchCount > 0 ? (
                                  <span className="ml-auto inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                                    {t("dataTable.matchCount", { count: treeMeta.matchCount })}
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              cellContent
                            )}
                          </GridCell>
                        );
                      })}
                    </DataTableRowMenu>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
      {isPaged ? (
        <DataTablePager
          page={currentPage}
          pageCount={pageCount}
          onPageChange={setPage}
          pageSize={pageSize}
          pageSizeLabel={pageSizeLabel}
          pageSizeOptions={pageSizeOptions}
          onPageSizeChange={onPageSizeChange}
        />
      ) : null}
      <ItemActionsPopover
        triggerRef={menuAnchorRef}
        label={t("dataTable.columnOptions", { column: menuColumn?.column.header ?? "" })}
        actions={menuColumn === undefined ? [] : buildMenuActions(menuColumn)}
        isOpen={menuColumn !== undefined}
        onOpenChange={(open) => {
          if (!open) setMenuColumnId(null);
        }}
      />
      <ItemActionsPopover
        triggerRef={rowMenuAnchorRef}
        label={rowMenu?.label ?? t("dataTable.rowActions")}
        actions={rowMenu === null ? [] : rowMenu.actions}
        isOpen={rowMenu !== null}
        onOpenChange={(open) => {
          if (!open) setRowMenu(null);
        }}
      />
    </>
  );
}
