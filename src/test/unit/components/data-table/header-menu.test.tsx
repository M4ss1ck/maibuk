import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import type { ItemAction } from "@/components/ui";
import { useDataTableViewStore } from "@/features/data-table";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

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
  "dataTable.sortedAscending": "Sorted ascending",
  "dataTable.sortedDescending": "Sorted descending",
  "dataTable.sortPosition": "{{direction}}, sort {{position}}",
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string>) =>
      (STRINGS[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) => params?.[name] ?? ""),
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const ROW_HEIGHT = 44;
const VIEWPORT_HEIGHT = 440;
const TABLE_ID = "test.header-menu";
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

interface TestRow {
  id: string;
  name: string;
  size: number;
  tag: string;
}

const ROWS: TestRow[] = [
  { id: "row-1", name: "Charlie", size: 2, tag: "t1" },
  { id: "row-2", name: "Alice", size: 3, tag: "t2" },
  { id: "row-3", name: "Bob", size: 1, tag: "t3" },
];

const TIE_ROWS: TestRow[] = [
  { id: "row-1", name: "Ada", size: 2, tag: "t1" },
  { id: "row-2", name: "Ada", size: 1, tag: "t2" },
  { id: "row-3", name: "Bob", size: 3, tag: "t3" },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
  { id: "size", kind: "number", header: "Size", value: (row) => row.size },
  {
    id: "tag",
    kind: "custom",
    header: "Tag",
    cell: (row) => <em data-testid="custom-cell">{row.tag}</em>,
  },
];

const LEFT_PINNED_COLUMNS: DataTableColumnDef<TestRow>[] = COLUMNS.map((column) =>
  column.id === "name" ? { ...column, pinned: "left" } : column
);

const TWO_LEFT_PINNED_COLUMNS: DataTableColumnDef<TestRow>[] = COLUMNS.map((column) =>
  column.id === "name" || column.id === "size" ? { ...column, pinned: "left" } : column
);

const RIGHT_PINNED_COLUMNS: DataTableColumnDef<TestRow>[] = COLUMNS.map((column) =>
  column.id === "tag" ? { ...column, pinned: "right" } : column
);

function renderTable(
  rows: TestRow[] = ROWS,
  rowActions?: (row: TestRow) => ItemAction[],
  columns: DataTableColumnDef<TestRow>[] = COLUMNS
) {
  return render(
    <DataTable
      tableId={TABLE_ID}
      label={LABEL}
      columns={columns}
      rows={rows}
      getRowId={(row) => row.id}
      locale="en"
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

function firstColumnTexts(grid: HTMLElement): string[] {
  return bodyRows(grid).map((row) => within(row).getAllByRole("gridcell")[0]?.textContent ?? "");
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

async function openMenuWithArrowDown(
  user: ReturnType<typeof userEvent.setup>,
  grid: HTMLElement,
  columnIndex: number
): Promise<HTMLElement> {
  const header = await focusHeader(user, grid, columnIndex);
  await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
  const menu = await screen.findByRole("menu");
  await waitFor(() => {
    const items = within(menu).getAllByRole("menuitem");
    expect(items.some((item) => item === document.activeElement)).toBe(true);
  });
  return header;
}

async function focusMenuItem(
  user: ReturnType<typeof userEvent.setup>,
  name: string
): Promise<HTMLElement> {
  const entry = await screen.findByRole("menuitem", { name });
  for (let step = 0; step < 20 && document.activeElement !== entry; step += 1) {
    await user.keyboard("{ArrowDown}");
  }
  return entry;
}

async function chooseMenuItem(
  user: ReturnType<typeof userEvent.setup>,
  name: string
): Promise<void> {
  const entry = await focusMenuItem(user, name);
  expect(entry).toHaveFocus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}

async function reopenMenu(
  user: ReturnType<typeof userEvent.setup>,
  header: HTMLElement
): Promise<void> {
  await waitFor(() => expect(header).toHaveFocus());
  await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
  const menu = await screen.findByRole("menu");
  await waitFor(() => {
    const items = within(menu).getAllByRole("menuitem");
    expect(items.some((item) => item === document.activeElement)).toBe(true);
  });
}

async function pressDisabledMenuItem(
  user: ReturnType<typeof userEvent.setup>,
  name: string
): Promise<void> {
  const entry = await focusMenuItem(user, name);
  if (document.activeElement !== entry) return;
  await user.keyboard("{Enter}");
  expect(screen.getByRole("menu")).toBeInTheDocument();
}

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

describe("DataTable header sorting and column menu", () => {
  it("cycles a column asc, desc, none with Enter and reorders the body", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const header = await focusHeader(user, grid, 0);

    await user.keyboard("{Enter}");
    expect(firstColumnTexts(grid)).toEqual(["Alice", "Bob", "Charlie"]);
    expect(header).toHaveAttribute("aria-sort", "ascending");

    await user.keyboard("{Enter}");
    expect(firstColumnTexts(grid)).toEqual(["Charlie", "Bob", "Alice"]);
    expect(header).toHaveAttribute("aria-sort", "descending");

    await user.keyboard("{Enter}");
    expect(firstColumnTexts(grid)).toEqual(["Charlie", "Alice", "Bob"]);
    expect(header).not.toHaveAttribute("aria-sort");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort).toEqual([]);
  });

  it("adds a second sort with Shift+Enter", async () => {
    const user = userEvent.setup();
    renderTable(TIE_ROWS);
    const grid = await findGrid();
    await focusHeader(user, grid, 0);
    await user.keyboard("{Enter}");
    expect(firstColumnTexts(grid)).toEqual(["Ada", "Ada", "Bob"]);

    await user.keyboard("{ArrowRight}");
    await user.keyboard("{Shift>}{Enter}{/Shift}");

    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort).toEqual([
      { columnId: "name", direction: "asc" },
      { columnId: "size", direction: "asc" },
    ]);
    const firstRowCells = within(bodyRows(grid)[0] as HTMLElement).getAllByRole("gridcell");
    expect(firstRowCells[1]).toHaveTextContent("1");
    expect(firstColumnTexts(grid)).toEqual(["Ada", "Ada", "Bob"]);
  });

  it("ignores Enter on a column that cannot sort", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const header = await focusHeader(user, grid, 2);

    await user.keyboard("{Enter}");

    expect(header).toHaveFocus();
    expect(firstColumnTexts(grid)).toEqual(["Charlie", "Alice", "Bob"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort).toBeUndefined();
  });

  it("opens the menu with Alt+ArrowDown and moves a column right through the store", async () => {
    const user = userEvent.setup();
    const view = renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);

    await chooseMenuItem(user, "Move right");

    expect(headerCells(grid).map(headerLabel)).toEqual(["Size", "Name", "Tag"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnOrder).toEqual([
      "size",
      "name",
      "tag",
    ]);

    view.unmount();
    renderTable();
    const remounted = await findGrid();
    expect(headerCells(remounted).map(headerLabel)).toEqual(["Size", "Name", "Tag"]);
  });

  it("pins no column by default", async () => {
    renderTable();
    const grid = await findGrid();
    const headers = headerCells(grid);

    expect(headers.map(headerLabel)).toEqual(["Name", "Size", "Tag"]);
    for (const header of headers) {
      expect(header.style.position).toBe("");
      expect(header.style.left).toBe("");
      expect(header.style.right).toBe("");
    }
  });

  it("renders a column definition's default left pin as sticky and disables Pin left", async () => {
    const user = userEvent.setup();
    renderTable(ROWS, undefined, LEFT_PINNED_COLUMNS);
    const grid = await findGrid();
    const headers = headerCells(grid);

    expect(headers.map(headerLabel)).toEqual(["Name", "Size", "Tag"]);
    expect(headers[0]?.style.position).toBe("sticky");
    expect(headers[0]?.style.left).toBe("0px");

    await openMenuWithArrowDown(user, grid, 0);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Pin left" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(within(menu).getByRole("menuitem", { name: "Unpin" })).not.toHaveAttribute(
      "aria-disabled",
      "true"
    );
  });

  it("unpins a default-left column, persists none, and keeps it unpinned after remount", async () => {
    const user = userEvent.setup();
    const view = renderTable(ROWS, undefined, LEFT_PINNED_COLUMNS);
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);

    await chooseMenuItem(user, "Unpin");

    const headers = headerCells(grid);
    expect(headers.map(headerLabel)).toEqual(["Name", "Size", "Tag"]);
    expect(headers[0]?.style.position).toBe("");
    expect(headers[0]?.style.left).toBe("");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.pinnedColumns).toEqual({
      name: "none",
    });

    view.unmount();
    renderTable(ROWS, undefined, LEFT_PINNED_COLUMNS);
    const remounted = await findGrid();
    const remountedHeaders = headerCells(remounted);
    expect(remountedHeaders[0]?.style.position).toBe("");
    expect(remountedHeaders[0]?.style.left).toBe("");
  });

  it("moves a default-left column right when Pin right is chosen", async () => {
    const user = userEvent.setup();
    renderTable(ROWS, undefined, LEFT_PINNED_COLUMNS);
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);

    await chooseMenuItem(user, "Pin right");

    const headers = headerCells(grid);
    expect(headers.map(headerLabel)).toEqual(["Size", "Tag", "Name"]);
    expect(headers[2]?.style.position).toBe("sticky");
    expect(headers[2]?.style.right).toBe("0px");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.pinnedColumns).toEqual({
      name: "right",
    });
  });

  it("pins a column left, moving it first with a sticky left offset", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 1);

    await chooseMenuItem(user, "Pin left");

    const headers = headerCells(grid);
    expect(headers.map(headerLabel)).toEqual(["Size", "Name", "Tag"]);
    expect(headers[0]?.style.position).toBe("sticky");
    expect(headers[0]?.style.left).toBe("0px");
    const firstBodyCell = within(bodyRows(grid)[0] as HTMLElement).getAllByRole("gridcell")[0];
    expect(firstBodyCell).toHaveTextContent("2");
    expect(firstBodyCell?.style.position).toBe("sticky");
    expect(firstBodyCell?.style.left).toBe("0px");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.pinnedColumns).toEqual({
      size: "left",
    });
  });

  it("hides a column from the menu", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 2);

    await chooseMenuItem(user, "Hide");

    expect(headerCells(grid).map(headerLabel)).toEqual(["Name", "Size"]);
    expect(within(grid).queryByTestId("custom-cell")).not.toBeInTheDocument();
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.hiddenColumns).toEqual(["tag"]);
  });

  it("disables Hide when only one column is left", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { hiddenColumns: ["name", "size"] });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);
    const menu = await screen.findByRole("menu");

    const hide = within(menu).getByRole("menuitem", { name: "Hide" });
    expect(hide).toHaveAttribute("aria-disabled", "true");
    await pressDisabledMenuItem(user, "Hide");

    expect(headerCells(grid).map(headerLabel)).toEqual(["Tag"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.hiddenColumns).toEqual([
      "name",
      "size",
    ]);
  });

  it("widens a column by 16 pixels from its rendered width and stores that width", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const header = await openMenuWithArrowDown(user, grid, 0);
    const renderedBefore = Number.parseFloat(header.style.width);
    expect(renderedBefore).toBe(267);

    await chooseMenuItem(user, "Wider");

    const renderedAfter = Number.parseFloat(headerCells(grid)[0]?.style.width ?? "");
    expect(renderedAfter).toBe(renderedBefore + 16);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({
      name: renderedAfter,
    });
  });

  it("sorts ascending and descending and clears the sort from the menu", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const header = await openMenuWithArrowDown(user, grid, 0);

    await chooseMenuItem(user, "Sort ascending");
    expect(firstColumnTexts(grid)).toEqual(["Alice", "Bob", "Charlie"]);
    expect(header).toHaveAttribute("aria-sort", "ascending");

    await reopenMenu(user, header);
    await chooseMenuItem(user, "Sort descending");
    expect(firstColumnTexts(grid)).toEqual(["Charlie", "Bob", "Alice"]);
    expect(header).toHaveAttribute("aria-sort", "descending");

    await reopenMenu(user, header);
    await chooseMenuItem(user, "Clear sort");
    expect(firstColumnTexts(grid)).toEqual(["Charlie", "Alice", "Bob"]);
    expect(header).not.toHaveAttribute("aria-sort");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort).toEqual([]);
  });

  it("disables Clear sort when the column is not sorted", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Clear sort" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );

    await pressDisabledMenuItem(user, "Clear sort");

    expect(firstColumnTexts(grid)).toEqual(["Charlie", "Alice", "Bob"]);
    expect(headerCells(grid)[0]).not.toHaveAttribute("aria-sort");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort ?? []).toEqual([]);
  });

  it("disables Sort ascending when it is the column's only sort entry", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, {
      sort: [{ columnId: "name", direction: "asc" }],
    });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Sort ascending" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(within(menu).getByRole("menuitem", { name: "Sort descending" })).not.toHaveAttribute(
      "aria-disabled",
      "true"
    );

    await pressDisabledMenuItem(user, "Sort ascending");

    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort).toEqual([
      { columnId: "name", direction: "asc" },
    ]);
    expect(firstColumnTexts(grid)).toEqual(["Alice", "Bob", "Charlie"]);
  });

  it("keeps Sort ascending enabled when another column is also sorted", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, {
      sort: [
        { columnId: "name", direction: "asc" },
        { columnId: "size", direction: "asc" },
      ],
    });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Sort ascending" })).not.toHaveAttribute(
      "aria-disabled",
      "true"
    );

    await chooseMenuItem(user, "Sort ascending");

    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort).toEqual([
      { columnId: "name", direction: "asc" },
    ]);
  });

  it("disables Sort descending when it is the column's only sort entry", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, {
      sort: [{ columnId: "name", direction: "desc" }],
    });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Sort descending" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(within(menu).getByRole("menuitem", { name: "Sort ascending" })).not.toHaveAttribute(
      "aria-disabled",
      "true"
    );

    await pressDisabledMenuItem(user, "Sort descending");

    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort).toEqual([
      { columnId: "name", direction: "desc" },
    ]);
    expect(firstColumnTexts(grid)).toEqual(["Charlie", "Bob", "Alice"]);
  });

  it("moves a column left through the store", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 1);

    await chooseMenuItem(user, "Move left");

    expect(headerCells(grid).map(headerLabel)).toEqual(["Size", "Name", "Tag"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnOrder).toEqual([
      "size",
      "name",
      "tag",
    ]);
  });

  it("disables Move left on the first column and Move right on the last", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);
    const firstMenu = await screen.findByRole("menu");
    const moveLeft = within(firstMenu).getByRole("menuitem", { name: "Move left" });
    expect(moveLeft).toHaveAttribute("aria-disabled", "true");
    await pressDisabledMenuItem(user, "Move left");
    expect(headerCells(grid).map(headerLabel)).toEqual(["Name", "Size", "Tag"]);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    const headers = headerCells(grid);
    await waitFor(() => expect(headers[0]).toHaveFocus());
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(headers[2]).toHaveFocus();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    const lastMenu = await screen.findByRole("menu");
    const moveRight = within(lastMenu).getByRole("menuitem", { name: "Move right" });
    expect(moveRight).toHaveAttribute("aria-disabled", "true");
    await pressDisabledMenuItem(user, "Move right");
    expect(headerCells(grid).map(headerLabel)).toEqual(["Name", "Size", "Tag"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnOrder).toBeUndefined();
  });

  it("disables Move left on a center column right after a left-pinned column", async () => {
    const user = userEvent.setup();
    renderTable(ROWS, undefined, LEFT_PINNED_COLUMNS);
    const grid = await findGrid();
    expect(headerCells(grid).map(headerLabel)).toEqual(["Name", "Size", "Tag"]);

    await openMenuWithArrowDown(user, grid, 1);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Move left" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );

    await pressDisabledMenuItem(user, "Move left");

    expect(headerCells(grid).map(headerLabel)).toEqual(["Name", "Size", "Tag"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnOrder).toBeUndefined();
  });

  it("moves left-pinned columns only within the left pin group", async () => {
    const user = userEvent.setup();
    renderTable(ROWS, undefined, TWO_LEFT_PINNED_COLUMNS);
    const grid = await findGrid();
    expect(headerCells(grid).map(headerLabel)).toEqual(["Name", "Size", "Tag"]);

    const secondHeader = await openMenuWithArrowDown(user, grid, 1);
    const secondMenu = await screen.findByRole("menu");
    expect(within(secondMenu).getByRole("menuitem", { name: "Move right" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    await pressDisabledMenuItem(user, "Move right");
    expect(headerCells(grid).map(headerLabel)).toEqual(["Name", "Size", "Tag"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnOrder).toBeUndefined();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() => expect(secondHeader).toHaveFocus());
    await user.keyboard("{ArrowLeft}");
    const firstHeader = headerCells(grid)[0];
    if (!firstHeader) throw new Error("Header 0 is missing");
    await reopenMenu(user, firstHeader);
    await chooseMenuItem(user, "Move right");

    expect(headerCells(grid).map(headerLabel)).toEqual(["Size", "Name", "Tag"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnOrder).toEqual([
      "size",
      "name",
      "tag",
    ]);
  });

  it("disables Move right on a center column right before a right-pinned column", async () => {
    const user = userEvent.setup();
    renderTable(ROWS, undefined, RIGHT_PINNED_COLUMNS);
    const grid = await findGrid();
    expect(headerCells(grid).map(headerLabel)).toEqual(["Name", "Size", "Tag"]);

    await openMenuWithArrowDown(user, grid, 1);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Move right" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );

    await pressDisabledMenuItem(user, "Move right");

    expect(headerCells(grid).map(headerLabel)).toEqual(["Name", "Size", "Tag"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnOrder).toBeUndefined();
  });

  it("pins a column right, moving it last with a sticky right offset", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);

    await chooseMenuItem(user, "Pin right");

    const headers = headerCells(grid);
    expect(headers.map(headerLabel)).toEqual(["Size", "Tag", "Name"]);
    expect(headers[2]?.style.position).toBe("sticky");
    expect(headers[2]?.style.right).toBe("0px");
    const lastCell = within(bodyRows(grid)[0] as HTMLElement).getAllByRole("gridcell")[2];
    expect(lastCell).toHaveTextContent("Charlie");
    expect(lastCell?.style.position).toBe("sticky");
    expect(lastCell?.style.right).toBe("0px");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.pinnedColumns).toEqual({
      name: "right",
    });
  });

  it("restores a moved and a right-pinned column after unmounting and rerendering", async () => {
    const user = userEvent.setup();
    const view = renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);

    await chooseMenuItem(user, "Move right");
    const reordered = headerCells(grid);
    expect(reordered.map(headerLabel)).toEqual(["Size", "Name", "Tag"]);

    await waitFor(() => expect(reordered[1]).toHaveFocus());
    await user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(reordered[0]).toHaveFocus());
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    const menu = await screen.findByRole("menu");
    await waitFor(() => {
      const items = within(menu).getAllByRole("menuitem");
      expect(items.some((item) => item === document.activeElement)).toBe(true);
    });

    await chooseMenuItem(user, "Pin right");

    const headers = headerCells(grid);
    expect(headers.map(headerLabel)).toEqual(["Name", "Tag", "Size"]);
    expect(headers[2]?.style.position).toBe("sticky");
    expect(headers[2]?.style.right).toBe("0px");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnOrder).toEqual([
      "size",
      "name",
      "tag",
    ]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.pinnedColumns).toEqual({
      size: "right",
    });

    view.unmount();
    renderTable();
    const remounted = await findGrid();
    const remountedHeaders = headerCells(remounted);
    expect(remountedHeaders.map(headerLabel)).toEqual(["Name", "Tag", "Size"]);
    expect(remountedHeaders[2]?.style.position).toBe("sticky");
    expect(remountedHeaders[2]?.style.right).toBe("0px");
  });

  it("unpins a right-pinned column back to the center", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { pinnedColumns: { size: "right" } });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 2);

    await chooseMenuItem(user, "Unpin");

    const headers = headerCells(grid);
    expect(headers.map(headerLabel)).toEqual(["Name", "Size", "Tag"]);
    expect(headers[1]?.style.position).toBe("");
    expect(headers[1]?.style.right).toBe("");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.pinnedColumns).toEqual({
      size: "none",
    });
  });

  it("disables Pin left when the column is already pinned left", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { pinnedColumns: { name: "left" } });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Pin left" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(within(menu).getByRole("menuitem", { name: "Pin right" })).not.toHaveAttribute(
      "aria-disabled",
      "true"
    );

    await pressDisabledMenuItem(user, "Pin left");

    expect(useDataTableViewStore.getState().views[TABLE_ID]?.pinnedColumns).toEqual({
      name: "left",
    });
    expect(headerCells(grid)[0]?.style.position).toBe("sticky");
  });

  it("disables Pin right when the column is already pinned right", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { pinnedColumns: { name: "right" } });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 2);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Pin right" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(within(menu).getByRole("menuitem", { name: "Pin left" })).not.toHaveAttribute(
      "aria-disabled",
      "true"
    );

    await pressDisabledMenuItem(user, "Pin right");

    expect(useDataTableViewStore.getState().views[TABLE_ID]?.pinnedColumns).toEqual({
      name: "right",
    });
    expect(headerCells(grid)[2]?.style.position).toBe("sticky");
  });

  it("disables Unpin when the column is not pinned", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await openMenuWithArrowDown(user, grid, 0);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Unpin" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(within(menu).getByRole("menuitem", { name: "Pin left" })).not.toHaveAttribute(
      "aria-disabled",
      "true"
    );

    await pressDisabledMenuItem(user, "Unpin");

    expect(useDataTableViewStore.getState().views[TABLE_ID]?.pinnedColumns ?? {}).toEqual({});
    expect(headerCells(grid)[0]?.style.position).toBe("");
  });

  it("narrows a column by 16 pixels from its rendered width and stops at the 48 px minimum", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { columnWidths: { name: 80 } });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const header = await openMenuWithArrowDown(user, grid, 0);
    let renderedBefore = Number.parseFloat(header.style.width);
    expect(renderedBefore).toBe(80);

    await chooseMenuItem(user, "Narrower");
    let renderedAfter = Number.parseFloat(headerCells(grid)[0]?.style.width ?? "");
    expect(renderedAfter).toBe(Math.max(48, renderedBefore - 16));
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({
      name: renderedAfter,
    });

    await reopenMenu(user, header);
    await chooseMenuItem(user, "Narrower");
    renderedBefore = renderedAfter;
    renderedAfter = Number.parseFloat(headerCells(grid)[0]?.style.width ?? "");
    expect(renderedAfter).toBe(Math.max(48, renderedBefore - 16));
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({
      name: renderedAfter,
    });

    await reopenMenu(user, header);
    const menu = await screen.findByRole("menu");
    const narrower = within(menu).getByRole("menuitem", { name: "Narrower" });
    expect(narrower).toHaveAttribute("aria-disabled", "true");
    await pressDisabledMenuItem(user, "Narrower");
    expect(Number.parseFloat(headerCells(grid)[0]?.style.width ?? "")).toBe(48);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({
      name: 48,
    });
  });

  it("disables Narrower at the 48 px minimum and keeps the width", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { columnWidths: { name: 48 } });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const header = await openMenuWithArrowDown(user, grid, 0);
    expect(Number.parseFloat(header.style.width)).toBe(48);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Narrower" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(within(menu).getByRole("menuitem", { name: "Wider" })).not.toHaveAttribute(
      "aria-disabled",
      "true"
    );

    await pressDisabledMenuItem(user, "Narrower");

    expect(Number.parseFloat(headerCells(grid)[0]?.style.width ?? "")).toBe(48);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({
      name: 48,
    });
  });

  it("opens the menu from the visible trigger button with Enter", async () => {
    const user = userEvent.setup();
    renderTable();
    await findGrid();

    const trigger = screen.getByRole("button", { name: "Column options for Name" });
    expect(trigger).toBeVisible();
    trigger.focus();
    await user.keyboard("{Enter}");

    await screen.findByRole("menu");
  });

  it("shows an Actions header for the row actions column and still opens the column menu by keyboard", async () => {
    const user = userEvent.setup();
    renderTable(ROWS, () => [{ id: "open", label: "Open", onAction: vi.fn() }]);
    const grid = await findGrid();

    const actionsHeader = within(grid).getByRole("columnheader", { name: "Actions" });
    expect(actionsHeader).toHaveTextContent("Actions");
    expect(actionsHeader.className).toContain("text-xs");
    expect(actionsHeader.className).toContain("font-medium");
    expect(actionsHeader.className).toContain("text-muted-foreground");

    await openMenuWithArrowDown(user, grid, 0);
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("closes the menu with Escape and returns focus to the header cell", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const header = await openMenuWithArrowDown(user, grid, 0);
    await user.keyboard("{ArrowDown}");

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() => expect(header).toHaveFocus());
  });
});
