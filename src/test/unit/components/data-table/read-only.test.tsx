import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const TABLE_ID = "test.read-only";
const LABEL = "Statistics";
const VIEWPORT_HEIGHT = 440;

let restoreVirtualizer = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({
    rowHeight: 44,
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
  words: string;
  name: string;
}

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "words", kind: "custom", header: "Words", cell: (row) => row.words },
  { id: "name", kind: "custom", header: "Name", cell: (row) => row.name },
];

const ROWS: TestRow[] = [
  { id: "one", words: "1200", name: "Book one" },
  { id: "two", words: "800", name: "Book two" },
];

function bodyRows(grid: HTMLElement): string[][] {
  return within(grid)
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("gridcell")
        .map((cell) => cell.textContent ?? "")
    );
}

describe("DataTable readOnly", () => {
  it("renders rows in declared order with no toolbar, menus, sorting, or selection", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, {
      sort: [{ columnId: "name", direction: "asc" }],
      filter: { search: "Book two", columns: {} },
      hiddenColumns: ["name"],
      columnOrder: ["name", "words"],
    });
    const stored = useDataTableViewStore.getState().views;

    render(
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={COLUMNS}
        rows={ROWS}
        getRowId={(row) => row.id}
        readOnly
      />
    );

    const grid = await screen.findByRole("grid", { name: LABEL });
    expect(
      within(grid)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent)
    ).toEqual(["Words", "Name"]);
    expect(bodyRows(grid)).toEqual([
      ["1200", "Book one"],
      ["800", "Book two"],
    ]);
    expect(
      within(grid)
        .getAllByRole("columnheader")
        .map((cell) => cell.getAttribute("aria-sort"))
    ).toEqual([null, null]);
    expect(grid).not.toHaveAttribute("aria-multiselectable");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();

    fireEvent.click(within(grid).getAllByRole("columnheader")[0]);
    expect(
      within(grid)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent)
    ).toEqual(["Words", "Name"]);
    expect(bodyRows(grid)).toEqual([
      ["1200", "Book one"],
      ["800", "Book two"],
    ]);
    expect(useDataTableViewStore.getState().views).toBe(stored);
  });
});
