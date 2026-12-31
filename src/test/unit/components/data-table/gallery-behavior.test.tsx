import { createRef } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button, Menu, MenuItem, MenuTrigger, Popover } from "react-aria-components";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemAction } from "@/components/ui";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type {
  DataTableColumnDef,
  DataTableHandle,
  DataTableProps,
} from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import type { SortState } from "@/features/data-table";
import {
  mockScrollEventOnScrollTopWrite,
  mockVirtualizer,
} from "@/test/support/virtualizer-layout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const ROW_HEIGHT = 44;
const VIEWPORT_HEIGHT = 440;
const TABLE_ID = "test.gallery-behavior";
const LABEL = "Books";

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
beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

interface TestRow {
  id: string;
  name: string;
  words: number;
}

const ROWS: TestRow[] = [
  { id: "row-c", name: "Charlie", words: 20 },
  { id: "row-a", name: "Alice", words: 30 },
  { id: "row-b", name: "Bob", words: 10 },
];

const NAME_COLUMN: DataTableColumnDef<TestRow> = {
  id: "name",
  kind: "text",
  header: "Name",
  value: (row) => row.name,
};
const WORDS_COLUMN: DataTableColumnDef<TestRow> = {
  id: "words",
  kind: "number",
  header: "Words",
  value: (row) => row.words,
};

const ROW_ACTIONS = (): ItemAction[] => [{ id: "open", label: "Open", onAction: () => {} }];

function renderTable(props: Partial<DataTableProps<TestRow>> = {}) {
  return render(
    <DataTable
      tableId={TABLE_ID}
      label={LABEL}
      columns={[NAME_COLUMN, WORDS_COLUMN]}
      rows={ROWS}
      getRowId={(row) => row.id}
      locale="en"
      {...props}
    />
  );
}

async function findGrid(): Promise<HTMLElement> {
  return screen.findByRole("grid", { name: LABEL });
}

function cellAt(grid: HTMLElement, rowIndex: number, columnIndex: number): HTMLElement {
  const cell = grid.querySelector<HTMLElement>(
    `[data-row-index="${rowIndex}"][data-col-index="${columnIndex}"]`
  );
  if (cell === null) throw new Error(`No cell ${rowIndex}/${columnIndex}`);
  return cell;
}

function rowOf(cell: HTMLElement): HTMLElement {
  const row = cell.closest<HTMLElement>('[role="row"]');
  if (row === null) throw new Error("Cell has no row");
  return row;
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
  const header = within(grid).getAllByRole("columnheader")[columnIndex];
  if (header === undefined) throw new Error("Missing header");
  await waitFor(() => expect(header).toHaveFocus());
  return header;
}

function bodyNames(grid: HTMLElement): string[] {
  return within(grid)
    .getAllByRole("row")
    .filter((row) => row.getAttribute("aria-rowindex") !== "1")
    .sort(
      (left, right) =>
        Number(left.getAttribute("aria-rowindex")) - Number(right.getAttribute("aria-rowindex"))
    )
    .map((row) => within(row).getAllByRole("gridcell")[0]?.textContent ?? "");
}

describe("Data Table owned sort", () => {
  it("calls onSortChange with the first sort, then the reverse, and never writes the view store", async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn<(sort: SortState) => void>();
    const { rerender } = renderTable({ sort: [], onSortChange });
    const grid = await findGrid();
    const header = await focusHeader(user, grid, 0);

    await user.keyboard("{Enter}");
    expect(onSortChange).toHaveBeenLastCalledWith([{ columnId: "name", direction: "asc" }]);

    rerender(
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={[NAME_COLUMN, WORDS_COLUMN]}
        rows={ROWS}
        getRowId={(row) => row.id}
        locale="en"
        sort={[{ columnId: "name", direction: "asc" }]}
        onSortChange={onSortChange}
      />
    );
    await user.keyboard(" ");
    expect(onSortChange).toHaveBeenLastCalledWith([{ columnId: "name", direction: "desc" }]);
    expect(header.getAttribute("aria-sort")).toBe("ascending");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort ?? []).toEqual([]);
  });

  it("uses firstSort for an unsorted column and keeps the given row order", async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn<(sort: SortState) => void>();
    renderTable({
      sort: [],
      onSortChange,
      columns: [{ ...NAME_COLUMN, firstSort: "desc" }, WORDS_COLUMN],
    });
    const grid = await findGrid();
    await focusHeader(user, grid, 0);
    await user.keyboard("{Enter}");
    expect(onSortChange).toHaveBeenLastCalledWith([{ columnId: "name", direction: "desc" }]);
    expect(bodyNames(grid)).toEqual(["Charlie", "Alice", "Bob"]);
  });

  it("ignores Shift on a header click and still sends exactly one entry", async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn<(sort: SortState) => void>();
    renderTable({ sort: [{ columnId: "words", direction: "asc" }], onSortChange });
    const grid = await findGrid();
    const nameHeader = within(grid).getAllByRole("columnheader")[0];
    if (nameHeader === undefined) throw new Error("Missing header");
    await user.keyboard("{Shift>}");
    await user.click(nameHeader);
    await user.keyboard("{/Shift}");
    expect(onSortChange).toHaveBeenCalledWith([{ columnId: "name", direction: "asc" }]);
  });
});

describe("Data Table row actions label", () => {
  it("names each row's menu button with rowActionsLabel and keeps the generic name when it is not given", async () => {
    renderTable({
      rowActions: ROW_ACTIONS,
      rowActionsLabel: (row) => `More actions for ${row.name}`,
    });
    await findGrid();
    expect(screen.getByRole("button", { name: "More actions for Alice" })).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: "dataTable.rowActions" })).toHaveLength(0);
  });

  it("keeps the generic menu button name when rowActionsLabel is not given", async () => {
    renderTable({ rowActions: ROW_ACTIONS });
    await findGrid();
    expect(screen.getAllByRole("button", { name: "dataTable.rowActions" }).length).toBeGreaterThan(
      0
    );
  });
});

describe("Data Table actions column", () => {
  it("actionsColumn false removes the menu button and header but keeps the row menu by Shift+F10", async () => {
    const user = userEvent.setup();
    renderTable({ rowActions: ROW_ACTIONS, actionsColumn: false });
    const grid = await findGrid();
    expect(screen.queryAllByRole("button", { name: "dataTable.rowActions" })).toHaveLength(0);
    expect(screen.queryByRole("columnheader", { name: "dataTable.actionsHeader" })).toBeNull();

    await tabIntoGrid(user);
    await user.keyboard("{End}");
    expect(cellAt(grid, 1, 1)).toHaveFocus();
    await user.keyboard("{Shift>}{F10}{/Shift}");
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it("actionsColumn false still opens the row menu on right-click", async () => {
    const user = userEvent.setup();
    renderTable({ rowActions: ROW_ACTIONS, actionsColumn: false });
    const grid = await findGrid();
    await user.pointer({ keys: "[MouseRight]", target: cellAt(grid, 1, 0) });
    expect(await screen.findByRole("menu")).toBeTruthy();
  });
});

function ControlledRowMenu({ name }: { name: string }) {
  return (
    <MenuTrigger>
      <Button aria-label={`Menu for ${name}`}>...</Button>
      <Popover>
        <Menu>
          <MenuItem id="open">Open {name}</MenuItem>
          <MenuItem id="close">Close {name}</MenuItem>
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}

describe("Data Table control column", () => {
  const CONTROL_COLUMNS: DataTableColumnDef<TestRow>[] = [
    {
      ...NAME_COLUMN,
      control: true,
      cell: (row) => <ControlledRowMenu name={row.name} />,
    },
    WORDS_COLUMN,
  ];

  it("Enter on the cell opens the menu, Escape closes it, and ArrowDown moves on instead of reopening", async () => {
    const user = userEvent.setup();
    const onRowAction = vi.fn();
    renderTable({ columns: CONTROL_COLUMNS, onRowAction });
    const grid = await findGrid();
    await tabIntoGrid(user);
    expect(cellAt(grid, 1, 0)).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(await screen.findByRole("menu")).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Menu for Charlie" })).toHaveFocus()
    );

    await user.keyboard("{ArrowDown}");
    expect(cellAt(grid, 2, 0)).toHaveFocus();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onRowAction).not.toHaveBeenCalled();
  });

  it("puts a control straight in its cell, with no wrapper that clips its hover fill or focus ring", async () => {
    renderTable({ columns: CONTROL_COLUMNS });
    const grid = await findGrid();
    const control = within(grid).getByRole("button", { name: "Menu for Charlie" });
    expect(cellAt(grid, 1, 0).querySelector(".truncate")?.contains(control) ?? false).toBe(false);
  });

  it("leaves the arrows and the click to the open menu", async () => {
    const user = userEvent.setup();
    const onRowAction = vi.fn();
    renderTable({ columns: CONTROL_COLUMNS, onRowAction });
    await findGrid();
    await tabIntoGrid(user);
    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu");
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    await user.keyboard("{ArrowDown}");
    await waitFor(() =>
      expect(screen.getByRole("menuitem", { name: "Close Charlie" })).toHaveFocus()
    );
    await user.click(screen.getByRole("menuitem", { name: "Close Charlie" }));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(onRowAction).not.toHaveBeenCalled();
  });

  it("Enter on a plain cell still calls onRowAction", async () => {
    const user = userEvent.setup();
    const onRowAction = vi.fn();
    renderTable({ columns: CONTROL_COLUMNS, onRowAction });
    await findGrid();
    await tabIntoGrid(user);
    await user.keyboard("{ArrowRight}{Enter}");
    expect(onRowAction).toHaveBeenCalledWith(ROWS[0]);
  });
});

describe("Data Table plain row ring", () => {
  it("draws the ring on the whole row when the first data cell has focus, not on the second cell", async () => {
    const user = userEvent.setup();
    renderTable({ look: "plain" });
    const grid = await findGrid();
    await tabIntoGrid(user);
    const first = cellAt(grid, 1, 0);
    expect(first).toHaveFocus();
    expect(rowOf(first).querySelector("[data-row-focus]")).toBe(first);
    expect(first.className).not.toContain("ring-primary");

    await user.keyboard("{ArrowRight}");
    expect(cellAt(grid, 1, 1)).toHaveFocus();
    expect(grid.querySelector("[data-row-focus]")).toBeNull();
    expect(cellAt(grid, 1, 1).className).toContain("ring-primary");
  });

  it("draws no row ring for a mouse press", async () => {
    const user = userEvent.setup();
    renderTable({ look: "plain" });
    const grid = await findGrid();
    await user.click(cellAt(grid, 1, 0));
    expect(grid.querySelector("[data-row-focus]")).toBeNull();
  });
});

describe("Data Table handle", () => {
  it("focusRow focuses a mounted row, reaches a row far outside the window, and returns false for an unknown id", async () => {
    const handleRef = createRef<DataTableHandle>();
    const manyRows: TestRow[] = Array.from({ length: 1200 }, (_, index) => ({
      id: `far-${index}`,
      name: `Name ${index}`,
      words: index,
    }));
    renderTable({ rows: manyRows, handleRef });
    await findGrid();
    await waitFor(() => expect(handleRef.current).not.toBeNull());
    const handle = handleRef.current;
    if (handle === null) throw new Error("No handle");

    act(() => {
      expect(handle.focusRow("far-1100")).toBe(true);
    });
    await waitFor(() => {
      const active = document.activeElement;
      expect(active?.closest<HTMLElement>('[role="row"]')?.getAttribute("data-row-id")).toBe(
        "far-1100"
      );
    });

    act(() => {
      expect(handle.focusRow("unknown")).toBe(false);
    });
  });
});

describe("Data Table owned sort follows the focused row", () => {
  it("keeps ArrowDown on the neighbour of the focused row after the rows are reordered", async () => {
    const user = userEvent.setup();
    const { rerender } = renderTable({
      sort: [{ columnId: "name", direction: "asc" }],
      onSortChange: () => {},
    });
    const grid = await findGrid();
    await tabIntoGrid(user);
    await user.keyboard("{ArrowDown}");
    expect(cellAt(grid, 2, 0)).toHaveFocus();

    rerender(
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={[NAME_COLUMN, WORDS_COLUMN]}
        rows={[ROWS[1], ROWS[2], ROWS[0]]}
        getRowId={(row) => row.id}
        locale="en"
        sort={[{ columnId: "name", direction: "asc" }]}
        onSortChange={() => {}}
      />
    );
    await waitFor(() => expect(cellAt(grid, 1, 0).textContent).toBe("Alice"));
    await user.keyboard("{ArrowDown}");
    expect(cellAt(grid, 2, 0)).toHaveFocus();
    expect(cellAt(grid, 2, 0).textContent).toBe("Bob");
  });
});

describe("Data Table typeahead off", () => {
  it("leaves a typed letter alone so it bubbles to the page", async () => {
    const user = userEvent.setup();
    const onKey = vi.fn();
    render(
      <div onKeyDown={(event) => onKey(event.key)}>
        <DataTable
          tableId={TABLE_ID}
          label={LABEL}
          columns={[NAME_COLUMN, WORDS_COLUMN]}
          rows={ROWS}
          getRowId={(row) => row.id}
          locale="en"
          typeahead={false}
        />
      </div>
    );
    const grid = await findGrid();
    await tabIntoGrid(user);
    await user.keyboard("{ArrowDown}");
    const focused = cellAt(grid, 2, 0);
    expect(focused).toHaveFocus();
    await user.keyboard("a");
    expect(focused).toHaveFocus();
    expect(onKey).toHaveBeenCalledWith("a");
  });

  it("still jumps by letter when typeahead is left on", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await tabIntoGrid(user);
    await user.keyboard("b");
    expect(cellAt(grid, 3, 0)).toHaveFocus();
  });
});

describe("Data Table handle showRow", () => {
  it("scrolls a row far outside the window into view without moving focus", async () => {
    const handleRef = createRef<DataTableHandle>();
    const user = userEvent.setup();
    const manyRows: TestRow[] = Array.from({ length: 1200 }, (_, index) => ({
      id: `far-${index}`,
      name: `Name ${index}`,
      words: index,
    }));
    renderTable({ rows: manyRows, handleRef });
    const grid = await findGrid();
    await waitFor(() => expect(handleRef.current).not.toBeNull());
    const handle = handleRef.current;
    if (handle === null) throw new Error("No handle");
    await tabIntoGrid(user);
    const focused = cellAt(grid, 1, 0);
    expect(focused).toHaveFocus();

    act(() => {
      expect(handle.showRow("far-1100")).toBe(true);
    });
    await waitFor(() => {
      expect(grid.querySelector('[data-row-id="far-1100"]')).not.toBeNull();
    });
    expect(focused).toHaveFocus();

    act(() => {
      expect(handle.showRow("unknown")).toBe(false);
    });
  });
});
