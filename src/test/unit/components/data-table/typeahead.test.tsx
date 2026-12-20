import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import type { ItemAction } from "@/components/ui";
import { useDataTableViewStore } from "@/features/data-table";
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
const TABLE_ID = "test.typeahead";
const LABEL = "Files";

let restoreVirtualizer = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({
    rowHeight: ROW_HEIGHT,
    height: VIEWPORT_HEIGHT,
    width: 800,
  });
});
afterAll(() => {
  restoreVirtualizer();
});
afterEach(() => {
  vi.useRealTimers();
});

interface TestRow {
  id: string;
  name: string;
  size: number;
  tag: string;
}

const ROWS: TestRow[] = [
  { id: "row-1", name: "Alpha", size: 1, tag: "t1" },
  { id: "row-2", name: "Beta", size: 2, tag: "t2" },
  { id: "row-3", name: "Café", size: 3, tag: "t3" },
  { id: "row-4", name: "Cabin", size: 4, tag: "t4" },
  { id: "row-5", name: "Rogers", size: 5, tag: "t5" },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
  { id: "size", kind: "number", header: "Size", value: (row) => row.size },
];

interface RenderOptions {
  rows?: TestRow[];
  columns?: DataTableColumnDef<TestRow>[];
  selectable?: boolean;
  rowActions?: (row: TestRow) => ItemAction[];
}

function renderTable(options: RenderOptions = {}) {
  const { rows = ROWS, columns = COLUMNS, selectable = false, rowActions } = options;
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
        rowActions={rowActions}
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
  useDataTableViewStore.setState({ views: {} });
});

describe("DataTable typeahead", () => {
  it("jumps to the next matching row, cycling on a repeated letter", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusFirstCell(user);
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    await user.keyboard("c");
    expect(cellAt(grid, 2, 0)).toHaveFocus();

    await user.keyboard("c");
    expect(cellAt(grid, 3, 0)).toHaveFocus();

    await user.keyboard("c");
    expect(cellAt(grid, 2, 0)).toHaveFocus();
  });

  it("wraps around to the first matching row", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusFirstCell(user);
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(cellAt(grid, 4, 0)).toHaveFocus();

    await user.keyboard("a");
    expect(cellAt(grid, 0, 0)).toHaveFocus();
  });

  it("matches accents and case insensitively", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusFirstCell(user);

    await user.keyboard("cafe");
    expect(cellAt(grid, 2, 0)).toHaveFocus();
  });

  it("narrows with a multi-letter buffer", async () => {
    const user = userEvent.setup();
    renderTable({
      rows: [
        { id: "row-1", name: "Alpha", size: 1, tag: "t1" },
        { id: "row-2", name: "Beta", size: 2, tag: "t2" },
        { id: "row-3", name: "Bravo", size: 3, tag: "t3" },
      ],
    });
    const grid = await findGrid();
    await focusFirstCell(user);

    await user.keyboard("b");
    expect(cellAt(grid, 1, 0)).toHaveFocus();

    await user.keyboard("r");
    expect(cellAt(grid, 2, 0)).toHaveFocus();
  });

  it("resets the buffer after 800 ms idle", async () => {
    renderTable();
    const grid = await findGrid();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await focusFirstCell(user);

    await user.keyboard("b");
    expect(cellAt(grid, 1, 0)).toHaveFocus();

    act(() => {
      vi.advanceTimersByTime(800);
    });

    await user.keyboard("r");
    expect(cellAt(grid, 4, 0)).toHaveFocus();
  });

  it("adds Space to a non-empty buffer instead of selecting", async () => {
    const user = userEvent.setup();
    renderTable({
      selectable: true,
      rows: [
        { id: "row-1", name: "Zeta", size: 1, tag: "t1" },
        { id: "row-2", name: "Alpha", size: 2, tag: "t2" },
        { id: "row-3", name: "A B", size: 3, tag: "t3" },
      ],
    });
    const grid = await findGrid();
    await focusFirstCell(user);

    await user.keyboard("a");
    expect(cellAt(grid, 1, 0)).toHaveFocus();
    await user.keyboard(" ");
    expect(cellAt(grid, 2, 0)).toHaveFocus();
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "false");
  });

  it("still selects a row with Space when the buffer is empty", async () => {
    const user = userEvent.setup();
    renderTable({ selectable: true });
    const grid = await findGrid();
    await focusFirstCell(user);

    await user.keyboard(" ");
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "true");
  });

  it("does nothing when the first data column has no value", async () => {
    const user = userEvent.setup();
    const columns: DataTableColumnDef<TestRow>[] = [
      { id: "tag", kind: "custom", header: "Tag", cell: (row) => row.tag },
      { id: "name", kind: "text", header: "Name", value: (row) => row.name },
    ];
    renderTable({ columns });
    const grid = await findGrid();
    await focusFirstCell(user);

    await user.keyboard("b");
    expect(cellAt(grid, 0, 0)).toHaveFocus();
  });
});

describe("DataTable row actions cell", () => {
  function rowActions() {
    return [
      { id: "open", label: "Open", onAction: vi.fn() },
      { id: "delete", label: "Delete", onAction: vi.fn() },
    ];
  }

  it("reaches the actions cell with ArrowRight, End and Ctrl+End", async () => {
    const user = userEvent.setup();
    renderTable({ rowActions });
    const grid = await findGrid();
    await focusFirstCell(user);

    await user.keyboard("{End}");
    expect(cellAt(grid, 0, 2)).toHaveFocus();

    await user.keyboard("{ArrowLeft}{ArrowRight}");
    expect(cellAt(grid, 0, 2)).toHaveFocus();

    await user.keyboard("{Control>}{End}{/Control}");
    expect(cellAt(grid, 4, 2)).toHaveFocus();

    await user.keyboard("{Control>}{Home}{/Control}");
    expect(cellAt(grid, 0, 0)).toHaveFocus();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(cellAt(grid, 0, 2)).toHaveFocus();
  });

  it("opens the menu with Enter, runs an action with arrows and Enter, and returns focus on Escape", async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    const remove = vi.fn();
    renderTable({
      rowActions: () => [
        { id: "open", label: "Open", onAction: open },
        { id: "delete", label: "Delete", onAction: remove },
      ],
    });
    const grid = await findGrid();
    await focusFirstCell(user);
    await user.keyboard("{End}");
    const actionsCell = cellAt(grid, 0, 2);
    expect(actionsCell).toHaveFocus();

    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu", { name: "Row actions" });
    await within(menu).findByRole("menuitem", { name: "Open" });
    await user.keyboard("{ArrowDown}{Enter}");

    expect(remove).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    actionsCell.focus();
    await user.keyboard(" ");
    await screen.findByRole("menu", { name: "Row actions" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(actionsCell).toHaveFocus();
  });

  it("does not toggle row selection with Space on the actions cell", async () => {
    const user = userEvent.setup();
    renderTable({ selectable: true, rowActions });
    const grid = await findGrid();
    await focusFirstCell(user);
    await user.keyboard("{End}");
    const actionsCell = cellAt(grid, 0, 3);
    expect(actionsCell).toHaveFocus();

    await user.keyboard(" ");
    await screen.findByRole("menu", { name: "Row actions" });
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "false");
  });

  it("stops ArrowRight at the last header cell", async () => {
    const user = userEvent.setup();
    renderTable({ rowActions });
    const grid = await findGrid();
    await focusFirstCell(user);
    await user.keyboard("{ArrowUp}{End}");
    const headerRow = within(grid).getAllByRole("row")[0] as HTMLElement;
    const headers = within(headerRow).getAllByRole("columnheader").slice(0, -1);
    const lastHeader = headers[headers.length - 1] as HTMLElement;
    expect(lastHeader).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(lastHeader).toHaveFocus();
  });
});
