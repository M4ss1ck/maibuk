import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import { expectNoAxeViolations } from "@/test/support/accessibility";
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

function bodyRows(table: HTMLElement): string[][] {
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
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

    const table = await screen.findByRole("table", { name: LABEL });
    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.queryByRole("gridcell")).toBeNull();
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent)
    ).toEqual(["Words", "Name"]);
    expect(bodyRows(table)).toEqual([
      ["1200", "Book one"],
      ["800", "Book two"],
    ]);
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.getAttribute("aria-sort"))
    ).toEqual([null, null]);
    expect(table).not.toHaveAttribute("aria-multiselectable");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();

    fireEvent.click(within(table).getAllByRole("columnheader")[0]);
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent)
    ).toEqual(["Words", "Name"]);
    expect(bodyRows(table)).toEqual([
      ["1200", "Book one"],
      ["800", "Book two"],
    ]);
    expect(useDataTableViewStore.getState().views).toBe(stored);
  });

  it("gives cells no roving tabIndex and leaves the arrow keys without grid focus", async () => {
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

    const table = await screen.findByRole("table", { name: LABEL });
    const headers = within(table).getAllByRole("columnheader");
    const cells = within(table).getAllByRole("cell");
    expect(cells).toHaveLength(4);
    for (const cell of [...headers, ...cells]) {
      expect(cell).not.toHaveAttribute("tabindex");
    }

    const user = userEvent.setup();
    await user.tab();
    const focused = document.activeElement;
    expect(focused === null || !table.contains(focused)).toBe(true);
    await user.keyboard("{ArrowDown}{ArrowRight}{ArrowUp}{ArrowLeft}");
    expect(document.activeElement).toBe(focused);
  });
});

describe("DataTable readOnly, taller than its viewport", () => {
  it("takes one Tab stop on its scroll area, so the keyboard can scroll to the last row", async () => {
    const rows = Array.from({ length: 100 }, (_, index) => ({
      id: `${index}`,
      words: `${index}`,
      name: `Book ${index}`,
    }));
    render(
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={COLUMNS}
        rows={rows}
        getRowId={(row) => row.id}
        readOnly
      />
    );
    const table = await screen.findByRole("table", { name: LABEL });

    const user = userEvent.setup();
    await user.tab();

    expect(table).toHaveFocus();
    await expectNoAxeViolations(table);
  });
});
