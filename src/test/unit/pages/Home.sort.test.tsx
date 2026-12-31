import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildBook } from "@/test/support/fixtures";
import { runCommand } from "@/lib/command-runner";

const { mockLoadBooks, mockNavigate, storeState } = vi.hoisted(() => ({
  mockLoadBooks: vi.fn(),
  mockNavigate: vi.fn(),
  storeState: { books: [] as ReturnType<typeof buildBook>[] },
}));

vi.mock("@/lib/platform", () => ({
  IS_ANDROID: false,
  IS_WEB: false,
  isMac: () => false,
  getDialog: vi.fn(),
  getFileSystem: vi.fn(),
  getWebDialog: vi.fn(),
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
      loadBooks: mockLoadBooks,
      createBook: vi.fn(),
      updateBook: vi.fn(),
    };
    return selector ? selector(state) : state;
  },
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({
    t: (key: string, options?: { sort?: string }) =>
      key === "books.sortTrigger" ? `Sort books: ${options?.sort}` : key,
    i18n: { language: "en", resolvedLanguage: "en" },
  }),
}));

import { Home } from "@/pages/Home";
import { DEFAULT_STATUS_FILTER } from "@/components/project/book-list-model";
import { useSettingsStore } from "@/features/settings/store";

const alpha = buildBook({ id: "alpha", title: "Alpha", status: "draft", wordCount: 300 });
const beta = buildBook({ id: "beta", title: "Beta", status: "completed", wordCount: 100 });
const gamma = buildBook({ id: "gamma", title: "Gamma", status: "in-progress", wordCount: 200 });

function cardOrder(): string[] {
  return screen
    .getAllByRole("row")
    .map((row) => ["Alpha", "Beta", "Gamma"].find((title) => row.textContent?.includes(title)))
    .filter((title): title is string => title !== undefined);
}

describe("Home Sort", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storeState.books = [alpha, beta, gamma];
    useSettingsStore.setState({
      booksStatusFilter: DEFAULT_STATUS_FILTER,
      booksSort: "opened-desc",
    });
  });

  it("chooses a Sort with the keyboard, reorders the cards and stores the choice", async () => {
    const user = userEvent.setup();
    render(<Home />);
    expect(cardOrder()).toEqual(["Alpha", "Beta", "Gamma"]);

    const trigger = screen.getByRole("button", { name: "Sort books: gallery.sort.opened-desc" });
    trigger.focus();
    await user.keyboard("{Enter}");
    const listbox = await screen.findByRole("listbox");
    await user.click(within(listbox).getByRole("option", { name: "gallery.sort.words-desc" }));

    await waitFor(() => expect(cardOrder()).toEqual(["Alpha", "Gamma", "Beta"]));
    expect(useSettingsStore.getState().booksSort).toBe("words-desc");
  });

  it("moves focus to the first card of the new order with the digit 1", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ booksSort: "words-asc" });
    render(<Home />);

    await act(async () => {
      await user.keyboard("1");
    });

    expect(document.activeElement?.textContent).toContain("Beta");
  });

  it("keeps focus on the same Book after a sort Command runs", async () => {
    render(<Home />);
    const beta = screen.getAllByRole("row").find((row) => row.textContent?.includes("Beta"));
    if (!beta) throw new Error("Beta card missing");
    act(() => {
      beta.focus();
    });

    await act(async () => {
      await runCommand("bookList.sortTitleDesc", { source: "palette" });
    });

    await waitFor(() => expect(cardOrder()).toEqual(["Gamma", "Beta", "Alpha"]));
    expect(document.activeElement?.textContent).toContain("Beta");
  });

  it("stores the layout for Books only and keeps the Sort", async () => {
    const user = userEvent.setup();
    render(<Home />);

    await user.click(screen.getByRole("button", { name: "gallery.layout.list" }));

    expect(useSettingsStore.getState().galleryLayouts).toEqual({
      books: "list",
      notes: "cards",
      canvas: "cards",
      presentations: "cards",
    });
    expect(useSettingsStore.getState().booksSort).toBe("opened-desc");
    const table = await screen.findByRole("grid");
    expect(table.closest("[data-gallery-layout]")).toHaveAttribute("data-gallery-layout", "list");
  });
});
