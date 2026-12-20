import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useModalStore } from "@/components/ui/modal-store";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import { saveCsvFile } from "@/features/data-table/save-csv-file";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import { DEFAULT_SHORTCUT_SETTINGS } from "@/lib/shortcut-resolve";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

vi.mock("@/features/data-table/save-csv-file", () => ({
  saveCsvFile: vi.fn(async () => true),
}));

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
  "dataTable.resetView": "Reset view",
  "dataTable.exportCsv": "Export CSV",
  "dataTable.exportSuccess": "Exported as CSV",
  "dataTable.exportFailed": "CSV export failed",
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

vi.mock("@/lib/platform/detect", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/detect")>()),
  isMac: () => false,
}));

const ROW_HEIGHT = 44;
const VIEWPORT_HEIGHT = 440;
const TABLE_ID = "test.commands";
const LABEL = "Files";

const KEYS = {
  focusFilter: "{Control>}{Alt>}F{/Alt}{/Control}",
  selectAll: "{Control>}{Alt>}A{/Alt}{/Control}",
  clearSelection: "{Control>}{Alt>}X{/Alt}{/Control}",
  toggleDensity: "{Control>}{Alt>}D{/Alt}{/Control}",
  resetView: "{Control>}{Alt>}R{/Alt}{/Control}",
  export: "{Control>}{Alt>}E{/Alt}{/Control}",
  openColumnMenu: "{Control>}{Alt>}O{/Alt}{/Control}",
} as const;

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
  selectable?: boolean;
  onExport?: (csv: string) => void;
}

function renderTable(options: RenderOptions = {}) {
  const { selectable = true, onExport } = options;
  return render(
    <>
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={COLUMNS}
        rows={ROWS}
        getRowId={(row) => row.id}
        locale="en"
        selectable={selectable}
        onExport={onExport}
      />
      <button type="button">After</button>
    </>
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

function nameColumnTexts(grid: HTMLElement): string[] {
  return bodyRows(grid).map((row) => within(row).getAllByRole("gridcell")[1]?.textContent ?? "");
}

function headerRow(grid: HTMLElement): HTMLElement {
  return within(grid).getAllByRole("row")[0] as HTMLElement;
}

function isGridCell(element: Element | null): boolean {
  return element instanceof HTMLElement && element.getAttribute("role") === "gridcell";
}

async function focusGridCell(
  user: ReturnType<typeof userEvent.setup>,
  grid: HTMLElement
): Promise<void> {
  for (let step = 0; step < 12 && !isGridCell(document.activeElement); step += 1) {
    await user.tab();
  }
  expect(isGridCell(document.activeElement)).toBe(true);
  expect(grid.contains(document.activeElement)).toBe(true);
}

async function focusSearch(user: ReturnType<typeof userEvent.setup>): Promise<HTMLInputElement> {
  const search = screen.getByRole("searchbox", { name: "Search" }) as HTMLInputElement;
  for (let step = 0; step < 12 && document.activeElement !== search; step += 1) {
    await user.tab();
  }
  expect(search).toHaveFocus();
  return search;
}

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
  useModalStore.setState({ modalIds: [], openCount: 0, closers: {} });
  useShortcutSettingsStore.setState({ shortcuts: structuredClone(DEFAULT_SHORTCUT_SETTINGS) });
  const settings = useShortcutSettingsStore.getState();
  settings.setCommandShortcuts("dataTable.focusFilter", [["Mod+Alt+f"]]);
  settings.setCommandShortcuts("dataTable.selectAll", [["Mod+Alt+a"]]);
  settings.setCommandShortcuts("dataTable.clearSelection", [["Mod+Alt+x"]]);
  settings.setCommandShortcuts("dataTable.toggleDensity", [["Mod+Alt+d"]]);
  settings.setCommandShortcuts("dataTable.resetView", [["Mod+Alt+r"]]);
  settings.setCommandShortcuts("dataTable.export", [["Mod+Alt+e"]]);
  settings.setCommandShortcuts("dataTable.openColumnMenu", [["Mod+Alt+o"]]);
  vi.mocked(saveCsvFile).mockClear();
  vi.mocked(saveCsvFile).mockResolvedValue(true);
});

describe("DataTable commands", () => {
  it("focuses the filter input from the grid", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusGridCell(user, grid);

    await user.keyboard(KEYS.focusFilter);

    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveFocus();
  });

  it("selects all matching and then clears the selection from the grid", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusGridCell(user, grid);

    await user.keyboard(KEYS.selectAll);
    expect(screen.getByRole("region", { name: "Selection actions" })).toHaveTextContent(
      "All 3 matching selected"
    );
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "true");
    expect(bodyRows(grid)[2]).toHaveAttribute("aria-selected", "true");

    await user.keyboard(KEYS.clearSelection);
    expect(screen.queryByRole("region", { name: "Selection actions" })).not.toBeInTheDocument();
    expect(bodyRows(grid)[0]).toHaveAttribute("aria-selected", "false");
    expect(bodyRows(grid)[2]).toHaveAttribute("aria-selected", "false");
  });

  it("does not run commands while focus is outside the table", async () => {
    const user = userEvent.setup();
    renderTable();
    await findGrid();

    const after = screen.getByRole("button", { name: "After" });
    for (let step = 0; step < 12 && document.activeElement !== after; step += 1) {
      await user.tab();
    }
    expect(after).toHaveFocus();

    await user.keyboard(KEYS.selectAll);
    expect(screen.queryByRole("region", { name: "Selection actions" })).not.toBeInTheDocument();

    await user.keyboard(KEYS.focusFilter);
    expect(screen.getByRole("searchbox", { name: "Search" })).not.toHaveFocus();
  });

  it("toggles the density and changes the rendered row height", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusGridCell(user, grid);

    expect(headerRow(grid).style.height).toBe("44px");

    await user.keyboard(KEYS.toggleDensity);
    expect(headerRow(grid).style.height).toBe("32px");

    await user.keyboard(KEYS.toggleDensity);
    expect(headerRow(grid).style.height).toBe("44px");
  });

  it("reset view clears a set filter", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const search = await focusSearch(user);
    await user.type(search, "Alpha");
    expect(nameColumnTexts(grid)).toEqual(["Alpha"]);

    await focusGridCell(user, grid);
    await user.keyboard(KEYS.resetView);

    expect(search.value).toBe("");
    expect(nameColumnTexts(grid)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("exports the selected rows as CSV with column headers", async () => {
    const onExport = vi.fn<(csv: string) => void>();
    const user = userEvent.setup();
    renderTable({ onExport });
    const grid = await findGrid();
    await focusGridCell(user, grid);
    await user.keyboard(" ");
    expect(screen.getByRole("region", { name: "Selection actions" })).toHaveTextContent(
      "1 selected"
    );

    await user.keyboard(KEYS.export);

    expect(onExport).toHaveBeenCalledTimes(1);
    const csv = onExport.mock.calls[0]?.[0] ?? "";
    expect(csv.split("\r\n")[0]).toBe("Name,Size");
    expect(csv).toContain("Alpha,1");
    expect(csv).not.toContain("Beta");
  });

  it("opens the column menu for the focused header cell", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusGridCell(user, grid);
    await user.keyboard("{ArrowUp}{ArrowRight}");
    expect(within(grid).getAllByRole("columnheader")[1]).toHaveFocus();

    await user.keyboard(KEYS.openColumnMenu);

    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Sort ascending" })).toBeInTheDocument();
  });

  it("does not open a column menu from the selection column", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusGridCell(user, grid);
    await user.keyboard("{ArrowUp}");
    const selectionHeader = within(grid).getAllByRole("columnheader")[0] as HTMLElement;
    expect(selectionHeader).toHaveFocus();

    await user.keyboard(KEYS.openColumnMenu);

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Hide" })).not.toBeInTheDocument();
  });

  it("exports to a CSV file from the command when no onExport is given", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    await focusGridCell(user, grid);

    await user.keyboard(KEYS.export);

    await waitFor(() => expect(saveCsvFile).toHaveBeenCalledTimes(1));
    const [filename, csv] = vi.mocked(saveCsvFile).mock.calls[0] ?? [];
    expect(filename).toBe("Files.csv");
    expect(csv?.split("\r\n")[0]).toBe("Name,Size");
    expect(csv).toContain("Alpha,1");
  });

  it("exports to a CSV file from the toolbar button reached by Tab", async () => {
    const user = userEvent.setup();
    renderTable();
    await findGrid();

    const exportButton = screen.getByRole("button", { name: "Export CSV" });
    for (let step = 0; step < 12 && document.activeElement !== exportButton; step += 1) {
      await user.tab();
    }
    expect(exportButton).toHaveFocus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(saveCsvFile).toHaveBeenCalledTimes(1));
    const [filename, csv] = vi.mocked(saveCsvFile).mock.calls[0] ?? [];
    expect(filename).toBe("Files.csv");
    expect(csv?.split("\r\n")[0]).toBe("Name,Size");
  });

  it("exports only the filtered rows when no selection is active", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const search = await focusSearch(user);
    await user.type(search, "Alpha");

    await focusGridCell(user, grid);
    await user.keyboard(KEYS.export);

    await waitFor(() => expect(saveCsvFile).toHaveBeenCalledTimes(1));
    const [, csv] = vi.mocked(saveCsvFile).mock.calls[0] ?? [];
    expect(csv?.split("\r\n")[0]).toBe("Name,Size");
    expect(csv).toContain("Alpha,1");
    expect(csv).not.toContain("Beta");
    expect(csv).not.toContain("Gamma");
  });

  it("Reset view button clears the view on click", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const search = await focusSearch(user);
    await user.type(search, "Alpha");
    expect(nameColumnTexts(grid)).toEqual(["Alpha"]);

    await user.click(screen.getByRole("button", { name: "Reset view" }));

    expect(search.value).toBe("");
    expect(nameColumnTexts(grid)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("Reset view button is reachable by Tab and clears the view on Enter", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const search = await focusSearch(user);
    await user.type(search, "Alpha");
    expect(nameColumnTexts(grid)).toEqual(["Alpha"]);

    const reset = screen.getByRole("button", { name: "Reset view" });
    for (let step = 0; step < 12 && document.activeElement !== reset; step += 1) {
      await user.tab();
    }
    expect(reset).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(search.value).toBe("");
    expect(nameColumnTexts(grid)).toEqual(["Alpha", "Beta", "Gamma"]);
  });
});
