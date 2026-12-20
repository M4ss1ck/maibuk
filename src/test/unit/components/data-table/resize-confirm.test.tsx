import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableBulkAction, DataTableColumnDef } from "@/components/ui/data-table/types";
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
  "dataTable.resizeColumn": "Resize column",
  "dataTable.resizingColumn": "Resizing {{column}}: {{width}} px",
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
  "dataTable.confirmBulk": "{{action}} {{count}} rows?",
  "dataTable.confirm": "Confirm",
  "dataTable.cancel": "Cancel",
  "dataTable.pagination": "Pagination",
  "dataTable.pagerPrevious": "Previous",
  "dataTable.pagerNext": "Next",
  "dataTable.pagerPage": "Page {{page}} of {{pages}}",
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
const TABLE_ID = "test.resize-confirm";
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

interface RenderOptions {
  selectable?: boolean;
  pageSize?: number;
  bulkActions?: DataTableBulkAction[];
}

function renderTable(options: RenderOptions = {}) {
  const { selectable = false, pageSize, bulkActions } = options;
  return render(
    <DataTable
      tableId={TABLE_ID}
      label={LABEL}
      columns={COLUMNS}
      rows={ROWS}
      getRowId={(row) => row.id}
      locale="en"
      selectable={selectable}
      pageSize={pageSize}
      bulkActions={bulkActions}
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

async function startResize(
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
  await chooseMenuItem(user, "Resize column");
  await waitFor(() => expect(header).toHaveFocus());
  return header;
}

async function focusFirstGridCell(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await tabIntoGrid(user);
  return document.activeElement as HTMLElement;
}

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

describe("DataTable column resize mode", () => {
  it("resizes with arrow keys from the rendered width, clamps at 48, steps 64 with Shift, and ends on Enter", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const header = await startResize(user, grid, 0);
    let rendered = headerWidth(grid, 0);
    expect(rendered).toBe(571);
    expect(header).toHaveTextContent(`Resizing Name: ${rendered} px`);
    expect(header.querySelector("[data-resize-indicator]")).not.toBeNull();

    await user.keyboard("{ArrowRight}{ArrowRight}");
    const widened = rendered + 32;
    expect(headerWidth(grid, 0)).toBe(widened);
    expect(header).toHaveFocus();
    expect(header).toHaveTextContent(`Resizing Name: ${widened} px`);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({
      name: widened,
    });

    rendered = widened;
    for (let step = 0; step < 40 && rendered > 48; step += 1) {
      await user.keyboard("{ArrowLeft}");
      const next = headerWidth(grid, 0);
      expect(next).toBe(Math.max(48, rendered - 16));
      rendered = next;
    }
    expect(rendered).toBe(48);
    await user.keyboard("{ArrowLeft}");
    expect(headerWidth(grid, 0)).toBe(48);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({
      name: 48,
    });

    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(headerWidth(grid, 0)).toBe(112);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({
      name: 112,
    });

    await user.keyboard("{Enter}");
    expect(header).not.toHaveTextContent("Resizing");
    expect(header.querySelector("[data-resize-indicator]")).toBeNull();

    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(headerCells(grid)[1]).toHaveFocus());
  });

  it("ends resize mode on Escape and arrows navigate again", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const header = await startResize(user, grid, 1);
    const renderedBefore = headerWidth(grid, 1);
    expect(renderedBefore).toBe(229);

    await user.keyboard("{ArrowRight}");
    expect(headerWidth(grid, 1)).toBe(renderedBefore + 16);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.columnWidths).toEqual({
      size: renderedBefore + 16,
    });
    expect(header).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(header).not.toHaveTextContent("Resizing");

    await user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(headerCells(grid)[0]).toHaveFocus());
  });

  it("ends resize mode when the header cell blurs", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const header = await startResize(user, grid, 0);

    expect(header.querySelector("[data-resize-indicator]")).not.toBeNull();
    await user.tab();
    expect(header).not.toHaveTextContent("Resizing");
  });
});

describe("DataTable destructive bulk confirmation", () => {
  it("confirms a destructive action with the explicit selection count before calling onAction", async () => {
    const onDelete = vi.fn();
    const bulkActions: DataTableBulkAction[] = [
      { id: "archive", label: "Archive", onAction: vi.fn() },
      { id: "delete", label: "Delete", isDestructive: true, onAction: onDelete },
    ];
    const user = userEvent.setup();
    renderTable({ selectable: true, bulkActions });
    await findGrid();
    await focusFirstGridCell(user);
    await user.keyboard(" ");
    await user.keyboard("{ArrowDown}");
    await user.keyboard(" ");

    const bar = screen.getByRole("region", { name: "Selection actions" });
    expect(bar).toHaveTextContent("2 selected");
    const deleteButton = within(bar).getByRole("button", { name: "Delete" });
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(deleteButton).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(onDelete).not.toHaveBeenCalled();
    expect(bar).toHaveTextContent("Delete 2 rows?");
    const confirm = within(bar).getByRole("button", { name: "Confirm" });
    expect(confirm).toHaveFocus();
    expect(confirm.className).toContain("bg-destructive");
    await user.keyboard("{Enter}");

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledWith({
      ids: ["row-1", "row-2"],
      filter: { search: "", columns: {} },
      sort: [],
      count: 2,
    });
  });

  it("uses the matching total for an all-matching selection", async () => {
    const onDelete = vi.fn();
    const user = userEvent.setup();
    renderTable({
      selectable: true,
      pageSize: 2,
      bulkActions: [{ id: "delete", label: "Delete", isDestructive: true, onAction: onDelete }],
    });
    const grid = await findGrid();

    await user.tab();
    const search = screen.getByRole("searchbox", { name: "Search" });
    expect(search).toHaveFocus();
    await user.type(search, "a");
    await tabIntoGrid(user);
    await user.keyboard("{ArrowUp}");
    expect(headerCells(grid)[0]).toHaveFocus();
    await user.keyboard(" ");

    const offer = screen.getByRole("button", { name: "Select all 3 matching" });
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(offer).toHaveFocus();
    await user.keyboard("{Enter}");
    const bar = screen.getByRole("region", { name: "Selection actions" });
    expect(bar).toHaveTextContent("All 3 matching selected");

    const deleteButton = within(bar).getByRole("button", { name: "Delete" });
    await user.tab();
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveFocus();
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(deleteButton).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(bar).toHaveTextContent("Delete 3 rows?");
    const confirm = within(bar).getByRole("button", { name: "Confirm" });
    expect(confirm).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledWith({
      ids: null,
      filter: { search: "a", columns: {} },
      sort: [],
      count: 3,
    });
  });

  it("Escape and Cancel call nothing and return focus to the action button", async () => {
    const onDelete = vi.fn();
    const bulkActions: DataTableBulkAction[] = [
      { id: "delete", label: "Delete", isDestructive: true, onAction: onDelete },
    ];
    const user = userEvent.setup();
    renderTable({ selectable: true, bulkActions });
    await findGrid();
    await focusFirstGridCell(user);
    await user.keyboard(" ");

    const bar = screen.getByRole("region", { name: "Selection actions" });
    const deleteButton = within(bar).getByRole("button", { name: "Delete" });
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(deleteButton).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(within(bar).getByRole("button", { name: "Confirm" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(onDelete).not.toHaveBeenCalled();
    await waitFor(() => expect(within(bar).getByRole("button", { name: "Delete" })).toHaveFocus());
    expect(bar).not.toHaveTextContent("Delete 1 rows?");

    await user.keyboard("{Enter}");
    expect(within(bar).getByRole("button", { name: "Confirm" })).toHaveFocus();
    await user.tab();
    const cancel = within(bar).getByRole("button", { name: "Cancel" });
    expect(cancel).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onDelete).not.toHaveBeenCalled();
    await waitFor(() => expect(within(bar).getByRole("button", { name: "Delete" })).toHaveFocus());
  });

  it("runs a non-destructive action immediately without a confirmation", async () => {
    const onArchive = vi.fn();
    const user = userEvent.setup();
    renderTable({
      selectable: true,
      bulkActions: [{ id: "archive", label: "Archive", onAction: onArchive }],
    });
    await findGrid();
    await focusFirstGridCell(user);
    await user.keyboard(" ");

    const bar = screen.getByRole("region", { name: "Selection actions" });
    const archive = within(bar).getByRole("button", { name: "Archive" });
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(archive).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(onArchive).toHaveBeenCalledTimes(1);
    expect(within(bar).queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
  });
});
