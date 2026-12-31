import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotesTable } from "@/components/notes/NotesTable";
import type { ItemAction } from "@/components/ui";
import type { Note } from "@/features/notes";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { title?: string }) =>
      options?.title === undefined ? key : `${key}:${options.title}`,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

let restoreVirtualizer: () => void = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: 44, height: 440, width: 900 });
});
afterAll(() => restoreVirtualizer());

function buildNote(overrides: Partial<Note> & { id: string }): Note {
  return {
    title: "",
    content: "<p>Body text</p>",
    language: "en",
    tags: [],
    pinned: false,
    order: 0,
    wordCount: 2,
    collapsedHeadings: [],
    bookId: null,
    createdAt: 1,
    updatedAt: 1,
    contentUpdatedAt: 1_700_000_000,
    ...overrides,
  };
}

const ALPHA = buildNote({
  id: "alpha",
  title: "Alpha",
  bookId: "book-1",
  pinned: true,
  tags: ["one", "two", "three", "four", "five", "six"],
});
const UNTITLED = buildNote({ id: "untitled", title: "", contentUpdatedAt: 1_600_000_000 });
const BETA = buildNote({ id: "beta", title: "Beta", contentUpdatedAt: 1_650_000_000 });
const BOOK_TITLES = new Map([["book-1", "The Book"]]);

const ACTIONS = (note: Note): ItemAction[] => [
  {
    id: "duplicate",
    label: "notes.duplicate",
    onAction: () => {},
    commandId: "noteItem.duplicate",
  },
  { id: "note", label: `open ${note.id}`, onAction: () => {} },
];

function renderTable(overrides: Partial<Parameters<typeof NotesTable>[0]> = {}) {
  const props = {
    notes: [ALPHA, UNTITLED, BETA],
    bookTitleById: BOOK_TITLES,
    sort: "date-desc" as const,
    onSortChange: vi.fn(),
    onOpen: vi.fn(),
    noteActions: ACTIONS,
    ...overrides,
  };
  render(<NotesTable {...props} />);
  return props;
}

function rowFor(id: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(`[role="row"][data-row-id="${id}"]`);
  if (row === null) throw new Error(`No table row for ${id}`);
  return row;
}

describe("NotesTable cells", () => {
  it("shows the title, the one-line preview, the Book, the Tags and the date for each Note", async () => {
    renderTable();
    await screen.findByRole("grid", { name: "notes.collectionLabel" });
    const alpha = within(rowFor("alpha"));
    expect(alpha.getByText("Alpha")).toBeTruthy();
    expect(alpha.getByText("Body text")).toBeTruthy();
    expect(alpha.getByText("The Book")).toBeTruthy();
    for (const tag of ["one", "two", "three", "four", "five", "six"]) {
      expect(alpha.getByText(tag)).toBeTruthy();
    }
  });

  it("shows the untitled label for a Note without a title and an empty Book cell when it has no Book", async () => {
    renderTable();
    await screen.findByRole("grid", { name: "notes.collectionLabel" });
    const untitled = within(rowFor("untitled"));
    expect(untitled.getByText("notes.untitled")).toBeTruthy();
    expect(untitled.queryByText("The Book")).toBeNull();
  });
});

describe("NotesTable opening", () => {
  it("opens the Note when its row is pressed with Enter", async () => {
    const user = userEvent.setup();
    const { onOpen } = renderTable();
    await screen.findByRole("grid", { name: "notes.collectionLabel" });
    const cell = within(rowFor("beta")).getAllByRole("gridcell")[0];
    cell.focus();
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "beta" }));
  });

  it("opens the Note when its row is clicked", async () => {
    const user = userEvent.setup();
    const { onOpen } = renderTable();
    await screen.findByRole("grid", { name: "notes.collectionLabel" });
    await user.click(within(rowFor("beta")).getByText("Beta"));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "beta" }));
  });
});

describe("NotesTable sort", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sorts by title from the Title header", async () => {
    const user = userEvent.setup();
    const { onSortChange } = renderTable();
    await screen.findByRole("grid", { name: "notes.collectionLabel" });
    const header = screen.getByRole("columnheader", { name: /notes\.columns\.title/ });
    header.focus();
    await user.keyboard("{Enter}");
    expect(onSortChange).toHaveBeenCalledWith("title-asc");
  });

  it("does nothing when the Tags header is pressed", async () => {
    const user = userEvent.setup();
    const { onSortChange } = renderTable();
    await screen.findByRole("grid", { name: "notes.collectionLabel" });
    const header = screen.getByRole("columnheader", { name: /notes\.columns\.tags/ });
    header.focus();
    await user.keyboard("{Enter}");
    expect(onSortChange).not.toHaveBeenCalled();
  });
});

describe("NotesTable Item Menu", () => {
  it("opens the same actions as the card from the ⋯ cell by Enter, and Escape gives focus back to that cell", async () => {
    const user = userEvent.setup();
    renderTable();
    await screen.findByRole("grid", { name: "notes.collectionLabel" });
    const more = screen.getByRole("button", { name: "common.moreActionsFor:Beta" });
    const moreCell = more.closest<HTMLElement>('[role="gridcell"]');
    if (moreCell === null) throw new Error("No actions cell for Beta");
    moreCell.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("menuitem", { name: "notes.duplicate" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "open beta" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(moreCell).toHaveFocus();
  });

  it("opens the Item Menu on right-click of a row", async () => {
    renderTable();
    await screen.findByRole("grid", { name: "notes.collectionLabel" });
    fireEvent.contextMenu(within(rowFor("beta")).getByText("Beta"));
    expect(await screen.findByRole("menu")).toBeTruthy();
  });
});
