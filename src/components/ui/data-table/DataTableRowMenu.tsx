import { useCallback, useMemo, useRef } from "react";
import type { MouseEvent, PointerEvent, ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { useFocusRing } from "react-aria";
import type { ItemAction } from "@/components/ui";
import type { RowId } from "@/features/data-table";
import { useItemContextMenu } from "@/hooks";

export const ROW_ACTIONS_COLUMN_WIDTH = 80;
const COMMAND_EXEMPT = "Data Table Commands land in the Commands ticket";

function closestCell(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest('[role="gridcell"]') : null;
}

function rowClassName(plain: boolean, isLastRow: boolean): string {
  if (!plain) return "absolute top-0 left-0 flex w-full border-b border-border";
  const rule = isLastRow ? "" : "border-b border-border/60 hover:border-transparent";
  return `absolute top-0 left-0 flex w-full hover:rounded-lg hover:bg-card has-data-row-focus:rounded-lg has-data-row-focus:ring-2 has-data-row-focus:ring-inset has-data-row-focus:ring-primary ${rule}`;
}

interface DataTableRowMenuProps {
  rowId: RowId;
  rowIndex: number;
  dataIndex: number;
  rowHeight: number;
  offset: number;
  measureElement: (node: HTMLDivElement | null) => void;
  level?: number;
  expanded?: boolean;
  selected?: boolean;
  actions?: ItemAction[];
  actionsLabel: string;
  actionsColumnIndex: number;
  actionsWidth?: number;
  fitColumns?: boolean;
  plain?: boolean;
  isLastRow?: boolean;
  showActionsCell?: boolean;
  focused: boolean;
  onFocusCell: (rowIndex: number, columnIndex: number) => void;
  menuOpen: boolean;
  onOpenMenu: (rowId: RowId, anchor: Element | null, actions: ItemAction[], label: string) => void;
  children: ReactNode;
}

export function DataTableRowMenu({
  rowId,
  rowIndex,
  dataIndex,
  rowHeight,
  offset,
  measureElement,
  level,
  expanded,
  selected,
  actions,
  actionsLabel,
  actionsColumnIndex,
  actionsWidth = ROW_ACTIONS_COLUMN_WIDTH,
  fitColumns = false,
  plain = false,
  isLastRow = false,
  showActionsCell = true,
  focused,
  onFocusCell,
  menuOpen,
  onOpenMenu,
  children,
}: DataTableRowMenuProps) {
  const { isFocusVisible, focusProps } = useFocusRing();
  const rowRef = useRef<HTMLDivElement>(null);
  const lastCellRef = useRef<Element | null>(null);

  const requestOpen = (source: "pointer" | "keyboard" | "long-press") => {
    if (actions === undefined) return;
    const active = document.activeElement;
    let target: Element | null = null;
    if (source === "keyboard" && active instanceof Element && rowRef.current?.contains(active)) {
      target = active;
    }
    if (target === null) target = lastCellRef.current;
    if (target === null || !rowRef.current?.contains(target)) target = rowRef.current;
    onOpenMenu(rowId, target, actions, actionsLabel);
  };

  const { itemProps, setOwnerRef } = useItemContextMenu({
    onOpen: requestOpen,
    isDisabled: actions === undefined,
  });

  const setRowRef = useCallback(
    (node: HTMLDivElement | null) => {
      rowRef.current = node;
      setOwnerRef(node);
      measureElement(node);
    },
    [setOwnerRef, measureElement]
  );

  const mergedProps = useMemo(
    () => ({
      ...itemProps,
      onPointerDownCapture: (event: PointerEvent<HTMLDivElement>) => {
        lastCellRef.current = closestCell(event.target);
        itemProps.onPointerDownCapture(event);
      },
      onContextMenuCapture: (event: MouseEvent<HTMLDivElement>) => {
        lastCellRef.current = closestCell(event.target);
      },
    }),
    [itemProps]
  );

  const openFromButton = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (actions === undefined) return;
    lastCellRef.current = closestCell(event.currentTarget);
    onOpenMenu(rowId, lastCellRef.current, actions, actionsLabel);
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: virtualized rows are absolutely positioned divs.
    // biome-ignore lint/a11y/useFocusableInteractive: grid cells take focus, not the row.
    <div
      ref={setRowRef}
      role="row"
      aria-rowindex={rowIndex + 1}
      aria-level={level}
      aria-expanded={expanded}
      aria-selected={selected}
      data-row-id={rowId}
      data-index={dataIndex}
      {...mergedProps}
      className={rowClassName(plain, isLastRow)}
      style={{ minHeight: rowHeight, transform: `translateY(${offset}px)` }}
    >
      {children}
      {actions === undefined || !showActionsCell ? null : (
        // biome-ignore lint/a11y/useSemanticElements: the grid is virtualized and uses div markup.
        <div
          role="gridcell"
          data-row-index={rowIndex}
          data-col-index={actionsColumnIndex}
          tabIndex={focused ? 0 : -1}
          {...focusProps}
          onFocus={(event) => {
            focusProps.onFocus?.(event);
            onFocusCell(rowIndex, actionsColumnIndex);
          }}
          className={`flex shrink-0 items-center justify-center overflow-hidden px-1 outline-none ${
            isFocusVisible ? "ring-2 ring-inset ring-primary" : ""
          }`}
          style={{ width: actionsWidth, minHeight: rowHeight - 1 }}
        >
          {actions.length === 0 ? null : (
            <button
              type="button"
              data-command-exempt={COMMAND_EXEMPT}
              aria-label={actionsLabel}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              tabIndex={-1}
              onKeyDown={(event) => event.stopPropagation()}
              onClick={openFromButton}
              className={`inline-flex shrink-0 items-center justify-center rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                fitColumns
                  ? "pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  : "pointer-coarse:min-h-10 pointer-coarse:min-w-10"
              }`}
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
