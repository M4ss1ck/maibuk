import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BooksTable } from "@/components/project/BooksTable";
import type { Book } from "@/features/books/types";
import { useDataTableViewStore } from "@/features/data-table";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string>) =>
      params?.title ? `${key} ${params.title}` : key,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

let restoreVirtualizer = () => {};
beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: 58, height: 440, width: 900 });
});
afterAll(() => {
  restoreVirtualizer();
});
beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
});

function makeBook(overrides: Partial<Book> & Pick<Book, "id" | "title">): Book {
  const date = new Date("2026-10-02T10:00:00Z");
  return {
    authorName: "Elena Marsh",
    language: "en",
    wordCount: 102664,
    status: "draft",
    createdAt: date,
    updatedAt: date,
    contentUpdatedAt: date,
    ...overrides,
  };
}

const BOOKS: Book[] = [
  makeBook({ id: "book-1", title: "Night Ferry", status: "draft" }),
  makeBook({ id: "book-2", title: "The Salt Road", status: "completed", wordCount: 880 }),
];

function renderBooks(books: Book[] = BOOKS) {
  const onOpen = vi.fn();
  const onStatusChange = vi.fn();
  render(
    <BooksTable
      books={books}
      sort="words-desc"
      onSortChange={() => {}}
      onOpen={onOpen}
      onStatusChange={onStatusChange}
    />
  );
  return { onOpen, onStatusChange };
}

async function tabIntoGrid(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  for (let step = 0; step < 20; step += 1) {
    await user.tab();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('[role="grid"]') !== null) return;
  }
  throw new Error("Tab never reached the grid");
}

describe("BooksTable", () => {
  it("shows each Book's title, author, words and a Status control", async () => {
    renderBooks();
    const grid = await screen.findByRole("grid", { name: "books.collectionLabel" });
    expect(within(grid).getByText("Night Ferry")).toBeTruthy();
    expect(within(grid).getAllByText("Elena Marsh")).toHaveLength(2);
    expect(within(grid).getByText("102,664")).toBeTruthy();
    expect(
      within(grid).getByRole("button", {
        name: "common.draft, books.changeStatus Night Ferry",
      })
    ).toBeTruthy();
  });

  it("Enter on the title opens the Book", async () => {
    const user = userEvent.setup();
    const { onOpen } = renderBooks();
    await screen.findByRole("grid");
    await tabIntoGrid(user);
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "book-1" }));
  });

  it("choosing a status from the Status cell by keyboard reports it for that Book", async () => {
    const user = userEvent.setup();
    const { onStatusChange } = renderBooks();
    await screen.findByRole("grid");
    await tabIntoGrid(user);
    await user.keyboard("{ArrowRight}");
    await user.keyboard("{Enter}");
    const list = await screen.findByRole("listbox");
    await waitFor(() => expect(list).toHaveFocus());
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onStatusChange).toHaveBeenCalledWith(
      expect.objectContaining({ id: "book-1" }),
      "in-progress"
    );
  });
});
