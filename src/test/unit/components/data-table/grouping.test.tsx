import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import type { AggregationSpec } from "@/features/data-table";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

const STRINGS: Record<string, string> = {
  "common.yes": "Yes",
  "common.no": "No",
  "dataTable.search": "Search",
  "dataTable.searchPlaceholder": "Search rows",
  "dataTable.filters": "Filters",
  "dataTable.filtersActive": "Filters, {{count}} active",
  "dataTable.clearFilters": "Clear filters",
  "dataTable.clearAll": "Clear all",
  "dataTable.rowCount": "{{shown}} of {{total}} rows",
  "dataTable.noRowsMatch": "No rows match",
  "dataTable.matchCount": "{{count}} matches",
  "dataTable.filterBy": "Filter by {{column}}",
  "dataTable.minimum": "{{column}} minimum",
  "dataTable.maximum": "{{column}} maximum",
  "dataTable.dateFrom": "{{column}} from",
  "dataTable.dateTo": "{{column}} to",
  "dataTable.rangeSummary": "{{from}} to {{to}}",
  "dataTable.minSummary": "At least {{value}}",
  "dataTable.maxSummary": "At most {{value}}",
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
  "dataTable.groupByColumn": "Group by this column",
  "dataTable.ungroup": "Ungroup",
  "dataTable.groupEmpty": "Empty",
  "dataTable.groupCount": "{{count}} rows",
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
const TABLE_ID = "test.grouping";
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
  status: string | null;
  pages: number;
}

const ROWS: TestRow[] = [
  { id: "draft-1", name: "Draft one", status: "Draft", pages: 1000 },
  { id: "draft-2", name: "Draft two", status: "Draft", pages: 2000 },
  { id: "done-1", name: "Done one", status: "Done", pages: 500 },
  { id: "none-1", name: "Unfiled", status: null, pages: 25 },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "status", kind: "text", header: "Status", value: (row) => row.status },
  { id: "pages", kind: "number", header: "Pages", value: (row) => row.pages },
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
];

interface RenderOptions {
  rows?: TestRow[];
  groupBy?: string;
  aggregations?: readonly AggregationSpec[];
  getParentId?: (row: TestRow) => string | null;
}

function renderTable(options: RenderOptions = {}) {
  const { rows = ROWS, ...props } = options;
  return render(
    <DataTable
      tableId={TABLE_ID}
      label={LABEL}
      columns={COLUMNS}
      rows={rows}
      getRowId={(row) => row.id}
      locale="en"
      {...props}
    />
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

function headerCells(grid: HTMLElement): HTMLElement[] {
  return within(grid).getAllByRole("columnheader");
}

function groupRows(grid: HTMLElement): HTMLElement[] {
  return bodyRows(grid).filter((row) => row.getAttribute("aria-level") === "1");
}

function memberRows(grid: HTMLElement): HTMLElement[] {
  return bodyRows(grid).filter((row) => row.getAttribute("aria-level") === "2");
}

function groupRowFor(grid: HTMLElement, value: string): HTMLElement {
  const row = groupRows(grid).find((candidate) => within(candidate).queryByText(value) !== null);
  if (row === undefined) throw new Error(`Group ${value} is missing`);
  return row;
}

async function focusFirstCell(
  user: ReturnType<typeof userEvent.setup>,
  grid: HTMLElement
): Promise<HTMLElement> {
  for (let step = 0; step < 40; step += 1) {
    if (document.activeElement === cellAt(grid, 0, 0)) return cellAt(grid, 0, 0);
    await user.tab();
  }
  throw new Error("Could not focus the first body cell");
}

async function focusHeader(
  user: ReturnType<typeof userEvent.setup>,
  grid: HTMLElement,
  columnIndex: number
): Promise<HTMLElement> {
  await focusFirstCell(user, grid);
  await user.keyboard("{ArrowUp}");
  for (let step = 0; step < columnIndex; step += 1) await user.keyboard("{ArrowRight}");
  const header = headerCells(grid)[columnIndex];
  if (header === undefined) throw new Error(`Header ${columnIndex} is missing`);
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

async function chooseMenuItem(
  user: ReturnType<typeof userEvent.setup>,
  name: string
): Promise<void> {
  const entry = await screen.findByRole("menuitem", { name });
  for (let step = 0; step < 30 && document.activeElement !== entry; step += 1) {
    await user.keyboard("{ArrowDown}");
  }
  expect(entry).toHaveFocus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

describe("DataTable row grouping", () => {
  it("groups rows by a column chosen from the header menu opened by keyboard", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();

    await openMenuWithArrowDown(user, grid, 0);
    await chooseMenuItem(user, "Group by this column");

    expect(useDataTableViewStore.getState().views[TABLE_ID]?.groupBy).toBe("status");
    await waitFor(() => expect(groupRows(grid)).toHaveLength(3));
    expect(groupRows(grid).every((row) => row.getAttribute("aria-expanded") === "true")).toBe(true);
    expect(memberRows(grid)).toHaveLength(4);
    expect(memberRows(grid).every((row) => row.getAttribute("aria-level") === "2")).toBe(true);

    const draft = groupRowFor(grid, "Draft");
    expect(draft).toHaveAttribute("aria-level", "1");
    expect(draft).toHaveAttribute("aria-expanded", "true");
    expect(within(draft).getAllByRole("gridcell")[0]).toHaveTextContent("Draft");
    expect(within(draft).getByText("2 rows")).toBeInTheDocument();

    const empty = groupRowFor(grid, "Empty");
    expect(within(empty).getByText("Empty")).toBeInTheDocument();
    expect(within(empty).getByText("1 rows")).toBeInTheDocument();
  });

  it("marks group headers at level 1 and members at level 2 and toggles with the keyboard", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { groupBy: "status" });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();

    const group = groupRowFor(grid, "Done");
    expect(group).toHaveAttribute("aria-level", "1");
    expect(group).toHaveAttribute("aria-expanded", "true");
    expect(within(group).getAllByRole("gridcell")[0]).toHaveTextContent("Done");
    expect(within(group).getByText("1 rows")).toBeInTheDocument();
    expect(memberRows(grid)).toHaveLength(4);
    expect(within(grid).getByText("Done one")).toBeInTheDocument();

    await focusFirstCell(user, grid);
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    await user.keyboard("{ArrowLeft}");
    await waitFor(() =>
      expect(groupRowFor(grid, "Done")).toHaveAttribute("aria-expanded", "false")
    );
    expect(within(grid).queryByText("Done one")).not.toBeInTheDocument();
    expect(memberRows(grid)).toHaveLength(3);

    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(groupRowFor(grid, "Done")).toHaveAttribute("aria-expanded", "true"));
    expect(within(grid).getByText("Done one")).toBeInTheDocument();

    await user.keyboard("{ArrowRight}");
    expect(cellAt(grid, 1, 0)).toHaveFocus();

    await user.keyboard("{ArrowLeft}");
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(groupRowFor(grid, "Done")).toHaveAttribute("aria-expanded", "false")
    );
    await user.keyboard("{Enter}");
    await waitFor(() => expect(groupRowFor(grid, "Done")).toHaveAttribute("aria-expanded", "true"));
  });

  it("shows a sum aggregate formatted with Intl.NumberFormat and recomputes it after filtering", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { groupBy: "status" });
    const user = userEvent.setup();
    renderTable({ aggregations: [{ columnId: "pages", fn: "sum" }] });
    const grid = await findGrid();

    const draftBefore = groupRowFor(grid, "Draft");
    expect(within(draftBefore).getAllByRole("gridcell")[1]).toHaveTextContent(
      new Intl.NumberFormat("en").format(3000)
    );
    expect(within(draftBefore).getAllByRole("gridcell")[1]).toHaveTextContent("3,000");

    const search = screen.getByRole("searchbox", { name: "Search" });
    await user.type(search, "Draft one");

    await waitFor(() => {
      const draftAfter = groupRowFor(grid, "Draft");
      expect(within(draftAfter).getAllByRole("gridcell")[1]).toHaveTextContent("1,000");
      expect(within(draftAfter).getByText("1 rows")).toBeInTheDocument();
    });
    expect(groupRows(grid)).toHaveLength(1);
  });

  it("restores flat rows from Ungroup in the header menu", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { groupBy: "status" });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    expect(groupRows(grid)).toHaveLength(3);

    await openMenuWithArrowDown(user, grid, 0);
    await chooseMenuItem(user, "Ungroup");

    expect(useDataTableViewStore.getState().views[TABLE_ID]?.groupBy).toBeNull();
    await waitFor(() => expect(groupRows(grid)).toHaveLength(0));
    expect(bodyRows(grid)).toHaveLength(4);
    expect(bodyRows(grid).every((row) => row.getAttribute("aria-level") === null)).toBe(true);
  });

  it("throws when a table has tree rows and groups", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() =>
        renderTable({
          getParentId: (row) => (row.id === "draft-2" ? "draft-1" : null),
          groupBy: "status",
        })
      ).toThrow("A Data Table has tree rows or groups, not both");
    } finally {
      consoleError.mockRestore();
    }
  });
});
