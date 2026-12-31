import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useSettingsStore } from "@/features/settings/store";
import { buildBook } from "@/test/support/fixtures";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

const { mockLoadBooks, mockNavigate, mockUpdateBook, storeState } = vi.hoisted(() => ({
  mockLoadBooks: vi.fn(),
  mockNavigate: vi.fn(),
  mockUpdateBook: vi.fn(),
  storeState: { books: [] as ReturnType<typeof buildBook>[] },
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => ({ pathname: "/", state: null }),
  };
});

vi.mock("@/features/books/store", () => ({
  useBookStore: (selector?: (state: Record<string, unknown>) => unknown) => {
    const state = {
      books: storeState.books,
      isLoading: false,
      error: null,
      loadBooks: mockLoadBooks,
      updateBook: mockUpdateBook,
      createBook: vi.fn(),
    };
    return selector ? selector(state) : state;
  },
}));

vi.mock("@/lib/platform", () => ({
  IS_ANDROID: false,
  IS_WEB: false,
  isMac: () => false,
  getDialog: vi.fn(),
  getFileSystem: vi.fn(),
  getWebDialog: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en", resolvedLanguage: "en" },
  }),
}));

import { Home } from "@/pages/Home";

let restoreVirtualizer = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: 58, height: 440, width: 900 });
});
afterAll(() => {
  restoreVirtualizer();
});

const books = [
  buildBook({ id: "alpha", title: "Alpha", authorName: "A", wordCount: 300 }),
  buildBook({ id: "beta", title: "Beta", authorName: "B", wordCount: 200 }),
  buildBook({ id: "gamma", title: "Gamma", authorName: "C", wordCount: 100 }),
];

function rowFor(id: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(`[role="row"][data-row-id="${id}"]`);
  if (row === null) throw new Error(`No table row for ${id}`);
  return row;
}

function focusedElement(): HTMLElement {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) {
    throw new Error("Nothing has focus");
  }
  return active;
}

async function renderList() {
  render(<Home />);
  return screen.findByRole("grid", { name: "books.collectionLabel" });
}

describe("Home in the List layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storeState.books = books;
    useSettingsStore.setState({
      galleryLayouts: { books: "list", notes: "cards", canvas: "cards", presentations: "cards" },
      booksSort: "title-asc",
    });
  });

  it("draws the Books as a table and never as cards", async () => {
    await renderList();
    expect(document.querySelector('[role="row"][data-key]')).toBeNull();
    expect(rowFor("alpha")).toBeTruthy();
  });

  it("digit 3 focuses the third row and j and k move between rows", async () => {
    const user = userEvent.setup();
    await renderList();
    await user.keyboard("3");
    expect(rowFor("gamma").contains(document.activeElement)).toBe(true);
    await user.keyboard("k");
    expect(rowFor("beta").contains(document.activeElement)).toBe(true);
    await user.keyboard("j");
    expect(rowFor("gamma").contains(document.activeElement)).toBe(true);
  });

  it("Enter on a focused title opens the Book", async () => {
    const user = userEvent.setup();
    await renderList();
    await user.keyboard("2");
    await user.keyboard("{Enter}");
    expect(mockNavigate).toHaveBeenCalledWith("/book/beta");
  });

  it("typing a letter does not jump to a Book, so single-key shortcuts reach the page", async () => {
    const user = userEvent.setup();
    await renderList();
    await user.keyboard("2");
    const focused = document.activeElement;
    await user.keyboard("g");
    expect(document.activeElement).toBe(focused);
  });

  it("choosing a status from the Status cell by keyboard updates that Book", async () => {
    const user = userEvent.setup();
    await renderList();
    await user.keyboard("1");
    await user.keyboard("{ArrowRight}{Enter}");
    const list = await screen.findByRole("listbox");
    await waitFor(() => expect(list).toHaveFocus());
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() =>
      expect(mockUpdateBook).toHaveBeenCalledWith("alpha", { status: "in-progress" })
    );
  });

  it("Escape closes the status menu and focus returns to the Status cell", async () => {
    const user = userEvent.setup();
    await renderList();
    await user.keyboard("1");
    await user.keyboard("{ArrowRight}");
    await user.keyboard("{Enter}");
    const list = await screen.findByRole("listbox");
    await waitFor(() => expect(list).toHaveFocus());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await waitFor(() =>
      expect(
        within(rowFor("alpha")).getByRole("button", { name: /books.changeStatus/ })
      ).toHaveFocus()
    );
  });

  it("keeps the Sort shown in the toolbar in step with the header Sort", async () => {
    const user = userEvent.setup();
    const grid = await renderList();
    const header = within(grid).getAllByRole("columnheader")[0];
    if (header === undefined) throw new Error("Missing header");
    await act(async () => {
      header.focus();
    });
    await user.keyboard("{Enter}");
    await waitFor(() => expect(useSettingsStore.getState().booksSort).toBe("title-desc"));
  });

  it("a header Sort shows in the Sort button and a Sort choice shows on the header", async () => {
    const user = userEvent.setup();
    const grid = await renderList();
    const titleHeader = within(grid).getAllByRole("columnheader")[0];
    if (titleHeader === undefined) throw new Error("Missing header");
    expect(titleHeader).toHaveAttribute("aria-sort", "ascending");
    act(() => titleHeader.focus());
    await user.keyboard("{Enter}");
    const sortButton = screen.getByRole("button", { name: "books.sortTrigger" });
    await waitFor(() => expect(sortButton).toHaveTextContent("gallery.sort.title-desc"));
    act(() => useSettingsStore.getState().setBooksSort("words-desc"));
    await waitFor(() => expect(titleHeader).not.toHaveAttribute("aria-sort", "descending"));
    expect(within(grid).getAllByRole("columnheader")[2]).toHaveAttribute("aria-sort", "descending");
  });

  it("the small layout draws each Book as a small card without the Last Edited line", async () => {
    useSettingsStore.setState({
      galleryLayouts: { books: "small", notes: "cards", canvas: "cards", presentations: "cards" },
    });
    render(<Home />);
    const card = await screen.findByRole("row", { name: "Alpha" });
    expect(within(card).getByText("Alpha")).toBeInTheDocument();
    expect(within(card).queryByText("books.lastEdited", { exact: false })).toBeNull();
    expect(screen.getByRole("grid", { name: "books.collectionLabel" })).toHaveAttribute(
      "data-gallery-layout",
      "small"
    );
  });

  it("going from Cards to Small cards and back redraws every Book", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({
      galleryLayouts: { books: "cards", notes: "cards", canvas: "cards", presentations: "cards" },
    });
    render(<Home />);
    await screen.findByRole("row", { name: "Alpha" });
    expect(screen.getAllByText("books.lastEdited", { exact: false })).toHaveLength(3);
    await user.keyboard("{Control>}-{/Control}");
    await waitFor(() =>
      expect(screen.queryByText("books.lastEdited", { exact: false })).toBeNull()
    );
    await user.keyboard("{Control>}={/Control}");
    await waitFor(() =>
      expect(screen.getAllByText("books.lastEdited", { exact: false })).toHaveLength(3)
    );
  });

  it("Ctrl and minus into List and Ctrl and plus out of it keep the focused Book focused", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({
      galleryLayouts: { books: "small", notes: "cards", canvas: "cards", presentations: "cards" },
    });
    render(<Home />);
    await user.keyboard("2");
    expect(document.activeElement).toHaveAttribute("data-key", "beta");
    await user.keyboard("{Control>}-{/Control}");
    await waitFor(() => expect(rowFor("beta")).toContainElement(focusedElement()));
    await user.keyboard("{Control>}={/Control}");
    await waitFor(() => expect(document.activeElement).toHaveAttribute("data-key", "beta"));
  });

  it("archiving the focused Book from its Status cell focuses the next Book", async () => {
    const user = userEvent.setup();
    const view = render(<Home />);
    await screen.findByRole("grid", { name: "books.collectionLabel" });
    mockUpdateBook.mockImplementation(async () => {
      storeState.books = books.filter((book) => book.id !== "beta");
      view.rerender(<Home />);
    });
    await user.keyboard("2");
    await user.keyboard("{ArrowRight}{Enter}");
    const list = await screen.findByRole("listbox");
    await waitFor(() => expect(list).toHaveFocus());
    await user.keyboard("{End}{Enter}");
    await waitFor(() => expect(rowFor("gamma")).toContainElement(focusedElement()));
  });

  it("clicking the Status control opens its menu and not the Book, and clicking the row opens it", async () => {
    const user = userEvent.setup();
    await renderList();
    await user.click(within(rowFor("alpha")).getByRole("button", { name: /books.changeStatus/ }));
    await screen.findByRole("listbox");
    expect(mockNavigate).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await user.click(within(rowFor("beta")).getByText("200"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/book/beta"));
  });
});
