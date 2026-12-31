import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pencil } from "lucide-react";
import { BooksTable } from "@/components/project/BooksTable";
import { CanvasTable } from "@/components/canvas/CanvasTable";
import { NotesTable } from "@/components/notes/NotesTable";
import { PresentationsTable } from "@/components/presentations/PresentationsTable";
import type { Book } from "@/features/books/types";
import type { Canvas } from "@/features/canvas/types";
import type { Note } from "@/features/notes";
import type { PresentationSummary } from "@/features/presentations/write";
import { useDataTableViewStore } from "@/features/data-table";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

const STRINGS: Record<string, string> = {
  "common.draft": "Draft",
  "gallery.narrow.words_one": "{{formatted}} word",
  "gallery.narrow.words_other": "{{formatted}} words",
  "canvas.nodeCount_one": "{{count}} node",
  "canvas.nodeCount_other": "{{count}} nodes",
  "presentations.slideCount_one": "{{count}} Slide",
  "presentations.slideCount_other": "{{count}} Slides",
  "notes.untitled": "Untitled",
  "canvas.untitled": "Untitled",
  "presentations.untitled": "Untitled",
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      const count = typeof params?.count === "number" ? params.count : undefined;
      const suffix = count === 1 ? "_one" : "_other";
      const template = STRINGS[`${key}${suffix}`] ?? STRINGS[key] ?? key;
      return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params?.[name] ?? ""));
    },
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("@/hooks/usePluginItemMenuActions", () => ({
  usePluginItemMenuActions: () => () => [],
}));

vi.mock("@/components/presentations/SlideImage", () => ({
  SlideImage: () => null,
}));

let width = 800;
let observers: Array<() => void> = [];
let restoreVirtualizer = () => {};
let restoreWidth = () => {};
let restoreObserver = () => {};

function resizeTo(next: number) {
  width = next;
  for (const notify of observers) notify();
}

beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: 64, height: 440, width: 800 });
  const savedWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => width,
  });
  restoreWidth = () => {
    if (savedWidth) Object.defineProperty(HTMLElement.prototype, "clientWidth", savedWidth);
    else Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  };
  const savedObserver = globalThis.ResizeObserver;
  class MockResizeObserver {
    private readonly callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }
    observe() {
      observers.push(() => this.callback([], this as unknown as ResizeObserver));
    }
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  restoreObserver = () => {
    globalThis.ResizeObserver = savedObserver;
  };
});
afterAll(() => {
  restoreVirtualizer();
  restoreWidth();
  restoreObserver();
});
beforeEach(() => {
  width = 800;
  observers = [];
  useDataTableViewStore.setState({ views: {} });
});

const BOOK: Book = {
  id: "b1",
  title: "The Long Road",
  authorName: "Ada Writer",
  language: "en",
  wordCount: 1200,
  status: "draft",
  createdAt: new Date(2001, 2, 4),
  updatedAt: new Date(2001, 2, 4),
  contentUpdatedAt: new Date(2001, 2, 4),
};

const NOTE: Note = {
  id: "n1",
  bookId: null,
  title: "Idea",
  content: "<p>Body text</p>",
  language: "en",
  tags: [],
  pinned: false,
  order: 0,
  wordCount: 2,
  collapsedHeadings: [],
  createdAt: 1,
  updatedAt: 1,
  contentUpdatedAt: 1,
};

const CANVAS: Canvas = {
  id: "c1",
  title: "Map",
  doc: {
    schemaVersion: 1,
    nodes: [],
    edges: [],
    strokes: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  },
  pinned: false,
  order: 0,
  createdAt: 1,
  updatedAt: 1,
  contentUpdatedAt: 1,
  sizeBytes: 2048,
};

const PRESENTATION: PresentationSummary = {
  id: "p1",
  title: "Pitch",
  bookId: "b1",
  pinned: false,
  order: 0,
  createdAt: 1,
  updatedAt: 1,
  cover: null,
  slideCount: 3,
};

const noop = () => {};

describe("Books narrow second line", () => {
  it("shows status and words under the title at narrow width, and the author only when wide", async () => {
    render(
      <BooksTable
        books={[BOOK]}
        sort="date-desc"
        onSortChange={noop}
        onOpen={noop}
        onStatusChange={noop}
      />
    );
    await screen.findByRole("grid");
    expect(screen.getByText("Ada Writer")).toBeInTheDocument();
    resizeTo(600);
    await screen.findByText("Draft · 1,200 words");
    expect(screen.queryByText("Ada Writer")).not.toBeInTheDocument();
  });

  it("shows the last edit as a short date at narrow width with the full date as its title", async () => {
    resizeTo(600);
    render(
      <BooksTable
        books={[BOOK]}
        sort="date-desc"
        onSortChange={noop}
        onOpen={noop}
        onStatusChange={noop}
      />
    );
    const short = await screen.findByText("Mar 2001");
    expect(short).toHaveAttribute("title", expect.stringContaining("2001"));
  });
});

describe("Notes narrow second line", () => {
  it("shows the preview under the title when the Note has content", async () => {
    resizeTo(600);
    render(
      <NotesTable
        notes={[NOTE]}
        bookTitleById={new Map()}
        sort="date-desc"
        onSortChange={noop}
        onOpen={noop}
        noteActions={() => []}
      />
    );
    await screen.findByText("Body text");
    expect(screen.getByText("Idea")).toBeInTheDocument();
  });
});

describe("Canvas narrow second line", () => {
  it("shows node count and size under the title at narrow width", async () => {
    resizeTo(600);
    render(
      <CanvasTable
        canvases={[CANVAS]}
        sort="date-desc"
        onSortChange={noop}
        onOpen={noop}
        onRename={noop}
        canvasActions={() => []}
      />
    );
    await screen.findByText(/^0 nodes · /);
  });
});

describe("Presentations narrow second line", () => {
  it("shows slide count and Book title under the title", async () => {
    resizeTo(600);
    render(
      <PresentationsTable
        presentations={[PRESENTATION]}
        books={[{ id: "b1", title: "The Long Road" }]}
        sort="date-desc"
        onSortChange={noop}
        onOpen={noop}
        onAttach={noop}
        presentationActions={() => []}
      />
    );
    await screen.findByText("3 Slides · The Long Road");
  });

  it("shows only the slide count when no Book is attached", async () => {
    resizeTo(600);
    render(
      <PresentationsTable
        presentations={[{ ...PRESENTATION, bookId: null, slideCount: 1 }]}
        books={[{ id: "b1", title: "The Long Road" }]}
        sort="date-desc"
        onSortChange={noop}
        onOpen={noop}
        onAttach={noop}
        presentationActions={() => []}
      />
    );
    await screen.findByText("1 Slide");
    expect(screen.queryByText(/The Long Road/)).not.toBeInTheDocument();
  });
});

describe("narrow switch on live width", () => {
  it("swaps the Book second line in when the width drops below 700px", async () => {
    render(
      <BooksTable
        books={[BOOK]}
        sort="date-desc"
        onSortChange={noop}
        onOpen={noop}
        onStatusChange={noop}
      />
    );
    await screen.findByRole("grid");
    expect(screen.queryByText("Draft · 1,200 words")).not.toBeInTheDocument();
    resizeTo(600);
    await waitFor(() => expect(screen.getByText("Draft · 1,200 words")).toBeInTheDocument());
  });
});

describe("Canvas rename at narrow width", () => {
  it("renames in the title cell and Enter saves", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    resizeTo(600);
    render(
      <CanvasTable
        canvases={[CANVAS]}
        sort="date-desc"
        onSortChange={noop}
        onOpen={noop}
        onRename={onRename}
        canvasActions={(_, startRename) => [
          { id: "rename", label: "Rename", icon: Pencil, onAction: startRename },
        ]}
      />
    );
    const row = (await screen.findByText(CANVAS.title)).closest('[role="row"]');
    row?.querySelector<HTMLElement>('[role="gridcell"]:last-child')?.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menuitem", { name: "Rename" });
    await user.keyboard("{Enter}");
    const input = await screen.findByRole("textbox", { name: "canvas.renameCanvas" });
    await waitFor(() => expect(input).toHaveFocus());
    await user.clear(input);
    await user.type(input, "Reef{Enter}");
    expect(onRename).toHaveBeenCalledWith(CANVAS.id, "Reef");
  });
});
