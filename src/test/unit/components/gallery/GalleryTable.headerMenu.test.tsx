import { createRef, useState, type Ref } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GalleryTable } from "@/components/gallery/GalleryTable";
import type { DataTableColumnDef, DataTableHandle } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import type { GallerySort } from "@/features/gallery";
import { commandState, runCommand } from "@/lib/command-runner";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: { column?: string }) =>
      params?.column === undefined ? key : `${key} ${params.column}`,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

type User = ReturnType<typeof userEvent.setup>;

const TABLE_ID = "test.gallery-header-menu";
let restoreVirtualizer = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: 58, height: 440, width: 800 });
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
  { id: "title", kind: "text", header: "Title", value: (row) => row.title, width: 50 },
  { id: "status", kind: "text", header: "Status", value: () => "Draft", width: 25 },
  { id: "words", kind: "number", header: "Words", value: (row) => row.words, width: 25 },
];

const SORTS = ["title-asc", "title-desc", "words-desc", "words-asc"] as const;

function Harness({
  onSortChange = () => {},
  handleRef,
}: {
  onSortChange?: (sort: GallerySort) => void;
  handleRef?: Ref<DataTableHandle>;
}) {
  const [sort, setSort] = useState<GallerySort>("title-asc");
  return (
    <GalleryTable
      tableId={TABLE_ID}
      label="Books"
      columns={COLUMNS}
      narrowColumns={COLUMNS}
      rows={ROWS}
      getRowId={(row) => row.id}
      rowHeight={58}
      sort={sort}
      sorts={SORTS}
      onSortChange={(next) => {
        onSortChange(next);
        setSort(next);
      }}
      onOpen={() => {}}
      handleRef={handleRef}
    />
  );
}

function headers(): HTMLElement[] {
  return within(screen.getByRole("grid", { name: "Books" })).getAllByRole("columnheader");
}

function headerNames(): string[] {
  return headers().map((header) => header.querySelector("span")?.textContent ?? "");
}

function headerNamed(name: string): HTMLElement {
  const header = headers()[headerNames().indexOf(name)];
  if (header === undefined) throw new Error(`No header ${name}`);
  return header;
}

async function openMenu(user: User, name: string): Promise<HTMLElement> {
  if (document.activeElement?.closest('[role="grid"]') == null) {
    for (let step = 0; step < 20; step += 1) {
      await user.tab();
      if (document.activeElement?.closest('[role="grid"]') != null) break;
    }
    await user.keyboard("{ArrowUp}");
  }
  await user.keyboard("{Home}");
  for (let step = 0; step < headerNames().indexOf(name); step += 1) {
    await user.keyboard("{ArrowRight}");
  }
  await waitFor(() => expect(headerNamed(name)).toHaveFocus());
  await user.keyboard("{Shift>}{F10}{/Shift}");
  return screen.findByRole("menu", { name: `dataTable.columnOptions ${name}` });
}

async function choose(user: User, label: string): Promise<void> {
  const item = screen.getByRole("menuitem", { name: label });
  for (let step = 0; step < 15 && document.activeElement !== item; step += 1) {
    await user.keyboard("{ArrowDown}");
  }
  expect(item).toHaveFocus();
  await user.keyboard("{Enter}");
}

function itemLabels(menu: HTMLElement): string[] {
  return within(menu)
    .getAllByRole("menuitem")
    .map((item) => item.textContent ?? "");
}

describe("GalleryTable header menu", () => {
  it("offers sorting, moving, hiding, and resizing, and nothing a Gallery cannot do", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByRole("grid", { name: "Books" });
    const menu = await openMenu(user, "Words");
    expect(itemLabels(menu)).toEqual([
      "dataTable.sortAscending",
      "dataTable.sortDescending",
      "dataTable.moveLeft",
      "dataTable.moveRight",
      "dataTable.hideColumn",
      "dataTable.resizeColumn",
      "dataTable.wider",
      "dataTable.narrower",
      "dataTable.resetView",
    ]);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(headerNamed("Words")).toHaveFocus());
  });

  it("sets the Gallery's own Sort", async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    render(<Harness onSortChange={onSortChange} />);
    await screen.findByRole("grid", { name: "Books" });
    await openMenu(user, "Words");
    await choose(user, "dataTable.sortDescending");
    expect(onSortChange).toHaveBeenCalledWith("words-desc");
  });

  it("hides a column, keeps focus in the header, and shows it again from another column", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByRole("grid", { name: "Books" });
    await openMenu(user, "Status");
    await choose(user, "dataTable.hideColumn");
    await waitFor(() => expect(headerNames()).toEqual(["Title", "Words"]));
    await waitFor(() => expect(headerNamed("Words")).toHaveFocus());

    await openMenu(user, "Title");
    await choose(user, "dataTable.showColumn");
    const status = await screen.findByRole("menuitem", { name: "Status" });
    await waitFor(() => expect(status).toHaveFocus());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(headerNames()).toEqual(["Title", "Status", "Words"]));
  });

  it("never hides the title", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByRole("grid", { name: "Books" });
    await openMenu(user, "Title");
    const hide = screen.getByRole("menuitem", { name: "dataTable.hideColumn" });
    expect(hide.getAttribute("aria-disabled")).toBe("true");
  });

  it("moves a column, keeps focus on it, and Reset view restores the designed columns", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByRole("grid", { name: "Books" });
    await openMenu(user, "Status");
    await choose(user, "dataTable.moveRight");
    await waitFor(() => expect(headerNames()).toEqual(["Title", "Words", "Status"]));
    await waitFor(() => expect(headerNamed("Status")).toHaveFocus());

    await openMenu(user, "Status");
    await choose(user, "dataTable.resetView");
    await waitFor(() => expect(headerNames()).toEqual(["Title", "Status", "Words"]));
    expect(useDataTableViewStore.getState().views[TABLE_ID]).toBeUndefined();
  });

  it("still puts an item's focus on its title when another column comes first", async () => {
    useDataTableViewStore.getState().setView(TABLE_ID, { columnOrder: ["status", "title"] });
    const handleRef = createRef<DataTableHandle>();
    render(<Harness handleRef={handleRef} />);
    await screen.findByRole("grid", { name: "Books" });
    expect(headerNames()).toEqual(["Status", "Title", "Words"]);
    act(() => {
      handleRef.current?.focusRow("b");
    });
    await waitFor(() =>
      expect(screen.getByText("Bravo").closest('[role="gridcell"]')).toHaveFocus()
    );
  });

  it("opens on a right-click without sorting", async () => {
    const onSortChange = vi.fn();
    render(<Harness onSortChange={onSortChange} />);
    await screen.findByRole("grid", { name: "Books" });
    fireEvent.contextMenu(headerNamed("Words"));
    expect(await screen.findByRole("menu", { name: "dataTable.columnOptions Words" })).toBeTruthy();
    expect(onSortChange).not.toHaveBeenCalled();
  });

  it("offers Reset view and the column menu as Commands while the table has focus", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByRole("grid", { name: "Books" });
    await openMenu(user, "Words");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(commandState("dataTable.openColumnMenu")).toBe("runnable"));
    useDataTableViewStore.getState().setView(TABLE_ID, { hiddenColumns: ["status"] });
    await waitFor(() => expect(headerNames()).toEqual(["Title", "Words"]));
    await runCommand("dataTable.resetView", { source: "palette" });
    await waitFor(() => expect(headerNames()).toEqual(["Title", "Status", "Words"]));
  });
});
