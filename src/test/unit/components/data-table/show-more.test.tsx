import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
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
const TABLE_ID = "test.show-more";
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

let rowHeightForTest: (row: HTMLElement) => number = () => ROW_HEIGHT;

function mockRowOffsetHeight(): () => void {
  const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get(this: HTMLElement) {
      if (this.getAttribute("role") === "row") return rowHeightForTest(this);
      if (saved?.get) return saved.get.call(this);
      return 0;
    },
  });
  return () => {
    if (saved) Object.defineProperty(HTMLElement.prototype, "offsetHeight", saved);
    else Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
  };
}

let restoreVirtualizer = () => {};
let restoreScrollTo = () => {};
let restoreScrollTop = () => {};
let restoreScrollHeight = () => {};
let restoreOffsetHeight = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({
    rowHeight: ROW_HEIGHT,
    height: VIEWPORT_HEIGHT,
    width: 800,
  });
  restoreScrollHeight = mockScrollContainerHeight();
  restoreScrollTop = mockScrollEventOnScrollTopWrite();
  restoreScrollTo = mockElementScrollTo();
  restoreOffsetHeight = mockRowOffsetHeight();
});
afterAll(() => {
  restoreOffsetHeight();
  restoreScrollTo();
  restoreScrollTop();
  restoreScrollHeight();
  restoreVirtualizer();
});

interface TestRow {
  id: string;
  name: string;
}

const ROWS: TestRow[] = Array.from({ length: 3 }, (_, index) => ({
  id: `row-${index}`,
  name: `Name ${index}`,
}));

const MANY_ROWS: TestRow[] = Array.from({ length: 30 }, (_, index) => ({
  id: `row-${index}`,
  name: `Name ${index}`,
}));

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
];

const TALL_COLUMNS: DataTableColumnDef<TestRow>[] = [
  {
    id: "name",
    kind: "custom",
    header: "Name",
    cell: (row) =>
      row.id === "row-0" ? <div data-testid="tall-cell">{row.name}</div> : <span>{row.name}</span>,
  },
];

interface RenderOptions {
  rows?: TestRow[];
  columns?: DataTableColumnDef<TestRow>[];
  selectable?: boolean;
  showMore?: { label: string; onPress: () => void };
  onSelectionChange?: (ids: readonly string[]) => void;
}

function renderTable(options: RenderOptions = {}) {
  const {
    rows = ROWS,
    columns = COLUMNS,
    selectable = false,
    showMore,
    onSelectionChange,
  } = options;
  return render(
    <>
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        locale="en"
        selectable={selectable}
        showMore={showMore}
        onSelectionChange={onSelectionChange}
      />
      <button type="button">After</button>
    </>
  );
}

async function findGrid(): Promise<HTMLElement> {
  return screen.findByRole("grid", { name: LABEL });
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

async function focusFirstCell(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  for (let step = 0; step < 20; step += 1) {
    await user.tab();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('[role="grid"]') !== null) return;
  }
  throw new Error("Tab never reached the grid");
}

function showMoreRow(): HTMLElement {
  const row = screen.getByRole("button", { name: "Show more" }).closest('[role="row"]');
  if (!(row instanceof HTMLElement)) throw new Error("Show more row is missing");
  return row;
}

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
  rowHeightForTest = () => ROW_HEIGHT;
});

describe("DataTable show-more row", () => {
  it("lands Tab on the first cell, not the show-more row, in a table taller than the viewport", async () => {
    const user = userEvent.setup();
    renderTable({ rows: MANY_ROWS, showMore: { label: "Show more", onPress: vi.fn() } });
    const grid = await findGrid();

    await user.tab();
    while (!grid.contains(document.activeElement)) await user.tab();

    expect(document.activeElement?.textContent).not.toContain("Show more");
    expect(document.activeElement?.textContent).toContain("Name 0");
  });

  it("reaches the show-more row with ArrowDown and calls onPress with Enter or Space", async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    renderTable({ showMore: { label: "Show more", onPress } });
    const grid = await findGrid();
    expect(grid).toHaveAttribute("aria-rowcount", "5");
    await focusFirstCell(user);

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");

    const row = showMoreRow();
    expect(row).toHaveAttribute("aria-rowindex", "5");
    const cell = within(row).getByRole("gridcell");
    expect(cell).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(onPress).toHaveBeenCalledTimes(1);

    await user.keyboard(" ");
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it("calls onPress when the show-more button or cell is clicked", async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    renderTable({ showMore: { label: "Show more", onPress } });
    await findGrid();

    await user.click(screen.getByRole("button", { name: "Show more" }));
    expect(onPress).toHaveBeenCalledTimes(1);

    await user.click(within(showMoreRow()).getByRole("gridcell"));
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it("excludes the show-more row from select all and row counts", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();
    renderTable({
      selectable: true,
      onSelectionChange,
      showMore: { label: "Show more", onPress: vi.fn() },
    });
    const grid = await findGrid();
    expect(grid).toHaveAttribute("aria-rowcount", "5");
    expect(within(showMoreRow()).queryByRole("checkbox")).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "dataTable.selectPage" }));

    expect(onSelectionChange).toHaveBeenLastCalledWith(["row-0", "row-1", "row-2"]);
    const rowsWithCheckboxes = bodyRows(grid).filter(
      (row) => within(row).queryAllByRole("checkbox").length > 0
    );
    expect(rowsWithCheckboxes).toHaveLength(3);
  });

  it("measures tall rows and still reveals and focuses the last row", async () => {
    const user = userEvent.setup();
    rowHeightForTest = (row) =>
      row.querySelector('[data-testid="tall-cell"]') !== null ? 140 : ROW_HEIGHT;
    renderTable({ rows: MANY_ROWS, columns: TALL_COLUMNS });
    const grid = await findGrid();

    await waitFor(() => {
      expect(rowAt(grid, 1).style.transform).toBe("translateY(140px)");
    });

    await focusFirstCell(user);
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(cellAt(grid, 1, 0)).toHaveFocus();

    const renderedIndexes = bodyRows(grid)
      .map((row) => Number(row.getAttribute("aria-rowindex")) - 2)
      .sort((a, b) => a - b);
    const lastRendered = renderedIndexes[renderedIndexes.length - 1];
    for (let rowIndex = 2; rowIndex <= lastRendered; rowIndex += 1) {
      await user.keyboard("{ArrowDown}");
    }
    expect(cellAt(grid, lastRendered, 0)).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(cellAt(grid, lastRendered + 1, 0)).toHaveFocus());
    const scrollElement = grid.querySelector('[role="rowgroup"]')?.parentElement;
    expect(scrollElement?.scrollTop ?? 0).toBeGreaterThan(0);

    await user.keyboard("{Control>}{End}{/Control}");
    await waitFor(() => expect(cellAt(grid, MANY_ROWS.length - 1, 0)).toHaveFocus());
  });
});
