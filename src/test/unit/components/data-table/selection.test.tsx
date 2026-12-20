import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableBulkAction } from "@/components/ui/data-table/types";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

const STRINGS: Record<string, string> = {
  "common.yes": "Yes",
  "common.no": "No",
  "dataTable.columnOptions": "Column options for {{column}}",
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
  "dataTable.search": "Search",
  "dataTable.searchPlaceholder": "Search rows",
  "dataTable.filters": "Filters",
  "dataTable.filtersActive": "Filters, {{count}} active",
  "dataTable.clearFilters": "Clear filters",
  "dataTable.rowCount": "{{shown}} of {{total}} rows",
  "dataTable.noRowsMatch": "No rows match",
  "dataTable.selected": "{{count}} selected",
  "dataTable.selectAllMatching": "Select all {{count}} matching",
  "dataTable.allMatchingSelected": "All {{count}} matching selected",
  "dataTable.clearSelection": "Clear selection",
  "dataTable.selectionBar": "Selection actions",
  "dataTable.selectRow": "Select row",
  "dataTable.selectPage": "Select all rows on this page",
  "dataTable.pagination": "Pagination",
  "dataTable.pagerFirst": "First page",
  "dataTable.pagerPrevious": "Previous",
  "dataTable.pagerNext": "Next",
  "dataTable.pagerLast": "Last page",
  "dataTable.pagerPage": "Page {{page}} of {{pages}}",
  "dataTable.confirmBulk": "{{action}} {{count}} rows?",
  "dataTable.confirm": "Confirm",
  "dataTable.cancel": "Cancel",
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
const TABLE_ID = "test.selection";
const LABEL = "Files";
const COMMAND_EXEMPT = "Data Table Commands land in the Commands ticket";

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
}

const ROWS: TestRow[] = [
  { id: "row-1", name: "Alpha", size: 1 },
  { id: "row-2", name: "Beta", size: 2 },
  { id: "row-3", name: "Gamma", size: 3 },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
  { id: "size", kind: "number", header: "Size", value: (row) => row.size },
];

interface RenderOptions {
  rows?: TestRow[];
  columns?: DataTableColumnDef<TestRow>[];
  selectable?: boolean;
  pageSize?: number;
  bulkActions?: DataTableBulkAction[];
  onSelectionChange?: (ids: readonly string[]) => void;
  after?: boolean;
}

function renderTable(options: RenderOptions = {}) {
  const {
    rows = ROWS,
    columns = COLUMNS,
    selectable = true,
    pageSize,
    bulkActions,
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
        pageSize={pageSize}
        bulkActions={bulkActions}
        onSelectionChange={onSelectionChange}
      />
      <button type="button">After</button>
    </>
  );
}

async function findGrid(): Promise<HTMLElement> {
  return screen.findByRole("grid", { name: LABEL });
}

function headerCells(grid: HTMLElement): HTMLElement[] {
  return within(grid).getAllByRole("columnheader");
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

function firstTextColumnTexts(grid: HTMLElement): string[] {
  return bodyRows(grid).map((row) => within(row).getAllByRole("gridcell")[1]?.textContent ?? "");
}

function cellAt(grid: HTMLElement, rowIndex: number, columnIndex: number): HTMLElement {
  const row = bodyRows(grid)[rowIndex];
  const cell = row === undefined ? undefined : within(row).getAllByRole("gridcell")[columnIndex];
  if (cell === undefined) throw new Error(`Cell ${rowIndex},${columnIndex} is missing`);
  return cell;
}

async function tabTo(user: ReturnType<typeof userEvent.setup>, target: HTMLElement) {
  for (let attempt = 0; attempt < 20 && document.activeElement !== target; attempt++) {
    await user.tab();
  }
  expect(target).toHaveFocus();
}

async function shiftTabTo(user: ReturnType<typeof userEvent.setup>, target: HTMLElement) {
  for (let attempt = 0; attempt < 20 && document.activeElement !== target; attempt++) {
    await user.tab({ shift: true });
  }
  expect(target).toHaveFocus();
}

async function focusFirstGridCell(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  for (let step = 0; step < 20; step += 1) {
    await user.tab();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('[role="grid"]') !== null) {
      return active;
    }
  }
  throw new Error("Tab never reached the grid");
}

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

describe("DataTable selection", () => {
  it("toggles a row with Space and shows the selection bar with the count", async () => {
    const user = userEvent.setup();
    renderTable({ bulkActions: [{ id: "archive", label: "Archive", onAction: vi.fn() }] });
    const grid = await findGrid();
    expect(screen.queryByRole("region", { name: "Selection actions" })).not.toBeInTheDocument();

    await focusFirstGridCell(user);
    expect(cellAt(grid, 0, 0)).toHaveFocus();
    await user.keyboard(" ");

    const bar = screen.getByRole("region", { name: "Selection actions" });
    expect(bar).toHaveTextContent("1 selected");
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "true");
    expect(bodyRows(grid)[1]).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("status")).toHaveTextContent("1 selected");

    await user.keyboard(" ");
    expect(screen.queryByRole("region", { name: "Selection actions" })).not.toBeInTheDocument();
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "false");
  });

  it("selects the page from the header checkbox cell and offers selecting all matching", async () => {
    const onAction = vi.fn();
    const bulkActions: DataTableBulkAction[] = [
      { id: "archive", label: "Archive", onAction },
      { id: "delete", label: "Delete", isDestructive: true, onAction },
    ];
    const user = userEvent.setup();
    renderTable({ pageSize: 2, bulkActions });
    const grid = await findGrid();

    await user.tab();
    const search = screen.getByRole("searchbox", { name: "Search" });
    expect(search).toHaveFocus();
    await user.type(search, "a");
    await focusFirstGridCell(user);
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(headerCells(grid)[0]).toHaveFocus();
    await user.keyboard("{ArrowRight}{Enter}");
    expect(headerCells(grid)[1]).toHaveAttribute("aria-sort", "ascending");
    await user.keyboard("{ArrowLeft}");
    expect(headerCells(grid)[0]).toHaveFocus();
    await user.keyboard(" ");

    const bar = screen.getByRole("region", { name: "Selection actions" });
    expect(bar).toHaveTextContent("2 selected");
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "true");
    expect(bodyRows(grid)[1]).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("checkbox", { name: "Select all rows on this page" })).toBeChecked();

    const offer = screen.getByRole("button", { name: "Select all 3 matching" });
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(offer).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(bar).toHaveTextContent("All 3 matching selected");
    expect(
      screen.queryByRole("button", { name: /Select all \d+ matching/ })
    ).not.toBeInTheDocument();

    const archive = within(bar).getByRole("button", { name: "Archive" });
    expect(archive).toHaveAttribute("data-command-exempt", COMMAND_EXEMPT);
    await user.tab();
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveFocus();
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(archive).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(onAction).toHaveBeenCalledWith({
      ids: null,
      filter: { search: "a", columns: {} },
      sort: [{ columnId: "name", direction: "asc" }],
      count: 3,
    });
  });

  it("shows the header checkbox as indeterminate when only some rows are selected", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusFirstGridCell(user);
    await user.keyboard(" ");

    const headerCheckbox = screen.getByRole("checkbox", { name: "Select all rows on this page" });
    expect(headerCheckbox).toBePartiallyChecked();
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "true");

    headerCells(grid)[0]?.focus();
    await user.keyboard(" ");

    expect(screen.getByRole("region", { name: "Selection actions" })).toHaveTextContent(
      "3 selected"
    );
    expect(headerCheckbox).toBeChecked();

    await user.keyboard(" ");
    expect(screen.queryByRole("region", { name: "Selection actions" })).not.toBeInTheDocument();
  });

  it("sends explicit selected ids to a bulk action and styles destructive actions", async () => {
    const onAction = vi.fn();
    const bulkActions: DataTableBulkAction[] = [
      { id: "archive", label: "Archive", onAction },
      { id: "delete", label: "Delete", isDestructive: true, onAction },
    ];
    const user = userEvent.setup();
    renderTable({ bulkActions });
    const grid = await findGrid();
    await focusFirstGridCell(user);

    await user.keyboard(" ");
    await user.keyboard("{ArrowDown}");
    expect(cellAt(grid, 1, 0)).toHaveFocus();
    await user.keyboard(" ");

    const bar = screen.getByRole("region", { name: "Selection actions" });
    expect(bar).toHaveTextContent("2 selected");
    const deleteButton = within(bar).getByRole("button", { name: "Delete" });
    expect(deleteButton.className).toContain("bg-destructive");
    expect(deleteButton).toHaveAttribute("data-command-exempt", COMMAND_EXEMPT);
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(deleteButton).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(onAction).not.toHaveBeenCalled();
    expect(bar).toHaveTextContent("Delete 2 rows?");
    expect(within(bar).getByRole("button", { name: "Confirm" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith({
      ids: ["row-1", "row-2"],
      filter: { search: "", columns: {} },
      sort: [],
      count: 2,
    });
  });

  it("returns focus to the grid when Clear selection is activated", async () => {
    const user = userEvent.setup();
    renderTable({ bulkActions: [{ id: "archive", label: "Archive", onAction: vi.fn() }] });
    const grid = await findGrid();
    await focusFirstGridCell(user);
    await user.keyboard(" ");

    const clear = screen.getByRole("button", { name: "Clear selection" });
    expect(clear).toHaveAttribute("data-command-exempt", COMMAND_EXEMPT);
    await user.tab({ shift: true });
    expect(clear).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(screen.queryByRole("region", { name: "Selection actions" })).not.toBeInTheDocument();
    expect(cellAt(grid, 0, 0)).toHaveFocus();
  });

  it("reports selected ids on Space toggles and Clear selection", async () => {
    const onSelectionChange = vi.fn();
    const user = userEvent.setup();
    renderTable({
      onSelectionChange,
      bulkActions: [{ id: "archive", label: "Archive", onAction: vi.fn() }],
    });
    await findGrid();
    expect(onSelectionChange).not.toHaveBeenCalled();

    await focusFirstGridCell(user);
    await user.keyboard(" ");
    expect(onSelectionChange).toHaveBeenLastCalledWith(["row-1"]);

    await user.keyboard("{ArrowDown}");
    await user.keyboard(" ");
    expect(onSelectionChange).toHaveBeenLastCalledWith(["row-1", "row-2"]);

    await user.keyboard(" ");
    expect(onSelectionChange).toHaveBeenLastCalledWith(["row-1"]);

    const clear = screen.getByRole("button", { name: "Clear selection" });
    await user.tab({ shift: true });
    expect(clear).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onSelectionChange).toHaveBeenLastCalledWith([]);
  });

  it("reports selected ids after a selected row leaves the rows prop", async () => {
    const onSelectionChange = vi.fn();
    const user = userEvent.setup();
    const view = renderTable({ onSelectionChange });
    await findGrid();
    await focusFirstGridCell(user);
    await user.keyboard(" ");
    await user.keyboard("{ArrowDown}");
    await user.keyboard(" ");
    expect(onSelectionChange).toHaveBeenLastCalledWith(["row-1", "row-2"]);

    view.rerender(
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={COLUMNS}
        rows={ROWS.slice(1)}
        getRowId={(row) => row.id}
        locale="en"
        selectable
        onSelectionChange={onSelectionChange}
      />
    );
    await waitFor(() => expect(onSelectionChange).toHaveBeenLastCalledWith(["row-2"]));
  });

  it("does not add Tab stops: Tab leaves the grid", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusFirstGridCell(user);
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    await user.tab();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
  });

  it("pages with Previous and Next and selects only the rows on the page", async () => {
    const rows: TestRow[] = [
      { id: "row-1", name: "Alpha", size: 1 },
      { id: "row-2", name: "Beta", size: 2 },
      { id: "row-3", name: "Gamma", size: 3 },
      { id: "row-4", name: "Delta", size: 4 },
    ];
    const user = userEvent.setup();
    renderTable({ rows, pageSize: 2 });
    const grid = await findGrid();

    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(firstTextColumnTexts(grid)).toEqual(["Alpha", "Beta"]);

    await user.tab();
    const search = screen.getByRole("searchbox", { name: "Search" });
    expect(search).toHaveFocus();
    const next = screen.getByRole("button", { name: "Next" });
    await tabTo(user, next);
    await user.keyboard("{Enter}");
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    expect(firstTextColumnTexts(grid)).toEqual(["Gamma", "Delta"]);
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Enter}");
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();

    const previous = screen.getByRole("button", { name: "Previous" });
    await shiftTabTo(user, previous);
    await user.keyboard("{Enter}");
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(firstTextColumnTexts(grid)).toEqual(["Alpha", "Beta"]);

    await shiftTabTo(user, cellAt(grid, 0, 0));
    await user.keyboard("{ArrowUp}");
    expect(headerCells(grid)[0]).toHaveFocus();
    await user.keyboard(" ");
    expect(screen.getByRole("region", { name: "Selection actions" })).toHaveTextContent(
      "2 selected"
    );
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "true");
    expect(bodyRows(grid)[1]).toHaveAttribute("aria-selected", "true");

    await tabTo(user, next);
    await user.keyboard("{Enter}");
    expect(firstTextColumnTexts(grid)).toEqual(["Gamma", "Delta"]);
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "false");
    expect(bodyRows(grid)[1]).toHaveAttribute("aria-selected", "false");
  });

  it("jumps to the first and last page from the pager", async () => {
    const user = userEvent.setup();
    renderTable({ pageSize: 2 });
    await findGrid();

    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Last page" }));
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "First page" }));
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
  });

  it("resets to the first page when the filter or sort changes", async () => {
    const rows: TestRow[] = [
      { id: "row-1", name: "Alpha", size: 1 },
      { id: "row-2", name: "Beta", size: 2 },
      { id: "row-3", name: "Gamma", size: 3 },
      { id: "row-4", name: "Delta", size: 4 },
    ];
    const user = userEvent.setup();
    renderTable({ rows, pageSize: 2 });
    const grid = await findGrid();

    await user.tab();
    const search = screen.getByRole("searchbox", { name: "Search" });
    expect(search).toHaveFocus();
    const next = screen.getByRole("button", { name: "Next" });
    await tabTo(user, next);
    await user.keyboard("{Enter}");
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();

    await shiftTabTo(user, search);
    await user.type(search, "a");
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(firstTextColumnTexts(grid)).toEqual(["Alpha", "Beta"]);

    await tabTo(user, next);
    await user.keyboard("{Enter}");
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();

    await shiftTabTo(user, cellAt(grid, 0, 0));
    await user.keyboard("{ArrowUp}{ArrowRight}");
    const nameHeader = headerCells(grid)[1] as HTMLElement;
    expect(nameHeader).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(firstTextColumnTexts(grid)).toEqual(["Alpha", "Beta"]);
  });

  it("drops a row that leaves the rows prop from the selection", async () => {
    const user = userEvent.setup();
    const view = renderTable({
      bulkActions: [{ id: "archive", label: "Archive", onAction: vi.fn() }],
    });
    await findGrid();
    await focusFirstGridCell(user);
    await user.keyboard(" ");
    await user.keyboard("{ArrowDown}");
    await user.keyboard(" ");
    expect(screen.getByRole("region", { name: "Selection actions" })).toHaveTextContent(
      "2 selected"
    );

    view.rerender(
      <>
        <DataTable
          tableId={TABLE_ID}
          label={LABEL}
          columns={COLUMNS}
          rows={ROWS.slice(1)}
          getRowId={(row) => row.id}
          locale="en"
          selectable
          bulkActions={[{ id: "archive", label: "Archive", onAction: vi.fn() }]}
        />
        <button type="button">After</button>
      </>
    );
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "Selection actions" })).toHaveTextContent(
        "1 selected"
      )
    );

    view.rerender(
      <>
        <DataTable
          tableId={TABLE_ID}
          label={LABEL}
          columns={COLUMNS}
          rows={ROWS}
          getRowId={(row) => row.id}
          locale="en"
          selectable
          bulkActions={[{ id: "archive", label: "Archive", onAction: vi.fn() }]}
        />
        <button type="button">After</button>
      </>
    );
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "Selection actions" })).toHaveTextContent(
        "1 selected"
      )
    );
    const gridAfter = await findGrid();
    expect(
      bodyRows(gridAfter).find(
        (row) => within(row).getAllByRole("gridcell")[1]?.textContent === "Alpha"
      )
    ).toHaveAttribute("aria-selected", "false");
  });

  it("does not let the header menu hide the checkbox column", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusFirstGridCell(user);
    await user.keyboard("{ArrowUp}");
    const selectionHeader = headerCells(grid)[0] as HTMLElement;
    expect(selectionHeader).toHaveFocus();
    expect(within(selectionHeader).queryByRole("button")).not.toBeInTheDocument();

    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(screen.queryByRole("menuitem", { name: "Hide" })).not.toBeInTheDocument();
  });
});
