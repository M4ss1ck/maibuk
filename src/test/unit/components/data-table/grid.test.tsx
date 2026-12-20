import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef, DataTableWindow } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import {
  mockScrollEventOnScrollTopWrite,
  mockVirtualizer,
} from "@/test/support/virtualizer-layout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => ({ "common.yes": "Yes", "common.no": "No" })[key] ?? key,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const ROW_HEIGHT = 44;
const VIEWPORT_HEIGHT = 440;
const TABLE_ID = "test.files";
const LABEL = "Files";

function mockElementScrollTo(): () => void {
  const saved = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTo");
  Object.defineProperty(Element.prototype, "scrollTo", {
    configurable: true,
    writable: true,
    value(this: HTMLElement, first?: ScrollToOptions | number, second?: number) {
      const top = typeof first === "number" ? (second ?? 0) : (first?.top ?? 0);
      this.scrollTop = top;
    },
  });
  return () => {
    if (saved) Object.defineProperty(Element.prototype, "scrollTo", saved);
    else Reflect.deleteProperty(Element.prototype, "scrollTo");
  };
}

function mockScrollContainerHeight(): () => void {
  const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLElement) {
      const rowgroup = this.querySelector<HTMLElement>('[role="rowgroup"]');
      if (!rowgroup) return 0;
      const height = Number.parseFloat(rowgroup.style.height);
      return Number.isFinite(height) ? height + ROW_HEIGHT : 0;
    },
  });
  return () => {
    if (saved) Object.defineProperty(HTMLElement.prototype, "scrollHeight", saved);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
  };
}

let restoreVirtualizer = () => {};
let restoreScrollTo = () => {};
let restoreScrollTop = () => {};
let restoreScrollHeight = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({
    rowHeight: ROW_HEIGHT,
    height: VIEWPORT_HEIGHT,
    width: 800,
  });
  restoreScrollHeight = mockScrollContainerHeight();
  restoreScrollTop = mockScrollEventOnScrollTopWrite();
  restoreScrollTo = mockElementScrollTo();
});
afterAll(() => {
  restoreScrollTo();
  restoreScrollTop();
  restoreScrollHeight();
  restoreVirtualizer();
});

interface TestRow {
  id: string;
  name: string;
  bytes: number;
  created: string;
  tag: string;
}

const ROWS: TestRow[] = Array.from({ length: 10_000 }, (_, index) => ({
  id: `row-${index}`,
  name: `Name ${index}`,
  bytes: 1536,
  created: "2024-03-15T12:00:00Z",
  tag: `Tag ${index}`,
}));

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
  { id: "bytes", kind: "bytes", header: "Size", value: (row) => row.bytes },
  { id: "created", kind: "date", header: "Created", value: (row) => row.created },
  {
    id: "tag",
    kind: "custom",
    header: "Tag",
    cell: (row) => <em data-testid="custom-cell">{row.tag}</em>,
  },
];

function renderTable(onWindowChange?: (window: DataTableWindow) => void) {
  return render(
    <>
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={COLUMNS}
        rows={ROWS}
        getRowId={(row) => row.id}
        locale="en"
        onWindowChange={onWindowChange}
      />
      <button type="button">After</button>
    </>
  );
}

async function findGrid(): Promise<HTMLElement> {
  return screen.findByRole("grid", { name: LABEL });
}

async function tabIntoGrid(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  for (let step = 0; step < 20; step += 1) {
    await user.tab();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('[role="grid"]') !== null) return;
  }
  throw new Error("Tab never reached the grid");
}

function bodyRows(grid: HTMLElement): HTMLElement[] {
  return within(grid)
    .getAllByRole("row")
    .filter((row) => row.getAttribute("aria-rowindex") !== "1");
}

function rowAt(grid: HTMLElement, rowIndex: number): HTMLElement {
  const match = bodyRows(grid).find(
    (row) => row.getAttribute("aria-rowindex") === String(rowIndex + 2)
  );
  if (!match) throw new Error(`Row ${rowIndex} is not rendered`);
  return match;
}

function cellAt(grid: HTMLElement, rowIndex: number, columnIndex: number): HTMLElement {
  const cells = within(rowAt(grid, rowIndex)).getAllByRole("gridcell");
  const cell = cells[columnIndex];
  if (!cell) throw new Error(`Cell ${rowIndex},${columnIndex} is missing`);
  return cell;
}

function expectedBytes(): string {
  return new Intl.NumberFormat("en", {
    style: "unit",
    unit: "kilobyte",
    maximumFractionDigits: 1,
  }).format(1536 / 1024);
}

function expectedDate(): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
    new Date("2024-03-15T12:00:00Z")
  );
}

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

describe("DataTable grid", () => {
  it("renders formatted bytes and date cells and a custom cell", async () => {
    renderTable();
    const grid = await findGrid();
    const row = rowAt(grid, 0);

    expect(within(row).getByText(expectedBytes())).toBeInTheDocument();
    expect(within(row).getByText(expectedDate())).toBeInTheDocument();
    expect(within(row).getByTestId("custom-cell")).toHaveTextContent("Tag 0");
  });

  it("reports the drawn window with row ids in display order and again when they change", async () => {
    const user = userEvent.setup();
    const windows: DataTableWindow[] = [];
    renderTable((window) => windows.push(window));
    const grid = await findGrid();
    expect(grid).toBeInTheDocument();

    await waitFor(() => expect(windows.length).toBeGreaterThan(0));
    const first = windows.at(-1) as DataTableWindow;
    expect(first.start).toBe(0);
    expect(first.end).toBeGreaterThan(0);
    expect(first.rowIds).toEqual(ROWS.slice(first.start, first.end).map((row) => row.id));

    const seen = windows.length;
    await user.type(screen.getByRole("searchbox", { name: "dataTable.search" }), "Name 42");

    await waitFor(() => expect(windows.length).toBeGreaterThan(seen));
    const later = windows.at(-1) as DataTableWindow;
    expect(later.rowIds.length).toBeGreaterThan(0);
    for (const id of later.rowIds) {
      expect(ROWS.find((row) => row.id === id)?.name).toContain("Name 42");
    }
  });

  it("keeps the window bounded to the drawn rows after a scroll without keyboard focus", async () => {
    const windows: DataTableWindow[] = [];
    renderTable((window) => windows.push(window));
    const grid = await findGrid();
    await waitFor(() => expect(windows.length).toBeGreaterThan(0));

    const scroller = grid.querySelector('[role="rowgroup"]')?.parentElement;
    if (scroller === null || scroller === undefined) throw new Error("no scroller");
    act(() => {
      scroller.scrollTop = 5_000;
    });

    await waitFor(() => expect((windows.at(-1) as DataTableWindow).start).toBeGreaterThan(0));
    const later = windows.at(-1) as DataTableWindow;
    expect(later.end - later.start).toBeLessThan(100);
    expect(later.rowIds).toEqual(ROWS.slice(later.start, later.end).map((row) => row.id));
  });

  it("reports an empty window and refills it when rows return", async () => {
    const user = userEvent.setup();
    const windows: DataTableWindow[] = [];
    renderTable((window) => windows.push(window));
    await findGrid();
    await waitFor(() => expect(windows.length).toBeGreaterThan(0));

    const search = screen.getByRole("searchbox", { name: "dataTable.search" });
    await user.type(search, "no such row");
    await waitFor(() => expect(windows.at(-1)).toEqual({ start: 0, end: 0, rowIds: [] }));

    await user.clear(search);
    await waitFor(() =>
      expect((windows.at(-1) as DataTableWindow).rowIds.length).toBeGreaterThan(0)
    );
  });

  it("fills the room left in the viewport when it is not paged", async () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains("overflow-auto")) {
          return {
            top: 200,
            bottom: 700,
            height: 500,
            left: 0,
            right: 800,
            width: 800,
            x: 0,
            y: 200,
            toJSON: () => ({}),
          } as DOMRect;
        }
        return original.call(this);
      });
    const innerHeight = window.innerHeight;
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    try {
      renderTable();
      const grid = await findGrid();
      const scroller = grid.querySelector<HTMLElement>(".overflow-auto");
      expect(scroller).not.toBeNull();
      act(() => window.dispatchEvent(new Event("resize")));
      expect(scroller?.style.maxHeight).toBe("600px");
    } finally {
      rect.mockRestore();
      Object.defineProperty(window, "innerHeight", { configurable: true, value: innerHeight });
    }
  });

  it("renders only a window of a 10,000-row table", async () => {
    renderTable();
    const grid = await findGrid();
    const renderedRows = bodyRows(grid);

    expect(renderedRows.length).toBeGreaterThan(0);
    expect(renderedRows.length).toBeLessThan(100);
    expect(within(grid).queryByText("Name 9999")).not.toBeInTheDocument();
    expect(grid).toHaveAttribute("aria-rowcount", "10001");
    expect(grid).toHaveAttribute("aria-colcount", "4");
  });

  it("lands on one cell with Tab and leaves the grid on the next Tab", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();

    await tabIntoGrid(user);
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    await user.tab();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
  });

  it("moves focus with arrows, Home, End, Ctrl+Home, Ctrl+End and PageDown", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await tabIntoGrid(user);

    await user.keyboard("{ArrowRight}");
    expect(cellAt(grid, 0, 1)).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(cellAt(grid, 1, 1)).toHaveFocus();

    await user.keyboard("{ArrowLeft}");
    expect(cellAt(grid, 1, 0)).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    await user.keyboard("{End}");
    expect(cellAt(grid, 0, 3)).toHaveFocus();

    await user.keyboard("{Home}");
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    await user.keyboard("{ArrowDown}{End}");
    expect(cellAt(grid, 1, 3)).toHaveFocus();

    await user.keyboard("{Home}");
    expect(cellAt(grid, 1, 0)).toHaveFocus();

    await user.keyboard("{Control>}{End}{/Control}");
    expect(cellAt(grid, 9999, 3)).toHaveFocus();

    await user.keyboard("{Control>}{Home}{/Control}");
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    const pageRows = Math.floor(VIEWPORT_HEIGHT / ROW_HEIGHT);
    await user.keyboard("{PageDown}");
    expect(cellAt(grid, pageRows, 0)).toHaveFocus();

    await user.keyboard("{PageUp}");
    expect(cellAt(grid, 0, 0)).toHaveFocus();
  });

  it("jumps to the last row from the header with Ctrl+End", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await tabIntoGrid(user);

    await user.keyboard("{ArrowUp}");
    await user.keyboard("{Control>}{End}{/Control}");

    expect(cellAt(grid, 9999, 3)).toHaveFocus();
  });

  it("scrolls the next row in and focuses it when ArrowDown passes the rendered window", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await tabIntoGrid(user);

    const renderedIndexes = bodyRows(grid)
      .map((row) => Number(row.getAttribute("aria-rowindex")) - 2)
      .sort((a, b) => a - b);
    const lastRendered = renderedIndexes[renderedIndexes.length - 1];
    for (let step = 0; step < lastRendered; step += 1) {
      await user.keyboard("{ArrowDown}");
    }
    expect(cellAt(grid, lastRendered, 0)).toHaveFocus();
    expect(within(grid).queryByText(`Name ${lastRendered + 1}`)).not.toBeInTheDocument();

    await user.keyboard("{ArrowDown}");

    expect(cellAt(grid, lastRendered + 1, 0)).toHaveFocus();
    const scrollElement = grid.querySelector('[role="rowgroup"]')?.parentElement;
    expect(scrollElement?.scrollTop ?? 0).toBeGreaterThan(0);
  });

  it("does not render columns hidden in the table view and follows the view column order", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, {
      columnOrder: ["tag", "name", "created", "bytes"],
      hiddenColumns: ["bytes"],
    });
    renderTable();
    const grid = await findGrid();

    const headers = within(grid)
      .getAllByRole("columnheader")
      .map((header) => header.textContent);
    expect(headers).toEqual(["Tag", "Name", "Created"]);
    const row = rowAt(grid, 0);
    expect(within(row).queryByText(expectedBytes())).not.toBeInTheDocument();
    expect(within(row).getByTestId("custom-cell")).toBeInTheDocument();
  });

  it("changes the row height with the view density", async () => {
    renderTable();
    const grid = await findGrid();
    const comfortableHeight = Number.parseFloat(rowAt(grid, 0).style.minHeight);
    expect(comfortableHeight).toBeGreaterThan(0);

    act(() => {
      useDataTableViewStore.getState().setView(TABLE_ID, { density: "compact" });
    });

    const compactHeight = Number.parseFloat(rowAt(grid, 0).style.minHeight);
    expect(compactHeight).toBeGreaterThan(0);
    expect(compactHeight).toBeLessThan(comfortableHeight);
  });
});
