import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

interface Row {
  id: string;
  title: string;
  words: number;
}

const ROWS: Row[] = [
  { id: "a", title: "Alpha", words: 10 },
  { id: "b", title: "Bravo", words: 30 },
];

const COLUMNS: DataTableColumnDef<Row>[] = [
  { id: "title", kind: "text", header: "Title", value: (row) => row.title },
  { id: "words", kind: "number", header: "Words", value: (row) => row.words, align: "end" },
];

function tableElement(header: boolean) {
  return (
    <DataTable
      tableId="test.header"
      label={LABEL}
      columns={COLUMNS}
      rows={ROWS}
      getRowId={(row) => row.id}
      look="plain"
      toolbar={false}
      columnControls={false}
      fitColumns
      typeahead={false}
      header={header}
      rowHeight={44}
      headerHeight={36}
    />
  );
}

function renderTable(header: boolean) {
  return render(tableElement(header));
}

async function tabIntoGrid(user: ReturnType<typeof userEvent.setup>): Promise<Element> {
  const grid = await screen.findByRole("grid", { name: LABEL });
  for (let step = 0; step < 10; step += 1) {
    await user.tab();
    if (grid.contains(document.activeElement)) return document.activeElement as Element;
  }
  throw new Error("Tab never reached the grid");
}

describe("DataTable header option", () => {
  it("keeps the column names in the accessibility tree when the header is hidden", async () => {
    renderTable(false);
    await screen.findByRole("grid", { name: LABEL });
    const grid = screen.getByRole("grid", { name: LABEL });
    expect(within(grid).getByRole("columnheader", { name: "Title" })).toBeInTheDocument();
    expect(within(grid).getByRole("columnheader", { name: "Words" })).toBeInTheDocument();
  });

  it("does not stop Tab on the hidden header: the first Tab lands on a body row", async () => {
    const user = userEvent.setup();
    renderTable(false);
    const focused = await tabIntoGrid(user);
    expect(focused.closest('[role="columnheader"]')).toBeNull();
    expect(focused.closest('[role="row"][data-row-id="a"]')).not.toBeNull();
  });

  it("ArrowUp on the first body row does nothing and keeps focus", async () => {
    const user = userEvent.setup();
    renderTable(false);
    const focused = await tabIntoGrid(user);
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(focused);
    expect(focused.closest('[role="row"][data-row-id="a"]')).not.toBeNull();
  });

  it("ArrowDown and ArrowUp still move between body rows when the header is hidden", async () => {
    const user = userEvent.setup();
    renderTable(false);
    await tabIntoGrid(user);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement?.closest('[role="row"][data-row-id="b"]')).not.toBeNull();
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement?.closest('[role="row"][data-row-id="a"]')).not.toBeNull();
  });

  it("ArrowUp from the first body row reaches the header when the header is shown", async () => {
    const user = userEvent.setup();
    renderTable(true);
    await tabIntoGrid(user);
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement?.closest('[role="columnheader"]')).not.toBeNull();
  });

  it("moves focus from the header to the first row when the header goes away", async () => {
    const user = userEvent.setup();
    const { rerender } = renderTable(true);
    await tabIntoGrid(user);
    while (document.activeElement?.closest('[role="columnheader"]') === null) {
      await user.keyboard("{ArrowUp}");
    }
    rerender(tableElement(false));
    await waitFor(() =>
      expect(document.activeElement?.closest('[role="row"][data-row-id="a"]')).not.toBeNull()
    );
    await user.tab({ shift: true });
    expect(document.activeElement?.closest('[role="grid"]') ?? null).toBeNull();
    await tabIntoGrid(user);
    expect(document.activeElement?.closest('[role="row"][data-row-id="a"]')).not.toBeNull();
  });
});
