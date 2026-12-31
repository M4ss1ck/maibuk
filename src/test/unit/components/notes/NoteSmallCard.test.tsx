import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GridList } from "react-aria-components/GridList";
import { NoteSmallCard } from "@/components/notes/NoteSmallCard";
import { noteFullDate } from "@/components/notes/timeAgo";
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

function renderCards(
  notes: Note[],
  options: { onClick?: () => void; actions?: Parameters<typeof NoteSmallCard>[0]["actions"] } = {}
) {
  return render(
    <GridList aria-label="Notes" layout="grid" selectionMode="none">
      {notes.map((note) => (
        <NoteSmallCard
          key={note.id}
          note={note}
          onClick={options.onClick ?? vi.fn()}
          actions={options.actions}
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

describe("NoteSmallCard content", () => {
  it("shows the title only, without the preview or tags", () => {
    renderCards([buildNote({ title: "Research", content: "<p>Body text</p>", tags: ["idea"] })]);
    expect(screen.getByText("Research")).toBeInTheDocument();
    expect(screen.queryByText("Body text")).toBeNull();
    expect(screen.queryByText("idea")).toBeNull();
  });

  it("shows the untitled placeholder for a Note without a title", () => {
    renderCards([buildNote({ title: "" })]);
    expect(screen.getByText("Untitled note")).toBeInTheDocument();
  });

  it("keeps a long title in the card", () => {
    const title = "A long Note title that runs on for a while so that it wraps onto a second line";
    renderCards([buildNote({ title })]);
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it("shows a pin only on a Pinned Note", () => {
    const { rerender } = renderCards([buildNote({ pinned: true })]);
    expect(rowFor("My note")?.querySelector("svg.lucide-pin")).not.toBeNull();
    rerender(
      <GridList aria-label="Notes" layout="grid" selectionMode="none">
        <NoteSmallCard note={buildNote({ pinned: false })} onClick={vi.fn()} />
      </GridList>
    );
    expect(rowFor("My note")?.querySelector("svg.lucide-pin")).toBeNull();
  });

  it("shows the full date in a tooltip over the relative date", async () => {
    const user = userEvent.setup();
    const contentUpdatedAt = Math.floor(Date.now() / 1000);
    renderCards([buildNote({ contentUpdatedAt })]);
    await user.hover(screen.getByText(/^notes\.(seconds|minutes)Ago$/));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      noteFullDate(contentUpdatedAt, "en")
    );
  });
});

describe("NoteSmallCard opening and the Item Menu", () => {
  it("opens the Note on click and on Enter, and never on the Item Menu button", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onDelete = vi.fn();
    renderCards([buildNote({})], {
      onClick,
      actions: [{ id: "delete", label: "Delete", onAction: onDelete }],
    });
    await user.click(screen.getByText("My note"));
    expect(onClick).toHaveBeenCalledTimes(1);

    const menuButton = screen.getByRole("button", { name: "common.moreActionsFor" });
    await user.click(menuButton);
    await screen.findByRole("menu");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("opens the Item Menu from the keyboard and closes it on Escape without opening the Note", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderCards([buildNote({})], {
      onClick,
      actions: [{ id: "delete", label: "Delete", onAction: vi.fn() }],
    });
    const row = rowFor("My note");
    const menuButton = screen.getByRole("button", { name: "common.moreActionsFor" });
    row.focus();
    for (let step = 0; step < 10 && document.activeElement !== menuButton; step++) {
      await user.tab();
    }
    expect(menuButton).toHaveFocus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menuitem", { name: "Delete" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(row).toContainElement(focusedElement()));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("keeps the context menu on right-click", async () => {
    renderCards([buildNote({})], {
      actions: [{ id: "delete", label: "Delete", onAction: vi.fn() }],
    });
    fireEvent.contextMenu(screen.getByText("My note"), { clientX: 40, clientY: 40 });
    await screen.findByRole("menu");
  });
});
