import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import type { ItemAction } from "@/components/ui";
import { useDataTableViewStore } from "@/features/data-table";
import { installPointerEvent, touchLongPress } from "@/test/support/pointer-events";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

const STRINGS: Record<string, string> = {
  "common.yes": "Yes",
  "common.no": "No",
  "dataTable.search": "Search",
  "dataTable.searchPlaceholder": "Search rows",
  "dataTable.filters": "Filters",
  "dataTable.filtersActive": "Filters, {{count}} active",
  "dataTable.clearFilters": "Clear filters",
  "dataTable.rowCount": "{{shown}} of {{total}} rows",
  "dataTable.noRowsMatch": "No rows match",
  "dataTable.columnOptions": "Column options for {{column}}",
  "dataTable.selectRow": "Select row",
  "dataTable.selectPage": "Select all rows on this page",
  "dataTable.rowActions": "Row actions",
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
const TABLE_ID = "test.responsive";
const LABEL = "Files";

let scrollerWidth = 800;
let resizeObservers: Array<{ callback: ResizeObserverCallback }> = [];
let restoreResizeObserver = () => {};

function installScrollerWidthMock(): () => void {
  const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => scrollerWidth,
  });
  return () => {
    if (saved) Object.defineProperty(HTMLElement.prototype, "clientWidth", saved);
    else Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  };
}

function installResizeObserverMock(): () => void {
  const saved = globalThis.ResizeObserver;
  class MockResizeObserver {
    private readonly callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
      resizeObservers.push({ callback });
    }
    observe() {}
    unobserve() {}
    disconnect() {
      resizeObservers = resizeObservers.filter((entry) => entry.callback !== this.callback);
    }
  }
  globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  return () => {
    if (saved) globalThis.ResizeObserver = saved;
  };
}

function resizeScroller(width: number) {
  scrollerWidth = width;
  act(() => {
    for (const observer of [...resizeObservers]) {
      observer.callback([], {} as ResizeObserver);
    }
  });
}

let restoreVirtualizer = () => {};
let restoreClientWidth = () => {};
beforeAll(() => {
  installPointerEvent();
  restoreVirtualizer = mockVirtualizer({
    rowHeight: ROW_HEIGHT,
    height: VIEWPORT_HEIGHT,
    width: 800,
  });
  restoreClientWidth = installScrollerWidthMock();
  restoreResizeObserver = installResizeObserverMock();
});
afterAll(() => {
  restoreResizeObserver();
  restoreClientWidth();
  restoreVirtualizer();
});
afterEach(() => {
  vi.useRealTimers();
});

interface TestRow {
  id: string;
  name: string;
  size: number;
  created: string;
  tag: string;
}

const ROWS: TestRow[] = [
  { id: "row-1", name: "Alpha", size: 1, created: "2024-03-15T12:00:00Z", tag: "t1" },
  { id: "row-2", name: "Beta", size: 2, created: "2024-03-16T12:00:00Z", tag: "t2" },
  { id: "row-3", name: "Gamma", size: 3, created: "2024-03-17T12:00:00Z", tag: "t3" },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
  { id: "size", kind: "number", header: "Size", value: (row) => row.size },
  { id: "tag", kind: "custom", header: "Tag", cell: (row) => row.tag },
];

const LEFT_PINNED_COLUMNS: DataTableColumnDef<TestRow>[] = COLUMNS.map((column) =>
  column.id === "name" ? { ...column, pinned: "left" } : column
);

const PRIORITY_COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", priority: 100, value: (row) => row.name },
  { id: "size", kind: "number", header: "Size", priority: 1, value: (row) => row.size },
  { id: "created", kind: "date", header: "Created", priority: 2, value: (row) => row.created },
  { id: "tag", kind: "custom", header: "Tag", cell: (row) => row.tag },
];

interface RenderOptions {
  columns?: DataTableColumnDef<TestRow>[];
  selectable?: boolean;
  rowActions?: (row: TestRow) => ItemAction[];
}

function renderTable(options: RenderOptions = {}) {
  const { columns = COLUMNS, selectable = false, rowActions } = options;
  return render(
    <DataTable
      tableId={TABLE_ID}
      label={LABEL}
      columns={columns}
      rows={ROWS}
      getRowId={(row) => row.id}
      locale="en"
      selectable={selectable}
      rowActions={rowActions}
    />
  );
}

async function findGrid(): Promise<HTMLElement> {
  return screen.findByRole("grid", { name: LABEL });
}

function headerCells(grid: HTMLElement): HTMLElement[] {
  return within(grid).getAllByRole("columnheader");
}

function headerLabel(header: HTMLElement): string {
  return header.querySelector("span")?.textContent ?? "";
}

function bodyRows(grid: HTMLElement): HTMLElement[] {
  return within(grid)
    .getAllByRole("row")
    .filter((row) => row.getAttribute("aria-rowindex") !== "1")
    .sort(
      (left, right) =>
        Number(left.getAttribute("aria-rowindex")) - Number(right.getAttribute("aria-rowindex"))
    );
}

function cellAt(grid: HTMLElement, rowIndex: number, columnIndex: number): HTMLElement {
  const row = bodyRows(grid)[rowIndex];
  const cell = row === undefined ? undefined : within(row).getAllByRole("gridcell")[columnIndex];
  if (cell === undefined) throw new Error(`Cell ${rowIndex},${columnIndex} is missing`);
  return cell;
}

async function focusFirstCell(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  for (let step = 0; step < 20; step += 1) {
    await user.tab();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('[role="grid"]') !== null) return;
  }
  throw new Error("Tab never reached the grid");
}

beforeEach(() => {
  scrollerWidth = 800;
  resizeObservers = [];
  useDataTableViewStore.setState({ views: {} });
});

describe("DataTable responsive columns", () => {
  it("keeps the selection column and a left-pinned data column sticky", async () => {
    renderTable({ selectable: true, columns: LEFT_PINNED_COLUMNS });
    const grid = await findGrid();
    const headers = headerCells(grid);

    expect(headers).toHaveLength(4);
    expect(headers[0]?.style.position).toBe("sticky");
    expect(headers[0]?.style.left).toBe("0px");
    expect(headers[1]?.style.position).toBe("sticky");
    expect(headers[1]?.style.left).toBe("44px");
    expect(headers[2]?.style.position).toBe("");
    expect(headers[3]?.style.position).toBe("");

    const row = bodyRows(grid)[0] as HTMLElement;
    const cells = within(row).getAllByRole("gridcell");
    expect(cells[0]?.style.position).toBe("sticky");
    expect(cells[0]?.style.left).toBe("0px");
    expect(cells[1]?.style.position).toBe("sticky");
    expect(cells[1]?.style.left).toBe("44px");
    expect(cells[2]?.style.position).toBe("");

    const scroller = grid.querySelector<HTMLElement>(".overflow-auto");
    expect(scroller).not.toBeNull();
    const headerRow = within(grid).getAllByRole("row")[0] as HTMLElement;
    expect(headerRow.parentElement).toBe(scroller);
    expect(headerRow.style.minWidth).toBe("800px");
    expect(within(grid).getByRole("rowgroup").style.minWidth).toBe("800px");
  });

  it("stretches the columns to fill a wide scroller while keeping their proportions", async () => {
    scrollerWidth = 1000;
    renderTable();
    const grid = await findGrid();
    const widths = headerCells(grid).map((header) => Number.parseFloat(header.style.width));

    expect(widths).toHaveLength(3);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(1000);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);

    const row = bodyRows(grid)[0] as HTMLElement;
    const cellWidths = within(row)
      .getAllByRole("gridcell")
      .map((cell) => Number.parseFloat(cell.style.width));
    expect(cellWidths).toEqual(widths);

    const headerRow = within(grid).getAllByRole("row")[0] as HTMLElement;
    expect(headerRow.style.minWidth).toBe("1000px");
    expect(within(grid).getByRole("rowgroup").style.minWidth).toBe("1000px");
  });

  it("keeps the selection column at 44px and stretches only the data columns", async () => {
    scrollerWidth = 1000;
    renderTable({ selectable: true });
    const grid = await findGrid();
    const headers = headerCells(grid);

    expect(Number.parseFloat(headers[0]?.style.width ?? "")).toBe(44);
    const dataWidths = headers.slice(1).map((header) => Number.parseFloat(header.style.width));
    expect(dataWidths).toHaveLength(3);
    expect(44 + dataWidths.reduce((sum, width) => sum + width, 0)).toBe(1000);
    expect(Math.max(...dataWidths) - Math.min(...dataWidths)).toBeLessThanOrEqual(1);

    const row = bodyRows(grid)[0] as HTMLElement;
    const cells = within(row).getAllByRole("gridcell");
    expect(Number.parseFloat(cells[0]?.style.width ?? "")).toBe(44);
    expect(Number.parseFloat(cells[1]?.style.width ?? "")).toBe(dataWidths[0]);
  });

  it("keeps the minimum widths and scrolls when the scroller is narrower than the columns", async () => {
    scrollerWidth = 300;
    renderTable();
    const grid = await findGrid();
    const headers = headerCells(grid);

    expect(headers.map((header) => Number.parseFloat(header.style.width))).toEqual([160, 160, 160]);
    const headerRow = within(grid).getAllByRole("row")[0] as HTMLElement;
    expect(headerRow.style.minWidth).toBe("480px");
  });

  it("pins a column left from the view store after the checkbox column", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { pinnedColumns: { size: "left" } });
    renderTable({ selectable: true });
    const grid = await findGrid();
    const headers = headerCells(grid);

    expect(headers.slice(1).map(headerLabel)).toEqual(["Size", "Name", "Tag"]);
    expect(headers[1]?.style.position).toBe("sticky");
    expect(headers[1]?.style.left).toBe("44px");
    expect(headers[2]?.style.position).toBe("");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.pinnedColumns).toEqual({
      size: "left",
    });
  });

  it("offsets a second left pin and keeps a right pin at zero in a narrow viewport", async () => {
    scrollerWidth = 300;
    useDataTableViewStore.getState().setView(TABLE_ID, {
      pinnedColumns: { name: "left", tag: "left", size: "right" },
    });
    renderTable({ selectable: true });
    const grid = await findGrid();
    const headers = headerCells(grid);

    expect(headers.slice(1).map(headerLabel)).toEqual(["Name", "Tag", "Size"]);
    const widths = headers.map((header) => Number.parseFloat(header.style.width));
    expect(widths).toEqual([44, 160, 160, 160]);
    expect(headers[0]?.style.position).toBe("sticky");
    expect(headers[0]?.style.left).toBe("0px");
    expect(headers[1]?.style.position).toBe("sticky");
    expect(headers[1]?.style.left).toBe("44px");
    expect(headers[2]?.style.position).toBe("sticky");
    expect(headers[2]?.style.left).toBe(`${widths[0] + widths[1]}px`);
    expect(headers[3]?.style.position).toBe("sticky");
    expect(headers[3]?.style.right).toBe("0px");
  });

  it("hides priority columns when the scroller is narrow and restores them when it widens", async () => {
    scrollerWidth = 400;
    useDataTableViewStore.getState().setView(TABLE_ID, { hiddenColumns: [] });
    const storedView = useDataTableViewStore.getState().views[TABLE_ID];
    renderTable({ columns: PRIORITY_COLUMNS, selectable: true });
    const grid = await findGrid();

    expect(headerCells(grid).slice(1).map(headerLabel)).toEqual(["Name", "Tag"]);
    expect(grid).toHaveAttribute("aria-colcount", "3");
    const row = bodyRows(grid)[0] as HTMLElement;
    const cells = within(row).getAllByRole("gridcell");
    expect(cells).toHaveLength(3);
    expect(within(cells[0] as HTMLElement).getByRole("checkbox")).toBeInTheDocument();
    expect(cells[1]).toHaveTextContent("Alpha");
    expect(cells[2]).toHaveTextContent("t1");
    expect((within(grid).getAllByRole("row")[0] as HTMLElement).style.minWidth).toBe("400px");
    expect(useDataTableViewStore.getState().views[TABLE_ID]).toBe(storedView);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.hiddenColumns).toEqual([]);

    resizeScroller(1200);

    await waitFor(() => {
      expect(headerCells(grid)).toHaveLength(5);
    });
    expect(headerCells(grid).slice(1).map(headerLabel)).toEqual(["Name", "Size", "Created", "Tag"]);
    expect(grid).toHaveAttribute("aria-colcount", "5");
    expect(useDataTableViewStore.getState().views[TABLE_ID]).toBe(storedView);
  });
});

describe("DataTable row Item Menu", () => {
  function rowActionsWith(spies: { open?: () => void; remove?: () => void } = {}) {
    return () => [
      { id: "open", label: "Open", onAction: spies.open ?? vi.fn() },
      { id: "delete", label: "Delete", onAction: spies.remove ?? vi.fn() },
    ];
  }

  it("opens with Shift+F10, runs an action with arrows and Enter, and returns focus on Escape", async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    const remove = vi.fn();
    renderTable({ rowActions: rowActionsWith({ open, remove }) });
    const grid = await findGrid();
    await focusFirstCell(user);
    const cell = cellAt(grid, 0, 0);
    expect(cell).toHaveFocus();

    await user.keyboard("{Shift>}{F10}{/Shift}");
    const menu = await screen.findByRole("menu", { name: "Row actions" });
    await waitFor(() => expect(within(menu).getByRole("menuitem", { name: "Open" })).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    await waitFor(() =>
      expect(within(menu).getByRole("menuitem", { name: "Delete" })).toHaveFocus()
    );
    await user.keyboard("{Enter}");

    expect(remove).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    cell.focus();
    await user.keyboard("{Shift>}{F10}{/Shift}");
    await screen.findByRole("menu", { name: "Row actions" });
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() => expect(cell).toHaveFocus());
  });

  it("opens the same menu from the trailing Row actions button", async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    renderTable({ rowActions: rowActionsWith({ open }) });
    const grid = await findGrid();
    const row = bodyRows(grid)[0] as HTMLElement;
    const trigger = within(row).getByRole("button", { name: "Row actions" });

    expect(trigger).toBeVisible();
    await user.click(trigger);

    const menu = await screen.findByRole("menu", { name: "Row actions" });
    const openItem = within(menu).getByRole("menuitem", { name: "Open" });
    for (let step = 0; step < 10 && document.activeElement !== openItem; step += 1) {
      await user.keyboard("{ArrowDown}");
    }
    expect(openItem).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("opens from the ContextMenu key and a right click on a body cell", async () => {
    const user = userEvent.setup();
    renderTable({ rowActions: rowActionsWith() });
    const grid = await findGrid();
    await focusFirstCell(user);
    const cell = cellAt(grid, 0, 0);
    expect(cell).toHaveFocus();

    await user.keyboard("{ContextMenu}");
    await screen.findByRole("menu", { name: "Row actions" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    await user.pointer({ keys: "[MouseRight]", target: cell });
    await screen.findByRole("menu", { name: "Row actions" });
  });

  it("opens from a long press on a body cell", async () => {
    renderTable({ rowActions: rowActionsWith() });
    const grid = await findGrid();
    const cell = cellAt(grid, 0, 0);
    vi.useFakeTimers();

    touchLongPress(cell);

    expect(screen.getByRole("menu", { name: "Row actions" })).toBeInTheDocument();
  });
});
