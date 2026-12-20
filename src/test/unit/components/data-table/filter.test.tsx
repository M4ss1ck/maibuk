import { render, screen, waitFor, within } from "@testing-library/react";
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
  "dataTable.clearAll": "Clear all",
  "dataTable.filterChip": "{{column}}: {{summary}}",
  "dataTable.removeFilter": "Remove filter for {{column}}",
  "dataTable.rowCount": "{{shown}} of {{total}} rows",
  "dataTable.noRowsMatch": "No rows match",
  "dataTable.filterBy": "Filter by {{column}}",
  "dataTable.minimum": "{{column}} minimum",
  "dataTable.maximum": "{{column}} maximum",
  "dataTable.dateFrom": "{{column}} from",
  "dataTable.dateTo": "{{column}} to",
  "dataTable.rangeSummary": "{{from}} to {{to}}",
  "dataTable.minSummary": "At least {{value}}",
  "dataTable.maxSummary": "At most {{value}}",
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
const TABLE_ID = "test.filter";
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
  created: string;
}

const ROWS: TestRow[] = [
  { id: "row-1", name: "Canción", size: 3, tag: "alpha", created: "2024-03-15T12:00:00Z" },
  { id: "row-2", name: "Cancion", size: 1, tag: "beta", created: "2024-01-10T12:00:00Z" },
  { id: "row-3", name: "Other", size: 5, tag: "alpha", created: "2024-05-20T12:00:00Z" },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
  { id: "size", kind: "number", header: "Size", value: (row) => row.size },
  { id: "tag", kind: "badge", header: "Tag", value: (row) => row.tag },
  { id: "created", kind: "date", header: "Created", value: (row) => row.created },
];

function renderTable(rows: TestRow[] = ROWS, columns = COLUMNS) {
  return render(
    <DataTable
      tableId={TABLE_ID}
      label={LABEL}
      columns={columns}
      rows={rows}
      getRowId={(row) => row.id}
      locale="en"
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

function firstColumnTexts(grid: HTMLElement): string[] {
  return bodyRows(grid).map((row) => within(row).getAllByRole("gridcell")[0]?.textContent ?? "");
}

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

describe("DataTable search, filters, and chips", () => {
  it("narrows rows from the search box case- and accent-insensitively and announces the count", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();

    await user.tab();
    const search = screen.getByRole("searchbox", { name: "Search" });
    expect(search).toHaveFocus();
    expect(search).toHaveAttribute("placeholder", "Search rows");

    await user.type(search, "cancion");
    expect(firstColumnTexts(grid)).toEqual(["Canción", "Cancion"]);
    expect(screen.getByRole("status")).toHaveTextContent("2 of 3 rows");

    await user.clear(search);
    await user.type(search, "CANCIÓN");
    expect(firstColumnTexts(grid)).toEqual(["Canción", "Cancion"]);
    expect(screen.getByRole("status")).toHaveTextContent("2 of 3 rows");
  });

  it("opens the filter dialog from the keyboard, narrows by a text column filter, and returns focus to the trigger on Escape", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();

    await user.tab();
    await user.tab();
    const trigger = screen.getByRole("button", { name: "Filters" });
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");

    const dialog = await screen.findByRole("dialog", { name: "Filters" });
    const nameInput = within(dialog).getByRole("textbox", { name: "Filter by Name" });
    await waitFor(() => expect(nameInput).toHaveFocus());
    await user.type(nameInput, "other");

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument()
    );
    await waitFor(() => expect(trigger).toHaveFocus());

    expect(firstColumnTexts(grid)).toEqual(["Other"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3 rows");
    expect(screen.getByRole("button", { name: "Filters, 1 active" })).toBe(trigger);
    expect(trigger).toHaveTextContent("1");
  });

  it("selects a facet with arrows and Space in the dialog", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();

    await user.tab();
    await user.tab();
    const trigger = screen.getByRole("button", { name: "Filters" });
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");

    const dialog = await screen.findByRole("dialog", { name: "Filters" });
    await waitFor(() =>
      expect(within(dialog).getByRole("textbox", { name: "Filter by Name" })).toHaveFocus()
    );
    const listbox = within(dialog).getByRole("listbox", { name: "Tag" });
    for (let step = 0; step < 10 && !listbox.contains(document.activeElement); step += 1) {
      await user.tab();
    }
    const beta = within(dialog).getByRole("option", { name: /beta/ });
    for (let step = 0; step < 4 && document.activeElement !== beta; step += 1) {
      await user.keyboard("{ArrowDown}");
    }
    expect(beta).toHaveFocus();
    await user.keyboard(" ");

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument()
    );
    await waitFor(() => expect(trigger).toHaveFocus());

    expect(firstColumnTexts(grid)).toEqual(["Cancion"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3 rows");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.filter.columns.tag).toEqual({
      kind: "facet",
      values: ["beta"],
    });
  });

  it("filters by a number range and shows the active count badge", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();

    await user.tab();
    await user.tab();
    const trigger = screen.getByRole("button", { name: "Filters" });
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Filters" });
    await waitFor(() =>
      expect(within(dialog).getByRole("textbox", { name: "Filter by Name" })).toHaveFocus()
    );

    await user.tab();
    const min = within(dialog).getByRole("spinbutton", { name: "Size minimum" });
    expect(min).toHaveFocus();
    await user.type(min, "3");
    await user.tab();
    const max = within(dialog).getByRole("spinbutton", { name: "Size maximum" });
    expect(max).toHaveFocus();
    await user.type(max, "4");

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument()
    );
    await waitFor(() => expect(trigger).toHaveFocus());

    expect(firstColumnTexts(grid)).toEqual(["Canción"]);
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.filter.columns.size).toEqual({
      kind: "number-range",
      min: 3,
      max: 4,
    });
    const activeTrigger = screen.getByRole("button", { name: "Filters, 1 active" });
    expect(activeTrigger).toHaveTextContent("1");
  });

  it("filters by a date range typed into the Filters popover", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();

    await user.tab();
    await user.tab();
    const trigger = screen.getByRole("button", { name: "Filters" });
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Filters" });
    await waitFor(() =>
      expect(within(dialog).getByRole("textbox", { name: "Filter by Name" })).toHaveFocus()
    );

    const from = within(dialog).getByLabelText("Created from");
    for (let step = 0; step < 10 && document.activeElement !== from; step += 1) {
      await user.tab();
    }
    expect(from).toHaveFocus();
    await user.type(from, "2024-02-01");
    await user.tab();
    const to = within(dialog).getByLabelText("Created to");
    expect(to).toHaveFocus();
    await user.type(to, "2024-05-01");

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument()
    );
    await waitFor(() => expect(trigger).toHaveFocus());

    expect(firstColumnTexts(grid)).toEqual(["Canción"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3 rows");
    expect(screen.getByText("Created: 2024-02-01 to 2024-05-01")).toBeInTheDocument();
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.filter.columns.created).toEqual({
      kind: "date-range",
      from: "2024-02-01",
      to: "2024-05-01",
    });
  });

  it("shows a removable chip and removes the filter when its button is activated from the keyboard", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();

    await user.tab();
    await user.tab();
    const trigger = screen.getByRole("button", { name: "Filters" });
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Filters" });
    await waitFor(() =>
      expect(within(dialog).getByRole("textbox", { name: "Filter by Name" })).toHaveFocus()
    );
    await user.type(within(dialog).getByRole("textbox", { name: "Filter by Name" }), "other");
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument()
    );
    await waitFor(() => expect(trigger).toHaveFocus());

    expect(screen.getByText("Name: other")).toBeInTheDocument();
    expect(firstColumnTexts(grid)).toEqual(["Other"]);

    await user.tab();
    await user.tab();
    await user.tab();
    const remove = screen.getByRole("button", { name: "Remove filter for Name" });
    expect(remove).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(screen.queryByText("Name: other")).not.toBeInTheDocument();
    expect(firstColumnTexts(grid)).toEqual(["Canción", "Cancion", "Other"]);
    expect(screen.getByRole("status")).toHaveTextContent("3 of 3 rows");
    expect(useDataTableViewStore.getState().views[TABLE_ID]?.filter.columns).toEqual({});
    expect(trigger).toHaveFocus();
  });

  it("shows the active count including search and clears every filter with Clear all", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, {
      filter: {
        search: "a",
        columns: { tag: { kind: "facet", values: ["beta"] } },
      },
    });
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();

    const trigger = screen.getByRole("button", { name: "Filters, 2 active" });
    expect(trigger).toHaveTextContent("2");
    expect(screen.getByText("Tag: beta")).toBeInTheDocument();
    expect(firstColumnTexts(grid)).toEqual(["Cancion"]);

    const clearAll = screen.getByRole("button", { name: "Clear all" });
    await user.tab();
    const search = screen.getByRole("searchbox", { name: "Search" });
    expect(search).toHaveFocus();
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(clearAll).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(firstColumnTexts(grid)).toEqual(["Canción", "Cancion", "Other"]);
    expect(screen.queryByText("Tag: beta")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear all" })).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
  });

  it("shows the empty state with a Clear filters button that restores the rows", async () => {
    const user = userEvent.setup();
    renderTable();
    await findGrid();

    await user.tab();
    const search = screen.getByRole("searchbox", { name: "Search" });
    await user.type(search, "nothing matches");

    expect(screen.getByText("No rows match")).toBeInTheDocument();
    const clear = screen.getByRole("button", { name: "Clear filters" });
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(clear).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(screen.queryByText("No rows match")).not.toBeInTheDocument();
    const grid = await findGrid();
    expect(firstColumnTexts(grid)).toEqual(["Canción", "Cancion", "Other"]);
    expect(screen.getByRole("status")).toHaveTextContent("3 of 3 rows");
  });

  it("keeps the filter across a remount through the Table View store", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, {
      filter: { search: "", columns: { name: { kind: "text", text: "other" } } },
    });
    const first = renderTable();
    const grid = await findGrid();
    expect(firstColumnTexts(grid)).toEqual(["Other"]);
    expect(screen.getByText("Name: other")).toBeInTheDocument();

    first.unmount();
    renderTable();
    const remounted = await findGrid();
    expect(firstColumnTexts(remounted)).toEqual(["Other"]);
    expect(screen.getByText("Name: other")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filters, 1 active" })).toHaveTextContent("1");
  });

  it("keeps the rendered body windowed when searching a 10,000-row table", async () => {
    const manyRows: TestRow[] = Array.from({ length: 10_000 }, (_, index) => ({
      id: `row-${index}`,
      name: `Name ${index}`,
      size: index % 100,
      tag: index % 2 === 0 ? "alpha" : "beta",
      created: "2024-03-15T12:00:00Z",
    }));
    const user = userEvent.setup();
    renderTable(manyRows);
    const grid = await findGrid();

    expect(bodyRows(grid).length).toBeLessThan(100);
    expect(bodyRows(grid).length).toBeGreaterThan(0);

    await user.tab();
    const search = screen.getByRole("searchbox", { name: "Search" });
    await user.type(search, "1234");

    expect(firstColumnTexts(grid)).toEqual(["Name 1234"]);
    expect(bodyRows(grid).length).toBeLessThan(100);
    expect(screen.getByRole("status")).toHaveTextContent("1 of 10000 rows");
  });
});
