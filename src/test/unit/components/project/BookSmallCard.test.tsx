import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GridList } from "react-aria-components/GridList";
import { describe, expect, it, vi } from "vitest";
import { BookSmallCard } from "@/components/project/BookSmallCard";
import type { Book, BookStatus } from "@/features/books/types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("@/hooks/usePluginItemMenuActions", () => ({
  usePluginItemMenuActions: () => () => [],
}));

const BOOK: Book = {
  id: "book-1",
  title: "Tides of Ash",
  authorName: "Ana",
  language: "en",
  wordCount: 1234,
  status: "draft",
  createdAt: new Date(1),
  updatedAt: new Date(1),
  contentUpdatedAt: new Date(1),
};

function renderCards(
  books: Book[],
  options: { onPress?: () => void; onStatusChange?: (s: BookStatus) => void } = {}
) {
  return render(
    <GridList aria-label="Books" layout="grid" selectionMode="none">
      {books.map((book, index) => (
        <BookSmallCard
          key={book.id}
          book={book}
          index={index}
          onPress={options.onPress ?? vi.fn()}
          onStatusChange={options.onStatusChange ?? vi.fn()}
        />
      ))}
    </GridList>
  );
}

const rowFor = (title: string): HTMLElement => {
  const row = screen.getByText(title).closest<HTMLElement>('[role="row"]');
  if (row === null) throw new Error(`No row for ${title}`);
  return row;
};

function focusedElement(): HTMLElement {
  if (!(document.activeElement instanceof HTMLElement)) throw new Error("Nothing is focused");
  return document.activeElement;
}

describe("BookSmallCard content", () => {
  it("shows the title, the word count and the status name for screen readers", () => {
    renderCards([BOOK]);
    expect(screen.getByText("Tides of Ash")).toBeInTheDocument();
    expect(screen.getByText("1,234 common.words")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^common\.draft, 1,234 common\.words/ })
    ).toBeInTheDocument();
  });

  it("shows zero words and a long title without dropping either", () => {
    const longTitle =
      "A very long title that keeps going well past any single line of a small cover";
    renderCards([{ ...BOOK, id: "b2", title: longTitle, wordCount: 0 }]);
    expect(screen.getByText(longTitle)).toBeInTheDocument();
    expect(screen.getByText("0 common.words")).toBeInTheDocument();
  });
});

describe("BookSmallCard keyboard and pointer", () => {
  it("Enter on the focused card opens the Book", async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    renderCards([BOOK], { onPress });
    rowFor("Tides of Ash")?.focus();
    await user.keyboard("{Enter}");
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("a click on the cover opens the Book", async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    renderCards([BOOK], { onPress });
    await user.click(screen.getByText("Tides of Ash"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("the status button by keyboard opens the status menu and never the Book", async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    renderCards([BOOK], { onPress });
    await openStatusByKeyboard(user);
    await screen.findByRole("option", { name: "common.in-progress" });
    expect(onPress).not.toHaveBeenCalled();
  });

  it("choosing a status by keyboard reports it", async () => {
    const user = userEvent.setup();
    const onStatusChange = vi.fn();
    renderCards([BOOK], { onStatusChange });
    await openStatusByKeyboard(user);
    await screen.findByRole("option", { name: "common.in-progress" });
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onStatusChange).toHaveBeenCalledWith("in-progress");
  });

  it("Escape closes the status menu and keeps focus on the card", async () => {
    const user = userEvent.setup();
    const onStatusChange = vi.fn();
    renderCards([BOOK], { onStatusChange });
    await openStatusByKeyboard(user);
    await screen.findByRole("option", { name: "common.in-progress" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await waitFor(() => expect(rowFor("Tides of Ash")).toContainElement(focusedElement()));
    expect(onStatusChange).not.toHaveBeenCalled();
  });
});

async function openStatusByKeyboard(user: ReturnType<typeof userEvent.setup>) {
  const row = rowFor("Tides of Ash");
  const corner = screen.getByRole("button", { name: /books\.changeStatus/ });
  row.focus();
  for (let step = 0; step < 10 && document.activeElement !== corner; step++) {
    await user.tab();
  }
  expect(corner).toHaveFocus();
  await user.keyboard("{Enter}");
}
