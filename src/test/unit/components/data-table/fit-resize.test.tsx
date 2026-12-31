import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table/DataTable";
import { fitColumnLayout, resizeFitColumn } from "@/components/ui/data-table/DataTableGrid";
import type { DataTableColumnDef, DataTableProps } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const TABLE_ID = "test.fit-resize";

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

const LAYOUT_COLUMNS = [
  { id: "title", width: 50, minWidth: 160 },
  { id: "status", width: 20, minWidth: 100 },
  { id: "date", width: 30 },
];
const ALL_IDS = ["title", "status", "date"];

function layoutOf(options: Partial<Parameters<typeof fitColumnLayout>[0]> = {}) {
  return fitColumnLayout({
    columns: LAYOUT_COLUMNS,
    visibleIds: ALL_IDS,
    storedPercents: {},
    available: 1000,
    hasActions: false,
    ...options,
  });
}

function total(widths: readonly number[]): number {
  return widths.reduce((sum, width) => sum + width, 0);
}

function percentsOf(layout: ReturnType<typeof fitColumnLayout>, widths: readonly number[]) {
  return Object.fromEntries(
    ALL_IDS.map((id, index) => [id, ((widths[index] ?? 0) / layout.dataWidth) * 100])
  );
}

describe("fitColumnLayout", () => {
  it("keeps the designed widths when nothing is stored", () => {
    expect(layoutOf().widths).toEqual([500, 200, 300]);
  });

  it("fills the table when a column is hidden", () => {
    expect(layoutOf({ visibleIds: ["title", "date"] }).widths).toEqual([625, 375]);
  });

  it("never sets a floor above the designed width", () => {
    const layout = layoutOf({ available: 400 });
    expect(layout.widths).toEqual([200, 80, 120]);
    expect(layout.minWidths).toEqual([160, 80, 48]);
  });

  it("raises a stored width that falls below its floor when the table gets narrower", () => {
    const { widths } = layoutOf({
      storedPercents: { title: 80, status: 10, date: 10 },
      available: 700,
    });
    expect(widths[1]).toBe(100);
    expect(total(widths)).toBe(700);
  });

  it("a resize moves one edge only, however often it is stored and read back", () => {
    let layout = layoutOf({ hasActions: true, available: 903 });
    const first = layout.widths;
    for (let step = 1; step <= 20; step += 1) {
      const widths = resizeFitColumn(layout, 1, (first[1] ?? 0) + step);
      layout = layoutOf({
        hasActions: true,
        available: 903,
        storedPercents: percentsOf(layout, widths),
      });
      expect(layout.widths).toEqual(widths);
    }
    expect(layout.widths[0]).toBe(first[0]);
    expect(layout.widths[1]).toBe((first[1] ?? 0) + 20);
    expect(total(layout.widths) + layout.actionsWidth).toBe(903);
  });
});

describe("resizeFitColumn", () => {
  it("takes the space from the next column, down to its floor", () => {
    expect(resizeFitColumn(layoutOf(), 0, 560)).toEqual([560, 140, 300]);
    expect(resizeFitColumn(layoutOf(), 0, 2000)).toEqual([600, 100, 300]);
  });

  it("stops at the column's own floor", () => {
    expect(resizeFitColumn(layoutOf(), 0, 10)).toEqual([160, 540, 300]);
  });

  it("takes the space from the previous column for the last one", () => {
    expect(resizeFitColumn(layoutOf(), 2, 340)).toEqual([500, 160, 340]);
  });

  it("leaves a lone column alone", () => {
    expect(resizeFitColumn(layoutOf({ visibleIds: ["title"] }), 0, 200)).toEqual([1000]);
  });
});

interface TestRow {
  id: string;
  name: string;
}
const COLUMNS: DataTableColumnDef<TestRow>[] = [
  { id: "title", kind: "text", header: "Title", value: (row) => row.name, width: 50 },
  { id: "status", kind: "text", header: "Status", value: () => "Draft", width: 20 },
  { id: "date", kind: "text", header: "Date", value: () => "Today", width: 30 },
];

function renderTable(props: Partial<DataTableProps<TestRow>> = {}) {
  return render(
    <DataTable
      tableId={TABLE_ID}
      label="Books"
      columns={COLUMNS}
      rows={[{ id: "a", name: "Alpha" }]}
      getRowId={(row) => row.id}
      locale="en"
      look="plain"
      fitColumns
      {...props}
    />
  );
}

function headerWidths(): string[] {
  return within(screen.getByRole("grid", { name: "Books" }))
    .getAllByRole("columnheader")
    .map((header) => header.style.width);
}

async function resizeStatusByKeyboard(user: ReturnType<typeof userEvent.setup>) {
  const header = screen.getByRole("columnheader", { name: /^Status/ });
  while (document.activeElement?.closest('[role="grid"]') == null) await user.tab();
  await user.keyboard("{ArrowUp}{ArrowRight}");
  await waitFor(() => expect(header).toHaveFocus());
  await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
  const item = await screen.findByRole("menuitem", { name: "dataTable.resizeColumn" });
  for (let step = 0; step < 15 && document.activeElement !== item; step += 1) {
    await user.keyboard("{ArrowDown}");
  }
  await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  await waitFor(() => expect(header).toHaveFocus());
}

describe("resizing a table that fits its columns", () => {
  it("arrow keys move the edge between a column and the next, and the widths survive a remount", async () => {
    const user = userEvent.setup();
    const { unmount } = renderTable();
    await screen.findByRole("grid", { name: "Books" });
    expect(headerWidths()).toEqual(["400px", "160px", "240px"]);

    await resizeStatusByKeyboard(user);
    await user.keyboard("{ArrowRight}");
    expect(headerWidths()).toEqual(["400px", "176px", "224px"]);
    await user.keyboard("{Shift>}{ArrowLeft}{/Shift}{Enter}");
    expect(headerWidths()).toEqual(["400px", "112px", "288px"]);

    unmount();
    renderTable();
    await screen.findByRole("grid", { name: "Books" });
    expect(headerWidths()).toEqual(["400px", "112px", "288px"]);
  });

  it("dragging a header's edge moves it, and the last column has no edge to drag", async () => {
    renderTable();
    await screen.findByRole("grid", { name: "Books" });
    const handles = document.querySelectorAll<HTMLElement>("[data-resize-handle]");
    expect(handles).toHaveLength(2);
    const handle = handles[0];
    if (handle === undefined) throw new Error("No resize handle");
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 400 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 380 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 350 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 350 });
    expect(headerWidths()).toEqual(["350px", "210px", "240px"]);
  });

  it("ignores a stored column layout while the column controls are off", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, {
      hiddenColumns: ["status"],
      columnOrder: ["date", "title"],
      columnWidths: { title: 90 },
    });
    renderTable({ columnControls: false });
    await screen.findByRole("grid", { name: "Books" });
    expect(headerWidths()).toEqual(["400px", "160px", "240px"]);
  });
});
