import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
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
  "dataTable.pagerPrevious": "Previous",
  "dataTable.pagerNext": "Next",
  "dataTable.pagerPage": "Page {{page}} of {{pages}}",
  "dataTable.confirmBulk": "{{action}} {{count}} rows?",
  "dataTable.confirm": "Confirm",
  "dataTable.cancel": "Cancel",
  "dataTable.resetView": "Reset view",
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

const TABLE_ID = "test.manual";
const LABEL = "Files";

let restoreVirtualizer = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: 44, height: 440, width: 800 });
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
  size: number;
}

const ROWS: TestRow[] = [
  { id: "b", name: "Beta", size: 2 },
  { id: "a", name: "Alpha", size: 1 },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
  { id: "size", kind: "number", header: "Size", value: (row) => row.size },
];

function renderManual(options: {
  onRangeChange?: (range: { start: number; end: number }) => void;
}) {
  return render(
    <>
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={COLUMNS}
        rows={ROWS}
        getRowId={(row) => row.id}
        locale="en"
        manual
        rowCount={5}
        pageSize={2}
        onRangeChange={options.onRangeChange}
      />
      <button type="button">After</button>
    </>
  );
}

function bodyRowNames(grid: HTMLElement): string[] {
  return within(grid)
    .getAllByRole("row")
    .filter((row) => row.getAttribute("aria-rowindex") !== "1")
    .sort(
      (left, right) =>
        Number(left.getAttribute("aria-rowindex")) - Number(right.getAttribute("aria-rowindex"))
    )
    .map((row) => within(row).getAllByRole("gridcell")[0]?.textContent ?? "");
}

async function tabToNext(user: ReturnType<typeof userEvent.setup>) {
  for (let attempt = 0; attempt < 10; attempt++) {
    await user.tab();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.getAttribute("aria-label") === "Next")
      return active;
  }
  throw new Error("Tab never reached the pager Next button");
}

describe("DataTable manual mode", () => {
  it("rows are neither sorted nor filtered by the host, and rowCount drives the pager and range reports", async () => {
    const onRangeChange = vi.fn();
    const user = userEvent.setup();
    renderManual({ onRangeChange });
    const grid = await screen.findByRole("grid", { name: LABEL });

    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 of 5 rows");
    expect(onRangeChange).toHaveBeenLastCalledWith({ start: 0, end: 2 });
    expect(bodyRowNames(grid)).toEqual(["Beta", "Alpha"]);

    const next = await tabToNext(user);
    expect(next).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(onRangeChange).toHaveBeenLastCalledWith({ start: 2, end: 4 });
    expect(bodyRowNames(grid)).toEqual(["Beta", "Alpha"]);

    const search = screen.getByRole("searchbox", { name: "Search" });
    search.focus();
    await user.type(search, "alp");
    expect(bodyRowNames(grid)).toEqual(["Beta", "Alpha"]);
  });

  it("leaves the row order as given after a keyboard sort", async () => {
    const user = userEvent.setup();
    renderManual({});
    const grid = await screen.findByRole("grid", { name: LABEL });
    for (let attempt = 0; attempt < 8; attempt++) {
      await user.tab();
      const active = document.activeElement;
      if (active instanceof Element && active.closest('[role="grid"]') !== null) break;
    }
    await user.keyboard("{ArrowUp}{Enter}");
    expect(bodyRowNames(grid)).toEqual(["Beta", "Alpha"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.sort).toEqual([
      { columnId: "name", direction: "asc" },
    ]);
  });
});
