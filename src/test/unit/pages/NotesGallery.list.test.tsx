import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import {
  mockRowScrollHeight,
  mockScrollEventOnScrollTopWrite,
  mockVirtualizer,
} from "@/test/support/virtualizer-layout";

let restoreVirtualizer: () => void = () => {};
let restoreScroll: () => void = () => {};
let restoreElementScrollTo: () => void = () => {};
let restoreScrollHeight: () => void = () => {};

function mockTableScrollHeight(): () => void {
  const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLElement) {
      const rowgroup = this.querySelector<HTMLElement>('[role="rowgroup"]');
      if (!rowgroup) return 0;
      const height = Number.parseFloat(rowgroup.style.height);
      return Number.isFinite(height) ? height + 44 : 0;
    },
  });
  return () => {
    if (saved) Object.defineProperty(HTMLElement.prototype, "scrollHeight", saved);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
  };
}

function mockElementScrollTo(): () => void {
  const saved = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTo");
  Object.defineProperty(Element.prototype, "scrollTo", {
    configurable: true,
    writable: true,
    value(this: HTMLElement, first?: ScrollToOptions | number, second?: number) {
      const top = typeof first === "number" ? (second ?? 0) : (first?.top ?? 0);
      this.scrollTop = top;
    },
  });
  return () => {
    if (saved) Object.defineProperty(Element.prototype, "scrollTo", saved);
    else Reflect.deleteProperty(Element.prototype, "scrollTo");
  };
}

beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: 44, height: 440, width: 900 });
  restoreScroll = mockScrollEventOnScrollTopWrite();
  restoreElementScrollTo = mockElementScrollTo();
  restoreScrollHeight = mockTableScrollHeight();
});
afterAll(() => {
  restoreScrollHeight();
  restoreElementScrollTo();
  restoreScroll();
  restoreVirtualizer();
});

vi.mock("../../../lib/platform", () => ({
  IS_ANDROID: false,
  IS_TAURI: false,
  getFileSystem: vi.fn(),
}));

const { mockNavigate, noteState, bookState } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  noteState: {
    notes: [] as Array<Record<string, unknown>>,
    loadNotes: vi.fn(() => Promise.resolve()),
    createNote: vi.fn((input: Record<string, unknown>) =>
      Promise.resolve({ id: "copy", ...input })
    ),
    updateNote: vi.fn((input: Record<string, unknown>) => Promise.resolve(input)),
    deleteNote: vi.fn((id: string) => {
      noteState.notes = noteState.notes.filter((item) => item.id !== id);
      return Promise.resolve();
    }),
  },
  bookState: {
    books: [{ id: "book-1", title: "My Book", language: "es" }],
    loadBooks: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { title?: string }) =>
      options?.title === undefined ? key : `${key}:${options.title}`,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }));

vi.mock("@/features/notes", () => ({
  useNoteStore: (selector: (s: typeof noteState) => unknown) => selector(noteState),
}));

vi.mock("@/features/books/store", () => ({
  useBookStore: (selector: (s: typeof bookState) => unknown) => selector(bookState),
}));

vi.mock("@/features/settings/store", async () => {
  const { create } = await import("zustand");
  const { DEFAULT_NOTES_FILTERS } = await import("@/components/notes/notes-list-model");
  const useSettingsStore = create<{
    lastNoteId: string | null;
    setLastNoteId: (id: string | null) => void;
    notesSort: string;
    setNotesSort: (sort: string) => void;
    galleryLayouts: Record<string, string>;
    setGalleryLayout: (gallery: string, layout: string) => void;
    notesFilters: typeof DEFAULT_NOTES_FILTERS;
    setNotesFilters: () => void;
  }>((set) => ({
    lastNoteId: null,
    setLastNoteId: () => {},
    notesSort: "date-desc",
    setNotesSort: (notesSort) => set({ notesSort }),
    galleryLayouts: { books: "cards", notes: "list", canvas: "cards", presentations: "cards" },
    setGalleryLayout: (gallery, layout) =>
      set((state) => ({ galleryLayouts: { ...state.galleryLayouts, [gallery]: layout } })),
    notesFilters: DEFAULT_NOTES_FILTERS,
    setNotesFilters: () => {},
  }));
  return { useSettingsStore };
});

const { NotesGallery } = await import("@/pages/NotesGallery");
const { useSettingsStore } = await import("@/features/settings/store");

const note = (id: string, title: string, bookId: string | null = null) => ({
  id,
  title,
  bookId,
  tags: [],
  content: "<p>Body</p>",
  language: "en",
  wordCount: 1,
  contentUpdatedAt: 1_700_000_000 - Number(id.replace(/\D/g, "")),
  updatedAt: 1,
  createdAt: 1,
  pinned: false,
  order: Number(id.replace(/\D/g, "")),
  collapsedHeadings: [],
});

function rowFor(id: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(`[role="row"][data-row-id="${id}"]`);
  if (row === null) throw new Error(`No table row for ${id}`);
  return row;
}

function cellOf(id: string): HTMLElement {
  const cell = within(rowFor(id)).getAllByRole("gridcell")[0];
  if (cell === undefined) throw new Error(`No cell for ${id}`);
  return cell;
}

function actionsCellOf(id: string, title: string): HTMLElement {
  const more = screen.getByRole("button", { name: `common.moreActionsFor:${title}` });
  const cell = more.closest<HTMLElement>('[role="gridcell"]');
  if (cell === null) throw new Error(`No actions cell for ${id}`);
  return cell;
}

async function renderList() {
  render(<NotesGallery />);
  return screen.findByRole("grid", { name: "notes.collectionLabel" });
}

async function openDeleteFromKeyboard(user: ReturnType<typeof userEvent.setup>, id: string) {
  const cell = cellOf(id);
  cell.focus();
  await user.keyboard("{Shift>}{F10}{/Shift}");
  const remove = await screen.findByRole("menuitem", { name: "common.delete" });
  while (document.activeElement !== remove) await user.keyboard("{ArrowDown}");
  await user.keyboard("{Enter}");
  await screen.findByRole("dialog", { name: "notes.deleteConfirm" });
  for (
    let step = 0;
    step < 4 && document.activeElement !== screen.getByRole("button", { name: "notes.delete" });
    step++
  ) {
    await user.keyboard("{Tab}");
  }
  await user.keyboard("{Enter}");
}

describe("Notes gallery in the List layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    noteState.notes = [note("n1", "First", "book-1"), note("n2", "Second"), note("n3", "Third")];
    useShortcutSettingsStore.getState().setCommandShortcuts("noteItem.duplicate", [["F7"]]);
    useSettingsStore.setState({
      galleryLayouts: { books: "cards", notes: "list", canvas: "cards", presentations: "cards" },
      notesSort: "date-desc",
    });
  });

  it("draws the Notes as a table and never as cards", async () => {
    await renderList();
    expect(document.querySelector('[role="row"][data-key]')).toBeNull();
    expect(rowFor("n1")).toBeTruthy();
  });

  it("Enter on a row opens that Note", async () => {
    const user = userEvent.setup();
    await renderList();
    cellOf("n2").focus();
    await user.keyboard("{Enter}");
    expect(mockNavigate).toHaveBeenCalledWith("/notes/n2");
  });

  it("a row click opens that Note", async () => {
    const user = userEvent.setup();
    await renderList();
    await user.click(within(rowFor("n3")).getByText("Third"));
    expect(mockNavigate).toHaveBeenCalledWith("/notes/n3");
  });

  it("moves a Note to a Book by the Item Menu from the keyboard", async () => {
    const user = userEvent.setup();
    await renderList();
    const cell = actionsCellOf("n2", "Second");
    cell.focus();
    await user.keyboard("{Enter}");
    const move = await screen.findByRole("menuitem", { name: "notes.moveToBook" });
    while (document.activeElement !== move) await user.keyboard("{ArrowDown}");
    await user.keyboard("{ArrowRight}");
    await waitFor(() =>
      expect(screen.getByRole("menuitem", { name: "notes.unfiled" })).toHaveFocus()
    );
    await user.keyboard("{ArrowDown}{Enter}");
    expect(noteState.updateNote).toHaveBeenCalledWith({ id: "n2", bookId: "book-1" });
  });

  it("right-click on a row opens its Item Menu", async () => {
    await renderList();
    fireEvent.contextMenu(within(rowFor("n2")).getByText("Second"));
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it("the duplicate Command acts on the focused row's Note only", async () => {
    const user = userEvent.setup();
    await renderList();
    cellOf("n2").focus();
    await user.keyboard("{F7}");
    await waitFor(() =>
      expect(noteState.createNote).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Second (copy)" })
      )
    );
    expect(noteState.createNote).toHaveBeenCalledTimes(1);
  });

  it("deleting by keyboard moves focus to the next row", async () => {
    const user = userEvent.setup();
    await renderList();
    await openDeleteFromKeyboard(user, "n2");
    await waitFor(() => expect(noteState.deleteNote).toHaveBeenCalledWith("n2"));
    await waitFor(() => expect(cellOf("n3")).toHaveFocus());
  });

  it("deleting the last row moves focus to New Note, and nothing else is left to focus", async () => {
    const user = userEvent.setup();
    noteState.notes = [note("only", "Only")];
    await renderList();
    await openDeleteFromKeyboard(user, "only");
    await waitFor(() => expect(noteState.deleteNote).toHaveBeenCalledWith("only"));
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "notes.newNote" })[0]).toHaveFocus()
    );
  });

  it("cancelling a delete returns focus to the row", async () => {
    const user = userEvent.setup();
    await renderList();
    cellOf("n1").focus();
    await user.keyboard("{Shift>}{F10}{/Shift}");
    const remove = await screen.findByRole("menuitem", { name: "common.delete" });
    while (document.activeElement !== remove) await user.keyboard("{ArrowDown}");
    await user.keyboard("{Enter}");
    await screen.findByRole("dialog", { name: "notes.deleteConfirm" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(rowFor("n1").contains(document.activeElement)).toBe(true));
  });

  it("a Sort change keeps focus on the same Note", async () => {
    const user = userEvent.setup();
    await renderList();
    cellOf("n2").focus();
    const header = screen.getByRole("columnheader", { name: /notes\.columns\.title/ });
    header.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(rowFor("n2").contains(document.activeElement)).toBe(true));
  });

  it("keeps focus on a Note far down the list when the layout changes to cards and back", async () => {
    const user = userEvent.setup();
    noteState.notes = Array.from({ length: 400 }, (_, index) =>
      note(`n${index + 1}`, `Note ${index + 1}`)
    );
    await renderList();
    cellOf("n1").focus();
    for (let step = 0; step < 299; step += 1) await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(rowFor("n300").contains(document.activeElement)).toBe(true));

    const restoreCardHeight = mockRowScrollHeight(176);
    try {
      useSettingsStore.getState().setGalleryLayout("notes", "cards");
      await waitFor(() => expect(document.querySelector('[data-key="n300"]')).toHaveFocus());
    } finally {
      restoreCardHeight();
    }

    useSettingsStore.getState().setGalleryLayout("notes", "list");
    await waitFor(() => expect(rowFor("n300").contains(document.activeElement)).toBe(true));
  });

  it("draws fewer than 60 rows for 1,000 Notes", async () => {
    noteState.notes = Array.from({ length: 1000 }, (_, index) =>
      note(`n${index + 1}`, `Note ${index + 1}`)
    );
    await renderList();
    expect(document.querySelectorAll('[role="row"][data-row-id]').length).toBeLessThan(60);
  });
});
