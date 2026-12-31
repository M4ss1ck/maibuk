import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemAction } from "@/components/ui";
import { DataTable } from "@/components/ui/data-table/DataTable";
import { fitPercentWidths } from "@/components/ui/data-table/DataTableGrid";
import type { DataTableColumnDef, DataTableProps } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const ROW_HEIGHT = 44;
const VIEWPORT_HEIGHT = 440;
const TABLE_ID = "test.gallery-look";
const LABEL = "Books";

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
beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

interface TestRow {
  id: string;
  name: string;
  words: number;
  tag: string;
}

const ROWS: TestRow[] = [
  { id: "row-1", name: "Charlie", words: 20, tag: "t1" },
  { id: "row-2", name: "Alice", words: 30, tag: "t2" },
  { id: "row-3", name: "Bob", words: 10, tag: "t3" },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
  { id: "words", kind: "number", header: "Words", value: (row) => row.words, align: "end" },
  {
    id: "tag",
    kind: "custom",
    header: "Tag",
    headerHidden: true,
    cell: (row) => <em>{row.tag}</em>,
  },
];

const ROW_ACTIONS = (): ItemAction[] => [{ id: "open", label: "Open", onAction: () => {} }];

function renderTable(props: Partial<DataTableProps<TestRow>> = {}) {
  return render(
    <DataTable
      tableId={TABLE_ID}
      label={LABEL}
      columns={COLUMNS}
      rows={ROWS}
      getRowId={(row) => row.id}
      locale="en"
      rowActions={ROW_ACTIONS}
      {...props}
    />
  );
}

async function findGrid(): Promise<HTMLElement> {
  return screen.findByRole("grid", { name: LABEL });
}

function headerRow(grid: HTMLElement): HTMLElement {
  const row = within(grid)
    .getAllByRole("row")
    .find((candidate) => candidate.getAttribute("aria-rowindex") === "1");
  if (row === undefined) throw new Error("No header row");
  return row;
}

function bodyRow(grid: HTMLElement, rowIndex: number): HTMLElement {
  const row = within(grid)
    .getAllByRole("row")
    .find((candidate) => candidate.getAttribute("aria-rowindex") === String(rowIndex));
  if (row === undefined) throw new Error(`No body row ${rowIndex}`);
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

describe("Data Table defaults", () => {
  it("keeps the boxed look, toolbar, header menu and equal row and header heights", async () => {
    renderTable();
    const grid = await findGrid();
    expect(screen.getByRole("searchbox", { name: "dataTable.search" })).toBeTruthy();
    expect(grid.className).toContain("rounded-lg");
    expect(grid.className).toContain("border-border");
    expect(grid.className).toContain("bg-card");
    expect(within(headerRow(grid)).getByText("dataTable.actionsHeader").className).not.toContain(
      "sr-only"
    );
    expect(
      screen.getAllByRole("button", { name: "dataTable.columnOptions" }).length
    ).toBeGreaterThan(0);
    expect(headerRow(grid).style.height).toBe("44px");
    expect(bodyRow(grid, 2).style.minHeight).toBe("44px");
  });
});

describe("Data Table presentation options", () => {
  it("toolbar false hides the search but keeps sorting and the row menu by keyboard", async () => {
    const user = userEvent.setup();
    renderTable({ toolbar: false });
    const grid = await findGrid();
    expect(screen.queryByRole("searchbox")).toBeNull();

    const header = await focusHeader(user, grid, 0);
    await user.keyboard("{Enter}");
    expect(header.getAttribute("aria-sort")).toBe("ascending");

    await tabIntoGrid(user);
    await user.keyboard("{ArrowDown}{End}{Enter}");
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it("columnControls false removes the column menu, Alt+ArrowDown and column resizing, but Enter still sorts", async () => {
    const user = userEvent.setup();
    renderTable({ columnControls: false });
    const grid = await findGrid();
    expect(screen.queryAllByRole("button", { name: "dataTable.columnOptions" })).toHaveLength(0);

    const header = await focusHeader(user, grid, 0);
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(screen.queryByRole("menu")).toBeNull();

    await user.keyboard("{Enter}");
    expect(header.getAttribute("aria-sort")).toBe("ascending");
  });

  it("plain look shows the sort icon only on the sorted column and names the actions header for screen readers", async () => {
    const user = userEvent.setup();
    renderTable({ look: "plain", columnControls: false });
    const grid = await findGrid();
    const headers = within(grid).getAllByRole("columnheader");
    expect(headers[0]?.querySelector("svg")).toBeNull();

    await focusHeader(user, grid, 0);
    await user.keyboard("{Enter}");
    expect(headers[0]?.querySelector("svg")).not.toBeNull();
    expect(headers[1]?.querySelector("svg")).toBeNull();

    const actionsHeader = screen.getByRole("columnheader", { name: "dataTable.actionsHeader" });
    expect(actionsHeader.querySelector("span")?.className).toContain("sr-only");
  });

  it("applies custom row and header heights to the right rows", async () => {
    renderTable({ rowHeight: 58, headerHeight: 36 });
    const grid = await findGrid();
    expect(headerRow(grid).style.height).toBe("36px");
    expect(bodyRow(grid, 2).style.minHeight).toBe("58px");
    expect(within(headerRow(grid)).getAllByRole("columnheader")[0]?.style.height).toBe("35px");
  });

  it("right-aligns an end column and keeps a sr-only header findable by name", async () => {
    renderTable();
    const grid = await findGrid();
    const words = within(grid).getByRole("columnheader", { name: "Words" });
    expect(words.className).toContain("justify-end");
    expect(words.className).toContain("text-right");
    const tag = within(grid).getByRole("columnheader", { name: "Tag" });
    expect(tag.querySelector("span")?.className).toContain("sr-only");
  });

  it("fit columns turns percentages into pixel widths and fills the scroller", async () => {
    const percentColumns: DataTableColumnDef<TestRow>[] = [
      { ...COLUMNS[0], width: 50 },
      { ...COLUMNS[1], width: 15 },
      { ...COLUMNS[2], width: 35 },
    ];
    renderTable({ columns: percentColumns, fitColumns: true, rowActions: undefined });
    const grid = await findGrid();
    expect(within(grid).getByRole("columnheader", { name: "Name" }).style.width).toBe("400px");
    expect(within(grid).getByRole("columnheader", { name: "Words" }).style.width).toBe("120px");
    expect(within(grid).getByRole("columnheader", { name: "Tag" }).style.width).toBe("280px");
  });
});

describe("fitPercentWidths", () => {
  it("gives percentages of the width and the actions column the rest", () => {
    expect(fitPercentWidths([50, 15, 12, 17], 1000, true)).toEqual({
      widths: [500, 150, 120, 170],
      actionsWidth: 60,
    });
  });

  it("keeps the actions column at 44px and takes the missing pixels from the first column", () => {
    const result = fitPercentWidths([50, 15, 12, 17], 390, true);
    expect(result.actionsWidth).toBe(44);
    expect(result.widths).toEqual([174, 59, 47, 66]);
    expect(result.widths.reduce((sum, width) => sum + width, 0) + result.actionsWidth).toBe(390);
  });

  it("gives the last column the remainder when there is no actions column", () => {
    expect(fitPercentWidths([50, 15, 12], 1000, false)).toEqual({
      widths: [500, 150, 350],
      actionsWidth: 0,
    });
  });
});
