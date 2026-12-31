import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Trash2 } from "lucide-react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GalleryTable } from "@/components/gallery/GalleryTable";
import type { ItemAction } from "@/components/ui";
import { commandState } from "@/lib/command-runner";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import type { GallerySort } from "@/features/gallery";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const LABEL = "Books";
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
  { id: "title", kind: "text", header: "Title", value: (row) => row.title },
  { id: "words", kind: "number", header: "Words", value: (row) => row.words, align: "end" },
];

const SORTS = ["title-asc", "title-desc", "words-desc", "words-asc"] as const;

interface HarnessProps {
  initial: GallerySort;
  sorts: readonly GallerySort[];
  onSortChange: (sort: GallerySort) => void;
  onOpen: (row: Row) => void;
  rowActions?: (row: Row) => ItemAction[];
}

function Harness({ initial, sorts, onSortChange, onOpen, rowActions }: HarnessProps) {
  const [sort, setSort] = useState<GallerySort>(initial);
  return (
    <GalleryTable
      tableId="test.gallery-table"
      label={LABEL}
      columns={COLUMNS}
      narrowColumns={COLUMNS}
      rows={ROWS}
      getRowId={(row) => row.id}
      rowHeight={58}
      sort={sort}
      sorts={sorts}
      onSortChange={(next) => {
        onSortChange(next);
        setSort(next);
      }}
      onOpen={onOpen}
      rowActions={rowActions}
    />
  );
}

async function tabIntoGrid(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  for (let step = 0; step < 20; step += 1) {
    await user.tab();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('[role="grid"]') !== null) {
      return active.closest<HTMLElement>('[role="grid"]') ?? active;
    }
  }
  throw new Error("Tab never reached the grid");
}

async function focusHeader(
  user: ReturnType<typeof userEvent.setup>,
  columnIndex: number
): Promise<void> {
  const grid = await tabIntoGrid(user);
  await user.keyboard("{ArrowUp}");
  for (let step = 0; step < columnIndex; step += 1) await user.keyboard("{ArrowRight}");
  const header = within(grid).getAllByRole("columnheader")[columnIndex];
  if (header === undefined) throw new Error("Missing header");
  await waitFor(() => expect(header).toHaveFocus());
}

describe("GalleryTable header sort", () => {
  it("Enter on a header sends its first Sort, then the reverse, one Gallery Sort at a time", async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    render(
      <Harness initial="words-desc" sorts={SORTS} onSortChange={onSortChange} onOpen={() => {}} />
    );
    await screen.findByRole("grid", { name: LABEL });
    await focusHeader(user, 0);
    await user.keyboard("{Enter}");
    expect(onSortChange).toHaveBeenLastCalledWith("title-asc");
    await user.keyboard("{Enter}");
    expect(onSortChange).toHaveBeenLastCalledWith("title-desc");
    expect(onSortChange).toHaveBeenCalledTimes(2);
  });

  it("ignores a header sort that the Gallery has no Sort for", async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    render(
      <Harness
        initial="title-asc"
        sorts={["title-asc", "title-desc"]}
        onSortChange={onSortChange}
        onOpen={() => {}}
      />
    );
    await screen.findByRole("grid", { name: LABEL });
    await focusHeader(user, 1);
    await user.keyboard("{Enter}");
    expect(onSortChange).not.toHaveBeenCalled();
  });
});

describe("GalleryTable open", () => {
  it("Enter on a plain cell opens the row", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<Harness initial="title-asc" sorts={SORTS} onSortChange={() => {}} onOpen={onOpen} />);
    await screen.findByRole("grid", { name: LABEL });
    await tabIntoGrid(user);
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledWith(ROWS[0]);
  });
});

describe("GalleryTable Item Commands", () => {
  it("act on the focused row, and on nothing while a header has focus", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial="title-asc"
        sorts={SORTS}
        onSortChange={() => {}}
        onOpen={() => {}}
        rowActions={() => [
          {
            id: "delete",
            commandId: "noteItem.delete",
            label: "Delete",
            icon: Trash2,
            onAction: () => {},
          },
        ]}
      />
    );
    await screen.findByRole("grid", { name: LABEL });
    await tabIntoGrid(user);
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(commandState("noteItem.delete")).toBe("runnable"));
    await user.keyboard("{ArrowUp}{ArrowUp}");
    await waitFor(() =>
      expect(document.activeElement?.closest('[role="columnheader"]')).not.toBeNull()
    );
    expect(commandState("noteItem.delete")).not.toBe("runnable");
  });
});
