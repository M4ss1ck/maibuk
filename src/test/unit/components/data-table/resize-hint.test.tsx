import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

const RESIZE_HINT = "Resize with ← and →, Shift for bigger steps, Enter or Esc to finish";

const STRINGS: Record<string, string> = {
  "common.yes": "Yes",
  "common.no": "No",
  "dataTable.columnOptions": "Column options for {{column}}",
  "dataTable.rowActions": "Row actions",
  "dataTable.actionsHeader": "Actions",
  "dataTable.sortAscending": "Sort ascending",
  "dataTable.sortDescending": "Sort descending",
  "dataTable.clearSort": "Clear sort",
  "dataTable.moveLeft": "Move left",
  "dataTable.moveRight": "Move right",
  "dataTable.pinLeft": "Pin left",
  "dataTable.pinRight": "Pin right",
  "dataTable.unpin": "Unpin",
  "dataTable.hideColumn": "Hide",
  "dataTable.wider": "Wider",
  "dataTable.narrower": "Narrower",
  "dataTable.resizeColumn": "Resize column",
  "dataTable.resizeHint": RESIZE_HINT,
  "dataTable.resizingColumn": "Resizing {{column}}: {{width}} px",
  "dataTable.sortedAscending": "Sorted ascending",
  "dataTable.sortedDescending": "Sorted descending",
  "dataTable.sortPosition": "{{direction}}, sort {{position}}",
  "dataTable.search": "Search",
  "dataTable.searchPlaceholder": "Search rows",
  "dataTable.filters": "Filters",
  "dataTable.filtersActive": "Filters, {{count}} active",
  "dataTable.clearFilters": "Clear filters",
  "dataTable.rowCount": "{{shown}} of {{total}} rows",
  "dataTable.noRowsMatch": "No rows match",
  "dataTable.selectPage": "Select all rows on this page",
  "dataTable.selected_one": "{{count}} selected",
  "dataTable.selected_other": "{{count}} selected",
  "dataTable.selectAllMatching": "Select all {{count}} matching",
  "dataTable.allMatchingSelected": "All {{count}} matching selected",
  "dataTable.clearSelection": "Clear selection",
  "dataTable.selectionBar": "Selection actions",
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string | number>) =>
      (STRINGS[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
        String(params?.[name] ?? "")
      ),
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const ROW_HEIGHT = 44;
const VIEWPORT_HEIGHT = 440;
const TABLE_ID = "test.resize-hint";
const LABEL = "Files";

let restoreVirtualizer = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({
    rowHeight: ROW_HEIGHT,
    height: VIEWPORT_HEIGHT,
    width: 800,
  });
  if (typeof HTMLElement.prototype.setPointerCapture !== "function") {
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
  }
  if (typeof HTMLElement.prototype.releasePointerCapture !== "function") {
    Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
  }
});
afterAll(() => {
  restoreVirtualizer();
});

interface TestRow {
  id: string;
  name: string;
  size: number;
}

const ROWS: TestRow[] = [
  { id: "row-1", name: "Alpha", size: 1 },
  { id: "row-2", name: "Beta", size: 2 },
  { id: "row-3", name: "Gamma", size: 3 },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name, width: 160 },
  { id: "size", kind: "number", header: "Size", value: (row) => row.size, width: 64 },
];

function renderTable(options: { selectable?: boolean } = {}) {
  const { selectable = false } = options;
  return render(
    <DataTable
      tableId={TABLE_ID}
      label={LABEL}
      columns={COLUMNS}
      rows={ROWS}
      getRowId={(row) => row.id}
      locale="en"
      selectable={selectable}
    />
  );
}

async function findGrid(): Promise<HTMLElement> {
  return screen.findByRole("grid", { name: LABEL });
}

function headerCells(grid: HTMLElement): HTMLElement[] {
  return within(grid).getAllByRole("columnheader");
}

function headerWidth(grid: HTMLElement, columnIndex: number): number {
  return Number.parseFloat(headerCells(grid)[columnIndex]?.style.width ?? "");
}

async function tabIntoGrid(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  for (let step = 0; step < 20; step += 1) {
    await user.tab();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('[role="grid"]') !== null) return;
  }
  throw new Error("Tab never reached the grid");
}

async function focusHeader(
  user: ReturnType<typeof userEvent.setup>,
  grid: HTMLElement,
  columnIndex: number
): Promise<HTMLElement> {
  await tabIntoGrid(user);
  await user.keyboard("{ArrowUp}");
  for (let step = 0; step < columnIndex; step += 1) await user.keyboard("{ArrowRight}");
  const header = headerCells(grid)[columnIndex];
  if (!header) throw new Error(`Header ${columnIndex} is missing`);
  expect(header).toHaveFocus();
  return header;
}

async function chooseMenuItem(
  user: ReturnType<typeof userEvent.setup>,
  name: string
): Promise<void> {
  const entry = await screen.findByRole("menuitem", { name });
  for (let step = 0; step < 20 && document.activeElement !== entry; step += 1) {
    await user.keyboard("{ArrowDown}");
  }
  expect(entry).toHaveFocus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

describe("DataTable column resize hint", () => {
  it("shows the hint while resizing from the column menu and hides it on Enter", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    expect(screen.queryByText(RESIZE_HINT)).not.toBeInTheDocument();
    const header = await focusHeader(user, grid, 0);

    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await screen.findByRole("menu");
    await waitFor(() => {
      const menu = screen.getByRole("menu");
      const items = within(menu).getAllByRole("menuitem");
      expect(items.some((item) => item === document.activeElement)).toBe(true);
    });
    await chooseMenuItem(user, "Resize column");
    await waitFor(() => expect(header).toHaveFocus());

    const hint = screen.getByText(RESIZE_HINT);
    expect(hint).toBeVisible();
    expect(hint).toHaveAttribute("role", "status");

    await user.keyboard("{Enter}");

    await waitFor(() => expect(screen.queryByText(RESIZE_HINT)).not.toBeInTheDocument());
  });
});

describe("DataTable column resize handle", () => {
  it("widens on pointer drag, stores the width, clamps at 48, and never sorts", async () => {
    renderTable();
    const grid = await findGrid();
    const header = headerCells(grid)[0];
    if (!header) throw new Error("Missing first header");
    const handle = header.querySelector<HTMLElement>("[data-resize-handle]");
    expect(handle).not.toBeNull();
    if (!handle) throw new Error("Missing resize handle");
    const before = headerWidth(grid, 0);

    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 200 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 240 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 240 });

    expect(headerWidth(grid, 0)).toBe(before + 40);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({
      name: before + 40,
    });

    fireEvent.click(handle);
    expect(headerCells(grid)[0]).not.toHaveAttribute("aria-sort");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort).toEqual([]);

    const draggedHandle = headerCells(grid)[0]?.querySelector<HTMLElement>("[data-resize-handle]");
    if (!draggedHandle) throw new Error("Missing resize handle after drag");
    fireEvent.pointerDown(draggedHandle, { pointerId: 2, clientX: 200 });
    fireEvent.pointerMove(draggedHandle, { pointerId: 2, clientX: -2000 });
    fireEvent.pointerUp(draggedHandle, { pointerId: 2, clientX: -2000 });

    expect(headerWidth(grid, 0)).toBe(48);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({ name: 48 });
  });

  it("renders a handle on data columns except the last and the selection column", async () => {
    renderTable({ selectable: true });
    const grid = await findGrid();
    const headers = headerCells(grid);

    expect(headers).toHaveLength(3);
    expect(headers[0]?.querySelector("[data-resize-handle]")).toBeNull();
    expect(headers[1]?.querySelector("[data-resize-handle]")).not.toBeNull();
    expect(headers[2]?.querySelector("[data-resize-handle]")).toBeNull();
  });
});
