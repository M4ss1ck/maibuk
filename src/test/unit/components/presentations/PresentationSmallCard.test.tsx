import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GridList } from "react-aria-components/GridList";
import { PresentationSmallCard } from "@/components/presentations/PresentationSmallCard";
import type { ItemAction } from "@/components/ui";
import type { PresentationSummary } from "@/features/presentations/write";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) =>
      options?.count !== undefined ? `${key}:${options.count}` : key,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const BOOKS = [
  { id: "b1", title: "Book One" },
  { id: "b2", title: "Book Two" },
];

function makeSummary(overrides: Partial<PresentationSummary> = {}): PresentationSummary {
  return {
    id: "p1",
    title: "Opening talk",
    bookId: null,
    pinned: false,
    order: 0,
    createdAt: 1,
    updatedAt: 1,
    cover: null,
    slideCount: 3,
    ...overrides,
  };
}

function renderCards(
  presentation: PresentationSummary,
  options: {
    onOpen?: () => void;
    onAttach?: (bookId: string | null) => void;
    actions?: ItemAction[];
  } = {}
) {
  return render(
    <GridList aria-label="Presentations" layout="grid" selectionMode="none">
      <PresentationSmallCard
        presentation={presentation}
        books={BOOKS}
        onOpen={options.onOpen ?? vi.fn()}
        onAttach={options.onAttach ?? vi.fn()}
        actions={options.actions ?? []}
      />
    </GridList>
  );
}

const rowFor = (title: string): HTMLElement => {
  const row = screen.getByText(title).closest<HTMLElement>('[role="row"]');
  if (row === null) throw new Error(`No row for ${title}`);
  return row;
};

async function tabTo(
  user: ReturnType<typeof userEvent.setup>,
  row: HTMLElement,
  target: HTMLElement
) {
  row.focus();
  for (let step = 0; step < 10 && document.activeElement !== target; step++) {
    await user.tab();
  }
  expect(target).toHaveFocus();
}

function focusedElement(): HTMLElement {
  if (!(document.activeElement instanceof HTMLElement)) throw new Error("Nothing is focused");
  return document.activeElement;
}

describe("PresentationSmallCard content", () => {
  it("shows the title, slide count and a pin on a Pinned Presentation", () => {
    renderCards(makeSummary({ pinned: true }));
    expect(screen.getByText("Opening talk")).toBeInTheDocument();
    expect(screen.getByText("presentations.slideCount:3")).toBeInTheDocument();
    expect(rowFor("Opening talk")?.querySelector("svg.lucide-pin")).not.toBeNull();
  });

  it("shows the untitled placeholder and keeps a long title", () => {
    const long = "A long presentation title that keeps going well past a single line of a card";
    const { unmount } = renderCards(makeSummary({ title: "" }));
    expect(screen.getByText("presentations.untitled")).toBeInTheDocument();
    unmount();
    renderCards(makeSummary({ title: long }));
    expect(screen.getByText(long)).toBeInTheDocument();
  });
});

describe("PresentationSmallCard opening and the Item Menu", () => {
  it("opens on Enter and on click", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderCards(makeSummary(), { onOpen });
    rowFor("Opening talk")?.focus();
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledTimes(1);
    await user.click(screen.getByText("Opening talk"));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("opens the ⋯ actions by keyboard, runs Delete, and never opens the Presentation", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onDelete = vi.fn();
    renderCards(makeSummary(), {
      onOpen,
      actions: [{ id: "delete", label: "presentations.delete", onAction: onDelete }],
    });
    const menuButton = screen.getByRole("button", { name: "common.moreActionsFor" });
    await tabTo(user, rowFor("Opening talk"), menuButton);
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("menuitem", { name: "presentations.delete" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("Escape closes the ⋯ menu and keeps focus on the card", async () => {
    const user = userEvent.setup();
    renderCards(makeSummary(), {
      actions: [{ id: "pin", label: "presentations.pin", onAction: vi.fn() }],
    });
    const menuButton = screen.getByRole("button", { name: "common.moreActionsFor" });
    await tabTo(user, rowFor("Opening talk"), menuButton);
    await user.keyboard("{Enter}");
    await screen.findByRole("menu");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(rowFor("Opening talk")).toContainElement(focusedElement()));
  });

  it("the Book submenu attaches the Presentation to a chosen Book", async () => {
    const user = userEvent.setup();
    const onAttach = vi.fn();
    renderCards(makeSummary(), {
      onAttach,
      actions: [{ id: "pin", label: "presentations.pin", onAction: vi.fn() }],
    });
    await user.click(screen.getByRole("button", { name: "common.moreActionsFor" }));
    await user.click(await screen.findByRole("menuitem", { name: "presentations.columns.book" }));
    await user.click(await screen.findByRole("menuitem", { name: "Book Two" }));
    expect(onAttach).toHaveBeenCalledWith("b2");
  });
});
