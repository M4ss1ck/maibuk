import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

let restoreVirtualizer: () => void = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: 96 });
});
afterAll(() => restoreVirtualizer());

vi.mock("../../../lib/platform", () => ({
  IS_ANDROID: false,
  IS_TAURI: false,
  getFileSystem: vi.fn(),
}));

const { mockNavigate, bookState, settingsState } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  bookState: { books: [], loadBooks: vi.fn(() => Promise.resolve()) },
  settingsState: {
    setLastNoteId: vi.fn(),
    lastNoteId: null as string | null,
    notesSort: "date-desc" as const,
    setNotesSort: vi.fn(),
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }));

vi.mock("../../../features/books/store", () => ({
  useBookStore: (selector: (s: typeof bookState) => unknown) => selector(bookState),
}));

vi.mock("../../../features/notes", async () => {
  const { create } = await import("zustand");
  const useNoteStore = create<{
    notes: Array<Record<string, unknown>>;
    loadNotes: () => Promise<void>;
    createNote: (input: Record<string, unknown>) => Promise<{ id: string }>;
    updateNote: (input: Record<string, unknown>) => Promise<null>;
    deleteNote: (id: string) => Promise<void>;
  }>(() => ({
    notes: [],
    loadNotes: async () => {},
    createNote: async () => ({ id: "copy" }),
    updateNote: async () => null,
    deleteNote: async (id) => {
      useNoteStore.setState((state) => ({ notes: state.notes.filter((n) => n.id !== id) }));
    },
  }));
  return { useNoteStore };
});

vi.mock("../../../features/settings/store", async () => {
  const { create } = await import("zustand");
  const { DEFAULT_NOTES_FILTERS } = await import("../../../components/notes/notes-list-model");
  const useSettingsStore = create(() => ({
    ...settingsState,
    galleryLayouts: { books: "cards", notes: "small", canvas: "cards", presentations: "cards" },
    notesFilters: DEFAULT_NOTES_FILTERS,
    setNotesFilters: () => {},
    loadBooks: vi.fn(),
  }));
  return { useSettingsStore };
});

const note = (id: string, title: string) => ({
  id,
  title,
  bookId: null,
  tags: [],
  content: "<p>Body</p>",
  language: "en",
  wordCount: 1,
  contentUpdatedAt: 1,
  updatedAt: 1,
  createdAt: 1,
  pinned: false,
  order: 0,
  collapsedHeadings: [],
});

const { useSettingsStore } = await import("@/features/settings/store");
const { NotesGallery, galleryColumnsForSmallWidth, smallColumnSpace } = await import(
  "@/pages/NotesGallery"
);
const { useNoteStore } = await import("../../../features/notes");

const rowsOf = () => screen.getAllByRole("row").filter((item) => item.hasAttribute("data-key"));
const rowFor = (title: string): HTMLElement => {
  const row = screen.getByText(title).closest<HTMLElement>('[role="row"]');
  if (row === null) throw new Error(`No row for ${title}`);
  return row;
};

async function openMenuWithKeyboard(user: ReturnType<typeof userEvent.setup>, row: HTMLElement) {
  row.focus();
  fireEvent.keyDown(row, { key: "F10", shiftKey: true });
  await screen.findByRole("menu");
  const remove = screen.getByRole("menuitem", { name: "common.delete" });
  while (document.activeElement !== remove) await user.keyboard("{ArrowDown}");
  await user.keyboard("{Enter}");
  await screen.findByRole("dialog", { name: "notes.deleteConfirm" });
}

async function confirmDelete(user: ReturnType<typeof userEvent.setup>) {
  const confirm = screen.getByRole("button", { name: "notes.delete" });
  for (let step = 0; step < 4 && document.activeElement !== confirm; step++) {
    await user.keyboard("{Tab}");
  }
  await user.keyboard("{Enter}");
}

function setLayout(layout: "cards" | "small" | "list") {
  useSettingsStore.setState({
    galleryLayouts: { books: "cards", notes: layout, canvas: "cards", presentations: "cards" },
  });
}

function focusedElement(): HTMLElement {
  if (!(document.activeElement instanceof HTMLElement)) throw new Error("Nothing is focused");
  return document.activeElement;
}

describe("smallColumnSpace", () => {
  it.each([1, 2, 5, 8])("leaves a 14px gap on both sides of each of %i columns", (columns) => {
    const width = 1123;
    const space = smallColumnSpace(columns);
    const cardWidth = Math.floor((width - space * columns) / columns);
    const gap = Math.floor((width - columns * cardWidth) / (columns + 1));
    expect(gap).toBe(14);
  });
});

describe("NotesGallery small cards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setLayout("small");
    useNoteStore.setState({
      notes: [note("n1", "First"), note("n2", "Second"), note("n3", "Third")],
    });
  });

  it("draws each Note as a small card with its title and no preview", () => {
    render(<NotesGallery />);
    expect(screen.getByRole("grid")).toHaveAttribute("data-gallery-layout", "small");
    expect(rowFor("First")).toBeTruthy();
    expect(screen.queryByText("Body")).toBeNull();
  });

  it("Enter on the focused small card opens its Note", async () => {
    const user = userEvent.setup();
    render(<NotesGallery />);
    rowsOf()[1].focus();
    await user.keyboard("{Enter}");
    expect(mockNavigate).toHaveBeenCalledWith("/notes/n2");
  });

  it("clicking the ⋯ button opens the Item Menu and never the Note", async () => {
    const user = userEvent.setup();
    render(<NotesGallery />);
    await user.click(within(rowsOf()[0]).getByRole("button", { name: "common.moreActionsFor" }));
    await screen.findByRole("menu");
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("deleting a small card moves focus to the next card after confirmation", async () => {
    const user = userEvent.setup();
    render(<NotesGallery />);
    await openMenuWithKeyboard(user, rowsOf()[0]);
    await confirmDelete(user);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText("First")).not.toBeInTheDocument());
    await waitFor(() => expect(rowsOf()[0].contains(document.activeElement)).toBe(true));
    expect(rowsOf()[0]).toHaveTextContent("Second");
  });

  it("keeps the focused Note focused through cards, small and list", async () => {
    const user = userEvent.setup();
    render(<NotesGallery />);
    rowsOf()[1].focus();
    await user.keyboard("{Enter}");
    setLayout("cards");
    await waitFor(() => expect(rowFor("Second")).toContainElement(focusedElement()));
    setLayout("list");
    await waitFor(() =>
      expect(document.querySelector("[data-gallery-layout='list']")).not.toBeNull()
    );
    setLayout("small");
    await waitFor(() => expect(rowFor("Second")).toContainElement(focusedElement()));
  });

  it("going from Cards to Small cards and back redraws every Note", async () => {
    setLayout("cards");
    render(<NotesGallery />);
    expect(screen.getAllByText("Body")).toHaveLength(3);
    act(() => setLayout("small"));
    await waitFor(() => expect(screen.queryByText("Body")).toBeNull());
    act(() => setLayout("cards"));
    await waitFor(() => expect(screen.getAllByText("Body")).toHaveLength(3));
  });

  it("keeps Note 300 of 400 focused when switching between small and cards", async () => {
    const user = userEvent.setup();
    useNoteStore.setState({
      notes: Array.from({ length: 400 }, (_, index) => note(`n${index}`, `Note ${index}`)),
    });
    render(<NotesGallery />);
    rowsOf()[0].focus();
    await user.keyboard("{ArrowDown>75/}");
    await waitFor(() => expect(rowFor("Note 300")).toContainElement(focusedElement()));

    setLayout("cards");
    await waitFor(() => expect(rowFor("Note 300")).toContainElement(focusedElement()));

    setLayout("small");
    await waitFor(() => expect(rowFor("Note 300")).toContainElement(focusedElement()));
  });

  it("uses a two-column grid under 700px and a width-based grid above it", () => {
    expect([699, 700, 900].map(galleryColumnsForSmallWidth)).toEqual([2, 3, 4]);
  });
});
