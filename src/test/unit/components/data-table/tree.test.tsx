// biome-ignore-all lint/correctness/noComponentHookFactories: each test declares the component it renders, once.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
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
const TABLE_ID = "test.tree";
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
  parentId: string | null;
}

const ROWS: TestRow[] = [
  { id: "root", name: "Root", parentId: null },
  { id: "child-1", name: "Child one", parentId: "root" },
  { id: "child-2", name: "Child two", parentId: "root" },
  { id: "other", name: "Other", parentId: null },
];

const SORTED_ROWS: TestRow[] = [
  { id: "b", name: "Beta", parentId: null },
  { id: "a-child-2", name: "Alpha two", parentId: "a" },
  { id: "a", name: "Alpha", parentId: null },
  { id: "a-child-1", name: "Alpha one", parentId: "a" },
  { id: "b-child-2", name: "Beta two", parentId: "b" },
  { id: "b-child-1", name: "Beta one", parentId: "b" },
];

const FILTER_ROWS: TestRow[] = [
  { id: "parent", name: "Parent", parentId: null },
  { id: "match-1", name: "Draft one", parentId: "parent" },
  { id: "match-2", name: "Draft two", parentId: "parent" },
  { id: "miss", name: "Final", parentId: "parent" },
  { id: "other", name: "Other", parentId: null },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name },
];

interface RenderOptions {
  rows?: TestRow[];
  onExpand?: (id: string) => void;
  hasChildren?: (row: TestRow) => boolean;
  onRowAction?: (row: TestRow) => void;
}

function renderTree(options: RenderOptions = {}) {
  const { rows = ROWS, onExpand, hasChildren, onRowAction } = options;
  return render(
    <>
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={COLUMNS}
        rows={rows}
        getRowId={(row) => row.id}
        getParentId={(row) => row.parentId}
        hasChildren={hasChildren}
        onExpand={onExpand}
        onRowAction={onRowAction}
        locale="en"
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

function bodyRowTexts(grid: HTMLElement): string[] {
  return bodyRows(grid).map((row) => within(row).getAllByRole("gridcell")[0]?.textContent ?? "");
}

function cellAt(grid: HTMLElement, rowIndex: number, columnIndex: number): HTMLElement {
  const row = bodyRows(grid)[rowIndex];
  const cell = row === undefined ? undefined : within(row).getAllByRole("gridcell")[columnIndex];
  if (cell === undefined) throw new Error(`Cell ${rowIndex},${columnIndex} is missing`);
  return cell;
}

async function focusFirstCell(
  user: ReturnType<typeof userEvent.setup>,
  grid: HTMLElement
): Promise<HTMLElement> {
  for (let step = 0; step < 20; step += 1) {
    if (document.activeElement === cellAt(grid, 0, 0)) return cellAt(grid, 0, 0);
    await user.tab();
  }
  throw new Error("Could not focus the first body cell");
}

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

describe("DataTable tree rows", () => {
  it("expands a collapsed row with ArrowRight, shows its children, and calls onExpand", async () => {
    const onExpand = vi.fn();
    const user = userEvent.setup();
    renderTree({ onExpand });
    const grid = await findGrid();
    expect(bodyRowTexts(grid)).toEqual(["Root", "Other"]);

    await focusFirstCell(user, grid);
    await user.keyboard("{ArrowRight}");

    expect(onExpand).toHaveBeenCalledWith("root");
    expect(bodyRowTexts(grid)).toEqual(["Root", "Child one", "Child two", "Other"]);
  });

  it("moves focus to the first child with ArrowRight and back to the parent with ArrowLeft", async () => {
    const user = userEvent.setup();
    renderTree();
    const grid = await findGrid();
    await focusFirstCell(user, grid);

    await user.keyboard("{ArrowRight}");
    expect(cellAt(grid, 0, 0)).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(cellAt(grid, 1, 0)).toHaveFocus();
    expect(cellAt(grid, 1, 0)).toHaveTextContent("Child one");

    await user.keyboard("{ArrowLeft}");
    expect(cellAt(grid, 0, 0)).toHaveFocus();
  });

  it("collapses an expanded row with ArrowLeft", async () => {
    const user = userEvent.setup();
    renderTree();
    const grid = await findGrid();
    await focusFirstCell(user, grid);

    await user.keyboard("{ArrowRight}");
    expect(bodyRowTexts(grid)).toEqual(["Root", "Child one", "Child two", "Other"]);

    await user.keyboard("{ArrowLeft}");
    expect(bodyRowTexts(grid)).toEqual(["Root", "Other"]);
    expect(cellAt(grid, 0, 0)).toHaveFocus();
  });

  it("sorts roots and children within each level", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, {
      sort: [{ columnId: "name", direction: "asc" }],
    });
    const user = userEvent.setup();
    renderTree({ rows: SORTED_ROWS });
    const grid = await findGrid();
    expect(bodyRowTexts(grid)).toEqual(["Alpha", "Beta"]);

    await focusFirstCell(user, grid);
    await user.keyboard("{ArrowRight}");
    expect(bodyRowTexts(grid)).toEqual(["Alpha", "Alpha one", "Alpha two", "Beta"]);

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowRight}");
    expect(bodyRowTexts(grid)).toEqual([
      "Alpha",
      "Alpha one",
      "Alpha two",
      "Beta",
      "Beta one",
      "Beta two",
    ]);
  });

  it("keeps the parent of a matching child and shows the match count badge while collapsed", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, {
      filter: { search: "Draft", columns: {} },
    });
    const user = userEvent.setup();
    renderTree({ rows: FILTER_ROWS });
    const grid = await findGrid();

    expect(bodyRows(grid)).toHaveLength(1);
    expect(within(bodyRows(grid)[0]).getByText("Parent")).toBeInTheDocument();
    expect(within(bodyRows(grid)[0]).getByText("2 matches")).toBeInTheDocument();

    await focusFirstCell(user, grid);
    await user.keyboard("{ArrowRight}");

    expect(within(bodyRows(grid)[0]).queryByText("2 matches")).not.toBeInTheDocument();
    expect(bodyRowTexts(grid)).toEqual(["Parent", "Draft one", "Draft two"]);
  });

  it("treats a lazy row with hasChildren and no loaded children as expandable and calls onExpand", async () => {
    const onExpand = vi.fn();
    function LazyTable() {
      const [rows, setRows] = useState<TestRow[]>([{ id: "lazy", name: "Lazy", parentId: null }]);
      return (
        <DataTable
          tableId={TABLE_ID}
          label={LABEL}
          columns={COLUMNS}
          rows={rows}
          getRowId={(row) => row.id}
          getParentId={(row) => row.parentId}
          hasChildren={() => true}
          onExpand={(id) => {
            onExpand(id);
            setRows((current) => [
              ...current,
              { id: `${id}-child`, name: "Loaded child", parentId: id },
            ]);
          }}
          locale="en"
        />
      );
    }
    const user = userEvent.setup();
    render(<LazyTable />);
    const grid = await findGrid();
    expect(bodyRowTexts(grid)).toEqual(["Lazy"]);

    await focusFirstCell(user, grid);
    await user.keyboard("{ArrowRight}");

    expect(onExpand).toHaveBeenCalledWith("lazy");
    expect(bodyRowTexts(grid)).toEqual(["Lazy", "Loaded child"]);
  });

  it("toggles a row from the disclosure chevron", async () => {
    const onRowAction = vi.fn();
    const user = userEvent.setup();
    renderTree({ onRowAction });
    const grid = await findGrid();

    const disclosure = bodyRows(grid)[0]?.querySelector("[data-disclosure]");
    expect(disclosure).not.toBeNull();
    if (!(disclosure instanceof HTMLElement)) throw new Error("Missing disclosure");
    await user.click(disclosure);
    expect(bodyRowTexts(grid)).toEqual(["Root", "Child one", "Child two", "Other"]);
    expect(onRowAction).not.toHaveBeenCalled();

    await user.click(disclosure);
    expect(bodyRowTexts(grid)).toEqual(["Root", "Other"]);
  });

  it("calls onRowAction on Enter in a body data cell", async () => {
    const onRowAction = vi.fn();
    const user = userEvent.setup();
    renderTree({ onRowAction });
    const grid = await findGrid();
    await focusFirstCell(user, grid);

    await user.keyboard("{Enter}");
    expect(onRowAction).toHaveBeenCalledWith(ROWS[0]);
  });

  it("leaves focus on a collapsed root with ArrowLeft like the grid edge", async () => {
    const onExpand = vi.fn();
    const user = userEvent.setup();
    renderTree({ onExpand });
    const grid = await findGrid();
    await focusFirstCell(user, grid);

    const keydowns: KeyboardEvent[] = [];
    const listener = (event: KeyboardEvent) => keydowns.push(event);
    window.addEventListener("keydown", listener);
    try {
      await user.keyboard("{ArrowLeft}");
    } finally {
      window.removeEventListener("keydown", listener);
    }

    expect(cellAt(grid, 0, 0)).toHaveFocus();
    expect(bodyRowTexts(grid)).toEqual(["Root", "Other"]);
    expect(onExpand).not.toHaveBeenCalled();
    expect(keydowns).toHaveLength(1);
    expect(keydowns[0]?.defaultPrevented).toBe(false);
  });
});
