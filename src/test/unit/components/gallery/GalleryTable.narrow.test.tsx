import { useState } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fitWideColumns, GalleryTable } from "@/components/gallery/GalleryTable";
import type { ItemAction } from "@/components/ui";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import { useDataTableViewStore } from "@/features/data-table";
import type { GallerySort } from "@/features/gallery";
import { installPointerEvent, touchLongPress } from "@/test/support/pointer-events";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const LABEL = "Books";
const WIDE = 800;
const NARROW = 600;

let width = WIDE;
let observers: Array<() => void> = [];
let restoreVirtualizer = () => {};
let restoreClientWidth = () => {};
let restoreResizeObserver = () => {};

function installWidthMocks() {
  const savedWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => width,
  });
  restoreClientWidth = () => {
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
  restoreResizeObserver = () => {
    globalThis.ResizeObserver = savedObserver;
  };
}

function resizeTo(next: number) {
  width = next;
  act(() => {
    for (const notify of observers) notify();
  });
}

beforeAll(() => {
  installPointerEvent();
  restoreVirtualizer = mockVirtualizer({ rowHeight: 64, height: 440, width: WIDE });
  installWidthMocks();
});
afterAll(() => {
  restoreVirtualizer();
  restoreClientWidth();
  restoreResizeObserver();
});
beforeEach(() => {
  width = WIDE;
  observers = [];
  useDataTableViewStore.setState({ views: {} });
});
afterEach(() => {
  vi.useRealTimers();
});

interface Row {
  id: string;
  title: string;
  words: number;
  line: string;
}

const ROWS: Row[] = [
  { id: "a", title: "Alpha", words: 10, line: "Draft · 10 words" },
  { id: "b", title: "Bravo", words: 30, line: "Complete · 30 words" },
];

const COLUMNS: DataTableColumnDef<Row>[] = [
  { id: "title", kind: "text", header: "Title", value: (row) => row.title, width: 70, rich: true },
  {
    id: "words",
    kind: "number",
    header: "Words",
    value: (row) => row.words,
    width: 30,
    align: "end",
  },
];

const NARROW_COLUMNS: DataTableColumnDef<Row>[] = [
  {
    id: "title",
    kind: "text",
    header: "Title",
    value: (row) => row.title,
    rich: true,
    cell: (row) => (
      <div>
        <div>{row.title}</div>
        <div>{row.line}</div>
      </div>
    ),
  },
  {
    id: "date",
    kind: "date",
    header: "Date",
    value: (row) => row.words,
    width: 84,
    align: "end",
    cell: () => <span>Dec 29</span>,
  },
];

const SORTS = ["title-asc", "title-desc"] as const;

function rowActionsFor(): ItemAction[] {
  return [{ id: "rename", label: "Rename", onAction: () => {} }];
}

interface HarnessProps {
  withActions?: boolean;
}

function Harness({ withActions = false }: HarnessProps) {
  const [sort, setSort] = useState<GallerySort>("title-asc");
  return (
    <GalleryTable
      tableId="test.gallery-narrow"
      label={LABEL}
      columns={COLUMNS}
      narrowColumns={NARROW_COLUMNS}
      rows={ROWS}
      getRowId={(row) => row.id}
      rowHeight={44}
      sort={sort}
      sorts={SORTS}
      onSortChange={setSort}
      onOpen={() => {}}
      rowActions={withActions ? () => rowActionsFor() : undefined}
      rowActionsLabel={(row) => `More actions for ${row.title}`}
      actionsColumn={withActions}
    />
  );
}

async function tabIntoGrid(user: ReturnType<typeof userEvent.setup>): Promise<Element> {
  const grid = await screen.findByRole("grid", { name: LABEL });
  for (let step = 0; step < 10; step += 1) {
    await user.tab();
    if (grid.contains(document.activeElement)) return document.activeElement as Element;
  }
  throw new Error("Tab never reached the grid");
}

describe("GalleryTable narrow layout", () => {
  it("shows the wide columns at 800px and the narrow columns below 700px", async () => {
    render(<Harness />);
    await screen.findByRole("grid", { name: LABEL });
    await waitFor(() =>
      expect(screen.getByRole("columnheader", { name: "Words" })).toBeInTheDocument()
    );
    resizeTo(NARROW);
    await waitFor(() =>
      expect(screen.queryByRole("columnheader", { name: "Words" })).not.toBeInTheDocument()
    );
    expect(screen.getByRole("columnheader", { name: "Date" })).toBeInTheDocument();
  });

  it("counts the Gallery's own width, without the 24px the table reaches out past it", async () => {
    render(<Harness />);
    await screen.findByRole("grid", { name: LABEL });
    resizeTo(724);
    await waitFor(() =>
      expect(screen.getByRole("columnheader", { name: "Words" })).toBeInTheDocument()
    );
    resizeTo(723);
    await waitFor(() =>
      expect(screen.queryByRole("columnheader", { name: "Words" })).not.toBeInTheDocument()
    );
  });

  it("puts the second line under the title only at narrow width", async () => {
    render(<Harness />);
    await screen.findByRole("grid", { name: LABEL });
    expect(screen.queryByText("Draft · 10 words")).not.toBeInTheDocument();
    resizeTo(NARROW);
    await screen.findByText("Draft · 10 words");
  });

  it("keeps the narrow header out of the Tab order", async () => {
    const user = userEvent.setup();
    resizeTo(NARROW);
    render(<Harness />);
    const focused = await tabIntoGrid(user);
    expect(focused.closest('[role="columnheader"]')).toBeNull();
    expect(focused.closest('[role="row"][data-row-id="a"]')).not.toBeNull();
  });

  it("keeps the focused row focused when the Gallery crosses 700px", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const focused = await tabIntoGrid(user);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement?.closest('[role="row"][data-row-id="b"]')).not.toBeNull();
    expect(focused).toBeInTheDocument();
    resizeTo(NARROW);
    await waitFor(() =>
      expect(document.activeElement?.closest('[role="row"][data-row-id="b"]')).not.toBeNull()
    );
  });

  it("opens the row menu from the ⋯ cell at narrow width", async () => {
    const user = userEvent.setup();
    resizeTo(NARROW);
    render(<Harness withActions />);
    const grid = await screen.findByRole("grid", { name: LABEL });
    await tabIntoGrid(user);
    await user.keyboard("{ArrowRight>2/}");
    const more = within(grid).getByRole("button", { name: "More actions for Alpha" });
    await waitFor(() => expect(more.closest('[role="gridcell"]')).toHaveFocus());
    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu", { name: "More actions for Alpha" });
    expect(within(menu).getByRole("menuitem", { name: "Rename" })).toBeInTheDocument();
  });

  it("opens the row menu from a long press at narrow width", async () => {
    resizeTo(NARROW);
    render(<Harness withActions />);
    const grid = await screen.findByRole("grid", { name: LABEL });
    const cell = within(grid).getByText("Alpha");
    vi.useFakeTimers();
    touchLongPress(cell);
    expect(screen.getByRole("menu", { name: "More actions for Alpha" })).toBeInTheDocument();
  });
});

describe("fitWideColumns", () => {
  const columns: DataTableColumnDef<Row>[] = [
    { id: "title", kind: "text", header: "Title", value: (row) => row.title, width: 60 },
    { id: "status", kind: "text", header: "Status", value: (row) => row.title, width: 15 },
    { id: "date", kind: "date", header: "Date", value: (row) => row.words, width: 25 },
  ];
  const widths = (measured: number) =>
    fitWideColumns(columns, measured, { status: 160 }).map((column) => column.width);

  it("gives a short column its minimum and takes the difference from the title", () => {
    expect(widths(800)).toEqual([55, 20, 25]);
  });

  it("keeps the designed percentages when there is room", () => {
    expect(widths(1120)).toEqual([60, 15, 25]);
  });
});
