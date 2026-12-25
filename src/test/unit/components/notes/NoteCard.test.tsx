import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GridList } from "react-aria-components/GridList";
import { NoteCard } from "@/components/notes/NoteCard";
import { noteFullDate } from "@/components/notes/timeAgo";
import { mockItemMenuLayout } from "@/test/support/item-menu-layout";
import type { Note } from "@/features/notes";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => (key === "notes.untitled" ? "Untitled note" : key),
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

function buildNote(overrides: Partial<Note>): Note {
  return {
    id: overrides.id ?? "n1",
    title: overrides.title ?? "My note",
    content: overrides.content ?? "<p>Hello world</p>",
    language: overrides.language ?? "en",
    tags: overrides.tags ?? [],
    pinned: overrides.pinned ?? false,
    order: overrides.order ?? 0,
    wordCount: overrides.wordCount ?? 0,
    collapsedHeadings: overrides.collapsedHeadings ?? [],
    bookId: overrides.bookId ?? null,
    createdAt: overrides.createdAt ?? 1,
    updatedAt: overrides.updatedAt ?? Math.floor(Date.now() / 1000),
    contentUpdatedAt:
      overrides.contentUpdatedAt ?? overrides.updatedAt ?? Math.floor(Date.now() / 1000),
  };
}

afterEach(() => vi.restoreAllMocks());

describe("NoteCard", () => {
  it("shows a decorative pin beside the title of a Pinned Note only", () => {
    const { rerender } = render(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard note={buildNote({ pinned: true })} onClick={vi.fn()} />
      </GridList>
    );
    const pin = () => screen.getByRole("heading").parentElement?.querySelector("svg.lucide-pin");
    expect(pin()).toHaveAttribute("aria-hidden", "true");

    rerender(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard note={buildNote({ pinned: false })} onClick={vi.fn()} />
      </GridList>
    );
    expect(pin()).toBeNull();
  });

  it("anchors the Item Menu beside the Note when the desktop actions button is hidden", async () => {
    const onClick = vi.fn();
    render(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard
          note={buildNote({})}
          onClick={onClick}
          actions={[{ id: "delete", label: "Delete", onAction: vi.fn() }]}
        />
      </GridList>
    );

    mockItemMenuLayout(screen.getByRole("row"));
    fireEvent.contextMenu(screen.getByText("My note"), { clientX: 400, clientY: 250 });

    const menu = await screen.findByRole("menu");
    await waitFor(() => {
      const popover = menu.closest("[data-rac][data-placement]");
      expect(popover).toHaveStyle({ left: "380px", top: "384px" });
    });
    expect(onClick).not.toHaveBeenCalled();
  });
  it("keeps only the start of a long Note in its preview", () => {
    render(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard
          note={buildNote({ content: `<p>start ${"word ".repeat(20000)}</p>` })}
          onClick={vi.fn()}
        />
      </GridList>
    );
    const preview = screen.getByText(/^start word/);
    expect(preview.textContent?.length).toBeLessThanOrEqual(400);
  });

  it("renders title, stripped content preview and tags, and fires onClick", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard
          note={buildNote({
            title: "Research",
            content: "<p>Some <b>body</b> text</p>",
            tags: ["idea"],
          })}
          onClick={onClick}
        />
      </GridList>
    );

    expect(screen.getByText("Research")).toBeInTheDocument();
    expect(screen.getByText("Some body text")).toBeInTheDocument();
    expect(screen.getAllByText("idea").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("row"));
    expect(onClick).toHaveBeenCalled();
  });

  it("shows the untitled placeholder when the note has no title", () => {
    render(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard note={buildNote({ title: "" })} onClick={vi.fn()} />
      </GridList>
    );
    expect(screen.getByText("Untitled note")).toBeInTheDocument();
  });

  it("stacks the card footer with tags above a right-aligned date row", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(30);
    const contentUpdatedAt = Math.floor(Date.now() / 1000);
    render(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard note={buildNote({ tags: ["idea"], contentUpdatedAt })} onClick={vi.fn()} />
      </GridList>
    );
    const tag = screen.getAllByText("idea")[0];
    const date = screen.getAllByText("notes.secondsAgo")[0];

    expect(tag.compareDocumentPosition(date) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(date.parentElement).toHaveClass("justify-end");
    expect(tag.parentElement).not.toBe(date.parentElement);
  });

  it("describes the card with the full date on the keyboard path", async () => {
    const user = userEvent.setup();
    const contentUpdatedAt = Math.floor(Date.now() / 1000);
    render(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard note={buildNote({ contentUpdatedAt })} onClick={vi.fn()} />
      </GridList>
    );
    const row = screen.getByRole("row");

    await user.tab();
    if (document.activeElement !== row) await user.keyboard("{ArrowDown}");

    expect(row).toHaveFocus();
    expect(document.activeElement).toHaveAccessibleDescription(
      noteFullDate(contentUpdatedAt, "en")
    );
  });

  it("shows the full date in a tooltip over the relative date label", async () => {
    const user = userEvent.setup();
    const contentUpdatedAt = Math.floor(Date.now() / 1000);
    render(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard note={buildNote({ contentUpdatedAt })} onClick={vi.fn()} />
      </GridList>
    );
    const label = screen.getAllByText(/^notes\.(seconds|minutes)Ago$/)[0];

    await user.hover(label);

    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      noteFullDate(contentUpdatedAt, "en")
    );
  });

  it("renders the linked book title only when provided", () => {
    const { rerender } = render(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard note={buildNote({})} bookTitle="My Book" onClick={vi.fn()} />
      </GridList>
    );
    expect(screen.getByText("My Book")).toBeInTheDocument();

    rerender(
      <GridList aria-label="Notes" selectionMode="none">
        <NoteCard note={buildNote({})} bookTitle={null} onClick={vi.fn()} />
      </GridList>
    );
    expect(screen.queryByText("My Book")).not.toBeInTheDocument();
  });
});

describe("nested row controls by keyboard", () => {
  async function arrowTo(
    user: ReturnType<typeof userEvent.setup>,
    row: HTMLElement,
    target: HTMLElement
  ) {
    row.focus();
    for (let step = 0; step < 8 && document.activeElement !== target; step++) {
      await user.keyboard("{ArrowRight}");
    }
    expect(target).toHaveFocus();
  }

  it.each(["{Enter}", " "])(
    "%s on the card's Item Menu button opens the menu, never the Note",
    async (key) => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      const onDelete = vi.fn();
      render(
        <GridList aria-label="Notes" selectionMode="none">
          <NoteCard
            note={buildNote({})}
            onClick={onClick}
            actions={[{ id: "delete", label: "Delete", onAction: onDelete }]}
          />
        </GridList>
      );
      const row = screen.getByRole("row");
      const menuButton = screen.getByRole("button", { name: "common.moreActionsFor" });
      await arrowTo(user, row, menuButton);
      await user.keyboard(key);
      await screen.findByRole("menu");
      expect(onClick).not.toHaveBeenCalled();
    }
  );
});
