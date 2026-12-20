import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef, DataTableProps } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import { DEFAULT_SHORTCUT_SETTINGS } from "@/lib/shortcut-resolve";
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
  "dataTable.editCell": "Edit {{column}}",
  "dataTable.savingCell": "Saving...",
  "dataTable.editRejected": "Could not save the cell",
  "dataTable.invalidNumber": "Enter a valid number",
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
const TABLE_ID = "test.editing";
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
  quantity: number;
  status: string;
  active: boolean;
  due: string;
}

const ROWS: TestRow[] = [
  {
    id: "row-1",
    name: "Alpha",
    quantity: 1,
    status: "draft",
    active: true,
    due: "2024-03-15T12:00:00Z",
  },
  {
    id: "row-2",
    name: "Beta",
    quantity: 2,
    status: "draft",
    active: false,
    due: "2024-03-16",
  },
  {
    id: "row-3",
    name: "Gamma",
    quantity: 3,
    status: "done",
    active: true,
    due: "2024-03-17",
  },
];

const COLUMNS: DataTableColumnDef<TestRow>[] = [
  {
    id: "name",
    kind: "text",
    header: "Name",
    value: (row) => row.name,
    editor: {
      kind: "text",
      validate: (value) => (value === "bad" ? "Name rejected" : null),
    },
  },
  {
    id: "quantity",
    kind: "number",
    header: "Quantity",
    value: (row) => row.quantity,
    editor: {
      kind: "number",
      validate: (value) => (value === 5 ? "Quantity rejected" : null),
    },
  },
  {
    id: "status",
    kind: "text",
    header: "Status",
    value: (row) => row.status,
    editor: {
      kind: "select",
      options: [
        { value: "draft", label: "Draft" },
        { value: "done", label: "Done" },
        { value: "blocked", label: "Blocked" },
      ],
      validate: (value) => (value === "blocked" ? "Status rejected" : null),
    },
  },
  {
    id: "active",
    kind: "boolean",
    header: "Active",
    value: (row) => row.active,
    editor: {
      kind: "switch",
      validate: (value) => (value === false ? "Must stay active" : null),
    },
  },
  {
    id: "due",
    kind: "date",
    header: "Due",
    value: (row) => row.due,
    editor: {
      kind: "date",
      validate: (value) => (value === "2025-01-01" ? "Due rejected" : null),
    },
  },
];

type User = ReturnType<typeof userEvent.setup>;

interface RenderOptions {
  rows?: readonly TestRow[];
  onCellEdit?: DataTableProps<TestRow>["onCellEdit"];
  onRowAction?: DataTableProps<TestRow>["onRowAction"];
  onSelectionChange?: DataTableProps<TestRow>["onSelectionChange"];
  readOnly?: boolean;
  selectable?: boolean;
}

function tableElement(options: RenderOptions = {}) {
  const { rows = ROWS, onCellEdit, onRowAction, onSelectionChange, readOnly, selectable } = options;
  return (
    <>
      <DataTable
        tableId={TABLE_ID}
        label={LABEL}
        columns={COLUMNS}
        rows={rows}
        getRowId={(row) => row.id}
        locale="en"
        readOnly={readOnly}
        selectable={selectable}
        onCellEdit={onCellEdit}
        onRowAction={onRowAction}
        onSelectionChange={onSelectionChange}
      />
      <button type="button">After</button>
    </>
  );
}

function renderTable(options: RenderOptions = {}) {
  return render(tableElement(options));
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
  const row = bodyRows(grid).find(
    (candidate) => candidate.getAttribute("aria-rowindex") === String(rowIndex + 2)
  );
  if (row === undefined) throw new Error(`Row ${rowIndex} is not rendered`);
  const cells = within(row).getAllByRole("gridcell");
  const cell = cells[columnIndex];
  if (cell === undefined) throw new Error(`Cell ${rowIndex},${columnIndex} is missing`);
  return cell;
}

function isGridCell(element: Element | null): boolean {
  return element instanceof HTMLElement && element.getAttribute("role") === "gridcell";
}

async function focusCell(
  user: User,
  grid: HTMLElement,
  rowIndex: number,
  columnIndex: number
): Promise<HTMLElement> {
  for (
    let step = 0;
    step < 20 && !(isGridCell(document.activeElement) && grid.contains(document.activeElement));
    step += 1
  ) {
    await user.tab();
  }
  expect(isGridCell(document.activeElement)).toBe(true);
  for (let step = 0; step < rowIndex; step += 1) {
    await user.keyboard("{ArrowDown}");
  }
  for (let step = 0; step < columnIndex; step += 1) {
    await user.keyboard("{ArrowRight}");
  }
  const cell = cellAt(grid, rowIndex, columnIndex);
  expect(cell).toHaveFocus();
  return cell;
}

async function startEditing(
  user: User,
  grid: HTMLElement,
  rowIndex: number,
  columnIndex: number,
  label: string
): Promise<{ cell: HTMLElement; control: HTMLElement }> {
  const cell = await focusCell(user, grid, rowIndex, columnIndex);
  await user.keyboard("{Enter}");
  const control = await within(cell).findByLabelText(label);
  expect(control).toHaveFocus();
  return { cell, control };
}

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

function deferred(): Deferred {
  let resolve: () => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface EditorCase {
  kind: string;
  columnId: string;
  header: string;
  columnIndex: number;
  rowIndex: number;
  label: string;
  validValue: unknown;
  selectRowIndex: number;
  selectValidValue: unknown;
  asyncValue: unknown;
  applyValid: (user: User, control: HTMLElement) => Promise<void>;
  applyInvalid: (user: User, control: HTMLElement) => Promise<void>;
  applyAsync: (user: User, control: HTMLElement) => Promise<void>;
  commitAfterApply: (user: User, control: HTMLElement) => Promise<void>;
  applyDraftWithoutCommit?: (user: User, control: HTMLElement) => Promise<void>;
  invalidMessage: string;
}

const EDITOR_CASES: EditorCase[] = [
  {
    kind: "text",
    columnId: "name",
    header: "Name",
    columnIndex: 0,
    rowIndex: 0,
    label: "Edit Name",
    validValue: "Beta",
    selectRowIndex: 0,
    selectValidValue: "Beta",
    asyncValue: "Async",
    invalidMessage: "Name rejected",
    applyValid: async (user, control) => {
      await user.clear(control);
      await user.type(control, "Beta");
    },
    applyInvalid: async (user, control) => {
      await user.clear(control);
      await user.type(control, "bad");
    },
    applyAsync: async (user, control) => {
      await user.clear(control);
      await user.type(control, "Async");
    },
    commitAfterApply: async (user) => {
      await user.keyboard("{Enter}");
    },
    applyDraftWithoutCommit: async (user, control) => {
      await user.clear(control);
      await user.type(control, "Discard me");
    },
  },
  {
    kind: "number",
    columnId: "quantity",
    header: "Quantity",
    columnIndex: 1,
    rowIndex: 0,
    label: "Edit Quantity",
    validValue: 7,
    selectRowIndex: 0,
    selectValidValue: 7,
    asyncValue: 7,
    invalidMessage: "Quantity rejected",
    applyValid: async (user, control) => {
      await user.clear(control);
      await user.type(control, "7");
    },
    applyInvalid: async (user, control) => {
      await user.clear(control);
      await user.type(control, "5");
    },
    applyAsync: async (user, control) => {
      await user.clear(control);
      await user.type(control, "7");
    },
    commitAfterApply: async (user) => {
      await user.keyboard("{Enter}");
    },
    applyDraftWithoutCommit: async (user, control) => {
      await user.clear(control);
      await user.type(control, "99");
    },
  },
  {
    kind: "select",
    columnId: "status",
    header: "Status",
    columnIndex: 2,
    rowIndex: 0,
    label: "Edit Status",
    validValue: "done",
    selectRowIndex: 0,
    selectValidValue: "done",
    asyncValue: "done",
    invalidMessage: "Status rejected",
    applyValid: async (user, control) => {
      await user.selectOptions(control, "done");
    },
    applyInvalid: async (user, control) => {
      await user.selectOptions(control, "blocked");
    },
    applyAsync: async (user, control) => {
      await user.selectOptions(control, "done");
    },
    commitAfterApply: async () => {},
  },
  {
    kind: "switch",
    columnId: "active",
    header: "Active",
    columnIndex: 3,
    rowIndex: 1,
    label: "Edit Active",
    validValue: true,
    selectRowIndex: 1,
    selectValidValue: true,
    asyncValue: true,
    invalidMessage: "Must stay active",
    applyValid: async (user, control) => {
      await user.click(control);
    },
    applyInvalid: async (user, control) => {
      await user.click(control);
    },
    applyAsync: async (user, control) => {
      await user.click(control);
    },
    commitAfterApply: async () => {},
  },
  {
    kind: "date",
    columnId: "due",
    header: "Due",
    columnIndex: 4,
    rowIndex: 0,
    label: "Edit Due",
    validValue: "2024-04-20",
    selectRowIndex: 0,
    selectValidValue: "2024-04-20",
    asyncValue: "2024-05-05",
    invalidMessage: "Due rejected",
    applyValid: async (_user, control) => {
      fireEvent.change(control, { target: { value: "2024-04-20" } });
    },
    applyInvalid: async (_user, control) => {
      fireEvent.change(control, { target: { value: "2025-01-01" } });
    },
    applyAsync: async (_user, control) => {
      fireEvent.change(control, { target: { value: "2024-05-05" } });
    },
    commitAfterApply: async (user) => {
      await user.keyboard("{Enter}");
    },
    applyDraftWithoutCommit: async (_user, control) => {
      fireEvent.change(control, { target: { value: "2020-01-01" } });
    },
  },
];

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
  useShortcutSettingsStore.setState({ shortcuts: structuredClone(DEFAULT_SHORTCUT_SETTINGS) });
});

describe.each(EDITOR_CASES)("$kind cell editor", (editorCase) => {
  it("starts on Enter, commits the typed value, and returns focus", async () => {
    const user = userEvent.setup();
    const onCellEdit = vi.fn();
    renderTable({ onCellEdit });
    const grid = await findGrid();
    const { cell, control } = await startEditing(
      user,
      grid,
      editorCase.rowIndex,
      editorCase.columnIndex,
      editorCase.label
    );

    await editorCase.applyValid(user, control);
    await editorCase.commitAfterApply(user, control);

    await waitFor(() =>
      expect(onCellEdit).toHaveBeenCalledWith({
        rowId: ROWS[editorCase.rowIndex].id,
        columnId: editorCase.columnId,
        value: editorCase.validValue,
        row: ROWS[editorCase.rowIndex],
      })
    );
    await waitFor(() => expect(within(cell).queryByLabelText(editorCase.label)).toBeNull());
    await waitFor(() => expect(cell).toHaveFocus());
  });

  it("cancels with Escape without calling onCellEdit and returns focus", async () => {
    const user = userEvent.setup();
    const onCellEdit = vi.fn();
    renderTable({ onCellEdit });
    const grid = await findGrid();
    const { cell, control } = await startEditing(
      user,
      grid,
      editorCase.rowIndex,
      editorCase.columnIndex,
      editorCase.label
    );

    if (editorCase.applyDraftWithoutCommit !== undefined) {
      await editorCase.applyDraftWithoutCommit(user, control);
    }
    await user.keyboard("{Escape}");

    await waitFor(() => expect(within(cell).queryByLabelText(editorCase.label)).toBeNull());
    expect(onCellEdit).not.toHaveBeenCalled();
    await waitFor(() => expect(cell).toHaveFocus());
  });

  it("stays editing and announces validation failure", async () => {
    const user = userEvent.setup();
    const onCellEdit = vi.fn();
    renderTable({ onCellEdit });
    const grid = await findGrid();
    const { cell, control } = await startEditing(
      user,
      grid,
      0,
      editorCase.columnIndex,
      editorCase.label
    );

    await editorCase.applyInvalid(user, control);
    await editorCase.commitAfterApply(user, control);

    const alert = await within(cell).findByRole("alert");
    expect(alert).toHaveTextContent(editorCase.invalidMessage);
    expect(onCellEdit).not.toHaveBeenCalled();
    expect(within(cell).getByLabelText(editorCase.label)).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(control).toHaveFocus());
  });

  it("announces pending, rejection, stays editing, and retries", async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const onCellEdit = vi
      .fn()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(undefined);
    renderTable({ onCellEdit });
    const grid = await findGrid();
    const rowIndex = editorCase.rowIndex;
    const { cell, control } = await startEditing(
      user,
      grid,
      rowIndex,
      editorCase.columnIndex,
      editorCase.label
    );

    await editorCase.applyAsync(user, control);
    await editorCase.commitAfterApply(user, control);

    const status = await within(cell).findByRole("status");
    expect(status).toHaveTextContent("Saving...");
    expect(cell).toHaveAttribute("aria-busy", "true");
    expect(control).toBeDisabled();

    await act(async () => {
      pending.reject(new Error("Save failed"));
    });

    const alert = await within(cell).findByRole("alert");
    expect(alert).toHaveTextContent("Save failed");
    expect(cell).not.toHaveAttribute("aria-busy", "true");
    const retryControl = within(cell).getByLabelText(editorCase.label);
    expect(retryControl).toBeEnabled();
    await waitFor(() => expect(retryControl).toHaveFocus());

    await user.keyboard("{Enter}");

    await waitFor(() => expect(onCellEdit).toHaveBeenCalledTimes(2));
    expect(onCellEdit).toHaveBeenLastCalledWith({
      rowId: ROWS[rowIndex].id,
      columnId: editorCase.columnId,
      value: editorCase.asyncValue,
      row: ROWS[rowIndex],
    });
    await waitFor(() => expect(within(cell).queryByLabelText(editorCase.label)).toBeNull());
    await waitFor(() => expect(cell).toHaveFocus());
  });
});

describe("DataTable inline editing", () => {
  it("starts editing with F2", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const cell = await focusCell(user, grid, 0, 0);

    await user.keyboard("{F2}");

    const control = await within(cell).findByLabelText("Edit Name");
    expect(control).toHaveFocus();
  });

  it("starts editing on double-click", async () => {
    const user = userEvent.setup();
    renderTable();
    const grid = await findGrid();
    const cell = cellAt(grid, 0, 0);

    await user.dblClick(cell);

    const control = await within(cell).findByLabelText("Edit Name");
    expect(control).toHaveFocus();
  });

  it("starts editing on a touch pointer tap", async () => {
    renderTable();
    const grid = await findGrid();
    const cell = cellAt(grid, 0, 0);

    fireEvent.pointerUp(cell, { pointerType: "touch" });

    const control = await within(cell).findByLabelText("Edit Name");
    expect(control).toHaveFocus();
  });

  it("does not fire onRowAction when Enter starts editing", async () => {
    const user = userEvent.setup();
    const onRowAction = vi.fn();
    renderTable({ onRowAction });
    const grid = await findGrid();
    const { cell } = await startEditing(user, grid, 0, 0, "Edit Name");

    expect(onRowAction).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(within(cell).queryByLabelText("Edit Name")).toBeNull());
  });

  it("does not commit an Enter during IME composition", async () => {
    const user = userEvent.setup();
    const onCellEdit = vi.fn();
    renderTable({ onCellEdit });
    const grid = await findGrid();
    const { cell, control } = await startEditing(user, grid, 0, 0, "Edit Name");
    await user.clear(control);
    await user.type(control, "Composed");

    fireEvent.keyDown(control, { key: "Enter", isComposing: true, keyCode: 229 });

    expect(onCellEdit).not.toHaveBeenCalled();
    expect(within(cell).getByLabelText("Edit Name")).toHaveValue("Composed");

    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(onCellEdit).toHaveBeenCalledWith(expect.objectContaining({ value: "Composed" }))
    );
  });

  it("keeps arrows, space, typing, Home/End, and Page keys inside the editor", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();
    const onRowAction = vi.fn();
    renderTable({ selectable: true, onSelectionChange, onRowAction });
    const grid = await findGrid();
    const cell = await focusCell(user, grid, 0, 1);
    await user.keyboard("{Enter}");
    const control = await within(cell).findByLabelText("Edit Name");
    await user.clear(control);
    await user.type(control, "Zeta");

    await user.keyboard("{ArrowLeft}{ArrowRight} {Home}{End}{PageUp}{PageDown}");

    expect(control).toHaveFocus();
    expect(control).toHaveValue("Zeta ");
    expect(onSelectionChange).not.toHaveBeenCalled();
    expect(onRowAction).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(cell).toHaveFocus());
  });

  it("commits text on blur and refocuses the editor when blur validation fails", async () => {
    const user = userEvent.setup();
    const onCellEdit = vi.fn();
    renderTable({ onCellEdit });
    const grid = await findGrid();
    const { cell, control } = await startEditing(user, grid, 0, 0, "Edit Name");
    await user.clear(control);
    await user.type(control, "Beta");

    await act(async () => {
      control.blur();
    });

    await waitFor(() =>
      expect(onCellEdit).toHaveBeenCalledWith(expect.objectContaining({ value: "Beta" }))
    );
    await waitFor(() => expect(cell).toHaveFocus());

    await user.keyboard("{Enter}");
    const invalidControl = await within(cell).findByLabelText("Edit Name");
    await user.clear(invalidControl);
    await user.type(invalidControl, "bad");
    await act(async () => {
      invalidControl.blur();
    });

    expect(await within(cell).findByRole("alert")).toHaveTextContent("Name rejected");
    await waitFor(() => expect(within(cell).getByLabelText("Edit Name")).toHaveFocus());
  });

  it("shows a parse error for a non-numeric number", async () => {
    const user = userEvent.setup();
    const onCellEdit = vi.fn();
    renderTable({ onCellEdit });
    const grid = await findGrid();
    const { cell, control } = await startEditing(user, grid, 0, 1, "Edit Quantity");
    await user.clear(control);
    await user.type(control, "abc");

    await user.keyboard("{Enter}");

    expect(await within(cell).findByRole("alert")).toHaveTextContent("Enter a valid number");
    expect(onCellEdit).not.toHaveBeenCalled();
    expect(within(cell).getByLabelText("Edit Quantity")).toHaveAttribute("aria-invalid", "true");
  });

  it("parses an empty number as null", async () => {
    const user = userEvent.setup();
    const onCellEdit = vi.fn();
    renderTable({ onCellEdit });
    const grid = await findGrid();
    const { control } = await startEditing(user, grid, 0, 1, "Edit Quantity");
    await user.clear(control);

    await user.keyboard("{Enter}");

    await waitFor(() =>
      expect(onCellEdit).toHaveBeenCalledWith(
        expect.objectContaining({ columnId: "quantity", value: null })
      )
    );
  });

  it("retains the edited row while it is removed from rows until commit", async () => {
    const user = userEvent.setup();
    const onCellEdit = vi.fn();
    const view = render(tableElement({ onCellEdit }));
    const grid = await findGrid();
    const { control } = await startEditing(user, grid, 0, 0, "Edit Name");
    await user.clear(control);
    await user.type(control, "Changed");

    view.rerender(tableElement({ rows: ROWS.slice(1), onCellEdit }));

    expect(screen.getByLabelText("Edit Name")).toHaveValue("Changed");
    expect(screen.getByText("Beta")).toBeInTheDocument();

    await user.keyboard("{Enter}");

    await waitFor(() =>
      expect(onCellEdit).toHaveBeenCalledWith(
        expect.objectContaining({ rowId: "row-1", value: "Changed", row: ROWS[0] })
      )
    );
    await waitFor(() => expect(screen.queryByLabelText("Edit Name")).toBeNull());
    expect(screen.queryByText("Alpha")).toBeNull();
    expect(screen.queryByText("Changed")).toBeNull();
  });

  it("retains the edited row while it is removed from rows until cancel", async () => {
    const user = userEvent.setup();
    const onCellEdit = vi.fn();
    const view = render(tableElement({ onCellEdit }));
    const grid = await findGrid();
    await startEditing(user, grid, 0, 0, "Edit Name");

    view.rerender(tableElement({ rows: ROWS.slice(1), onCellEdit }));

    expect(screen.getByLabelText("Edit Name")).toBeInTheDocument();
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByLabelText("Edit Name")).toBeNull());
    expect(screen.queryByText("Alpha")).toBeNull();
    expect(onCellEdit).not.toHaveBeenCalled();
  });

  it("never starts editing in a readOnly table", async () => {
    const user = userEvent.setup();
    const onCellEdit = vi.fn();
    renderTable({ readOnly: true, onCellEdit });
    const table = await screen.findByRole("table", { name: LABEL });
    const row = bodyRows(table)[0];
    const cell = within(row).getAllByRole("cell")[0];
    expect(cell).toBeDefined();
    if (cell === undefined) return;

    await user.click(cell);
    await user.keyboard("{Enter}");
    await user.keyboard("{F2}");
    await user.dblClick(cell);
    fireEvent.pointerUp(cell, { pointerType: "touch" });

    expect(screen.queryByLabelText("Edit Name")).toBeNull();
    expect(onCellEdit).not.toHaveBeenCalled();
  });
});
