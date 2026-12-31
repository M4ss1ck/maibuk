import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import { DEFAULT_CANVAS_FILTERS } from "@/features/settings/types";
import {
  mockScrollEventOnScrollTopWrite,
  mockVirtualizer,
} from "@/test/support/virtualizer-layout";

let restoreVirtualizer: () => void = () => {};
let restoreScroll: () => void = () => {};
let restoreElementScrollTo: () => void = () => {};
let restoreScrollHeight: () => void = () => {};

function mockTableScrollHeight(): () => void {
  const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLElement) {
      const rowgroup = this.querySelector<HTMLElement>('[role="rowgroup"]');
      if (!rowgroup) return 0;
      const height = Number.parseFloat(rowgroup.style.height);
      return Number.isFinite(height) ? height + 44 : 0;
    },
  });
  return () => {
    if (saved) Object.defineProperty(HTMLElement.prototype, "scrollHeight", saved);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
  };
}

function mockElementScrollTo(): () => void {
  const saved = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTo");
  Object.defineProperty(Element.prototype, "scrollTo", {
    configurable: true,
    writable: true,
    value(this: HTMLElement, first?: ScrollToOptions | number, second?: number) {
      const top = typeof first === "number" ? (second ?? 0) : (first?.top ?? 0);
      this.scrollTop = top;
    },
  });
  return () => {
    if (saved) Object.defineProperty(Element.prototype, "scrollTo", saved);
    else Reflect.deleteProperty(Element.prototype, "scrollTo");
  };
}

beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: 44, height: 440, width: 900 });
  restoreScroll = mockScrollEventOnScrollTopWrite();
  restoreElementScrollTo = mockElementScrollTo();
  restoreScrollHeight = mockTableScrollHeight();
});
afterAll(() => {
  restoreScrollHeight();
  restoreElementScrollTo();
  restoreScroll();
  restoreVirtualizer();
});

vi.mock("@/lib/platform", () => ({
  IS_ANDROID: false,
  IS_TAURI: false,
  IS_DESKTOP: false,
  IS_WEB: true,
  getOS: vi.fn(),
  setLaunchOnStartup: vi.fn(),
}));

const { mockNavigate, canvasState } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  canvasState: {
    canvases: [] as Array<Record<string, unknown>>,
    loadCanvases: vi.fn(() => Promise.resolve()),
    createCanvas: vi.fn(() => Promise.resolve({ id: "new" })),
    deleteCanvas: vi.fn((id: string) => {
      canvasState.canvases = canvasState.canvases.filter((item) => item.id !== id);
      return Promise.resolve();
    }),
    renameCanvas: vi.fn(() => Promise.resolve()),
    updateCanvas: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { title?: string; sort?: string; count?: number }) => {
      if (options?.title !== undefined) return `${key}:${options.title}`;
      if (options?.sort !== undefined) return `${key}:${options.sort}`;
      return key;
    },
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }));

vi.mock("@/features/canvas/store", () => ({
  useCanvasStore: (selector: (s: typeof canvasState) => unknown) => selector(canvasState),
}));

const { CanvasGallery } = await import("@/pages/CanvasGallery");
const { useSettingsStore } = await import("@/features/settings/store");

const canvas = (id: string, title: string, nodes = 0, pinned = false) => ({
  id,
  title,
  pinned,
  order: Number(id.replace(/\D/g, "")),
  doc: {
    nodes: Array.from({ length: nodes }, (_, index) => ({
      id: `${id}-${index}`,
      kind: "text",
      html: "<p>Text</p>",
    })),
    edges: [],
  },
  sizeBytes: 2048,
  updatedAt: 1,
  contentUpdatedAt: 1_700_000_000 - Number(id.replace(/\D/g, "")),
});

function rowFor(id: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(`[role="row"][data-row-id="${id}"]`);
  if (row === null) throw new Error(`No table row for ${id}`);
  return row;
}

function cellOf(id: string): HTMLElement {
  const cell = within(rowFor(id)).getAllByRole("gridcell")[0];
  if (cell === undefined) throw new Error(`No cell for ${id}`);
  return cell;
}

function actionsCellOf(title: string): HTMLElement {
  const more = screen.getByRole("button", { name: `common.moreActionsFor:${title}` });
  const cell = more.closest<HTMLElement>('[role="gridcell"]');
  if (cell === null) throw new Error(`No actions cell for ${title}`);
  return cell;
}

async function renderList() {
  render(<CanvasGallery />);
  return screen.findByRole("grid", { name: "canvas.collectionLabel" });
}

async function chooseFromItemMenu(
  user: ReturnType<typeof userEvent.setup>,
  title: string,
  itemName: string
) {
  const cell = actionsCellOf(title);
  cell.focus();
  await user.keyboard("{Enter}");
  const item = await screen.findByRole("menuitem", { name: itemName });
  while (document.activeElement !== item) await user.keyboard("{ArrowDown}");
  await user.keyboard("{Enter}");
}

describe("Canvas gallery in the List layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    canvasState.canvases = [canvas("c1", "Alpha", 3, true), canvas("c2", "Beta", 1)];
    useSettingsStore.setState({
      galleryLayouts: { books: "cards", notes: "cards", canvas: "list", presentations: "cards" },
      canvasSort: "date-desc",
      canvasSearch: "",
      canvasFilters: DEFAULT_CANVAS_FILTERS,
    });
  });

  it("draws the Canvases as a table and never as cards", async () => {
    await renderList();
    expect(document.querySelector('[role="row"][data-key]')).toBeNull();
    expect(rowFor("c1")).toBeTruthy();
  });

  it("shows the untitled title, zero nodes and the size of each Canvas", async () => {
    canvasState.canvases = [canvas("c1", "", 0), canvas("c2", "Beta", 12)];
    await renderList();
    const untitledCells = within(rowFor("c1")).getAllByRole("gridcell");
    expect(untitledCells[0]).toHaveTextContent("canvas.untitled");
    expect(untitledCells[1]).toHaveTextContent(/^0$/);
    expect(untitledCells[2]).toHaveTextContent(/^0$/);
    const beta = within(rowFor("c2")).getAllByRole("gridcell");
    expect(beta[1]).toHaveTextContent(/^12$/);
    expect(beta[3]).toHaveTextContent("2 kB");
  });

  it("Enter on a row opens that Canvas", async () => {
    const user = userEvent.setup();
    await renderList();
    cellOf("c2").focus();
    await user.keyboard("{Enter}");
    expect(mockNavigate).toHaveBeenCalledWith("/canvas/c2");
  });

  it("a row click opens that Canvas", async () => {
    const user = userEvent.setup();
    await renderList();
    await user.click(within(rowFor("c2")).getByText("Beta"));
    expect(mockNavigate).toHaveBeenCalledWith("/canvas/c2");
  });

  it("a Sort on the Nodes header toggles both ways and the Sort state agrees", async () => {
    const user = userEvent.setup();
    await renderList();
    const header = screen.getByRole("columnheader", { name: "canvas.columns.nodes" });
    header.focus();
    await user.keyboard("{Enter}");
    expect(useSettingsStore.getState().canvasSort).toBe("nodes-desc");
    expect(header).toHaveAttribute("aria-sort", "descending");
    await user.keyboard("{Enter}");
    expect(useSettingsStore.getState().canvasSort).toBe("nodes-asc");
    expect(header).toHaveAttribute("aria-sort", "ascending");
  });

  it("the Item Menu offers Export, Pin, Rename and Delete in that order", async () => {
    const user = userEvent.setup();
    await renderList();
    actionsCellOf("Alpha").focus();
    await user.keyboard("{Enter}");
    const names = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(names).toEqual([
      "canvas.exportCanvas",
      "canvas.unpinCanvas",
      "canvas.renameCanvas",
      "canvas.deleteCanvas",
    ]);
  });

  it("right-click on a row opens its Item Menu", async () => {
    await renderList();
    fireEvent.contextMenu(within(rowFor("c2")).getByText("Beta"));
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it("pins a Canvas from the Item Menu", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Beta", "canvas.pinCanvas");
    expect(canvasState.updateCanvas).toHaveBeenCalledWith("c2", { pinned: true });
  });

  it("renames in the title cell: Enter saves and focus returns to the row", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Beta", "canvas.renameCanvas");
    const input = await screen.findByRole("textbox", { name: "canvas.renameCanvas" });
    await waitFor(() => expect(input).toHaveFocus());
    await user.clear(input);
    await user.type(input, "Gamma{Enter}");
    expect(canvasState.renameCanvas).toHaveBeenCalledWith("c2", "Gamma");
    expect(screen.queryByRole("textbox", { name: "canvas.renameCanvas" })).toBeNull();
    await waitFor(() => expect(rowFor("c2").contains(document.activeElement)).toBe(true));
  });

  it("renaming does not move the cells or open the Canvas", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Beta", "canvas.renameCanvas");
    const input = await screen.findByRole("textbox", { name: "canvas.renameCanvas" });
    await user.keyboard("{ArrowRight}{ArrowDown}");
    expect(input).toHaveFocus();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("Escape cancels a rename and returns focus to the row", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Beta", "canvas.renameCanvas");
    const input = await screen.findByRole("textbox", { name: "canvas.renameCanvas" });
    await user.type(input, "X{Escape}");
    expect(canvasState.renameCanvas).not.toHaveBeenCalled();
    await waitFor(() => expect(rowFor("c2").contains(document.activeElement)).toBe(true));
  });

  it("a rename that moves the row under a title Sort keeps focus on that row", async () => {
    const user = userEvent.setup();
    canvasState.canvases = [canvas("c1", "Alpha", 3), canvas("c2", "Beta", 1)];
    useSettingsStore.setState({ canvasSort: "title-asc" });
    const view = render(<CanvasGallery />);
    await screen.findByRole("grid", { name: "canvas.collectionLabel" });
    await chooseFromItemMenu(user, "Beta", "canvas.renameCanvas");
    const input = await screen.findByRole("textbox", { name: "canvas.renameCanvas" });
    await user.clear(input);
    await user.type(input, "Aardvark{Enter}");
    canvasState.canvases = [canvas("c1", "Alpha", 3), canvas("c2", "Aardvark", 1)];
    view.rerender(<CanvasGallery />);
    await waitFor(() => expect(rowFor("c2").contains(document.activeElement)).toBe(true));
    expect(
      rowFor("c2").compareDocumentPosition(rowFor("c1")) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("the pin Command acts on the focused row's Canvas only", async () => {
    const user = userEvent.setup();
    useShortcutSettingsStore.getState().setCommandShortcuts("canvasItem.togglePinned", [["F7"]]);
    await renderList();
    cellOf("c2").focus();
    await user.keyboard("{F7}");
    await waitFor(() =>
      expect(canvasState.updateCanvas).toHaveBeenCalledWith("c2", { pinned: true })
    );
    expect(canvasState.updateCanvas).toHaveBeenCalledTimes(1);
  });

  it("deleting by keyboard asks first and moves focus to the next row", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Alpha", "canvas.deleteCanvas");
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "canvas.deleteCanvas" }));
    await waitFor(() => expect(canvasState.deleteCanvas).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(cellOf("c2")).toHaveFocus());
  });

  it("deleting the last Canvas moves focus to New canvas", async () => {
    const user = userEvent.setup();
    canvasState.canvases = [canvas("only", "Only")];
    await renderList();
    await chooseFromItemMenu(user, "Only", "canvas.deleteCanvas");
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "canvas.deleteCanvas" }));
    await waitFor(() => expect(canvasState.deleteCanvas).toHaveBeenCalledWith("only"));
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "canvas.newCanvas" })[0]).toHaveFocus()
    );
  });

  it("cancelling a delete with Escape returns focus to the row", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Alpha", "canvas.deleteCanvas");
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(rowFor("c1").contains(document.activeElement)).toBe(true));
    expect(canvasState.deleteCanvas).not.toHaveBeenCalled();
  });

  it("keeps focus on the same Canvas when the layout changes to cards and back", async () => {
    await renderList();
    cellOf("c2").focus();
    useSettingsStore.getState().setGalleryLayout("canvas", "cards");
    await waitFor(() => expect(document.querySelector('[data-key="c2"]')).toHaveFocus());
    useSettingsStore.getState().setGalleryLayout("canvas", "list");
    await waitFor(() => expect(rowFor("c2").contains(document.activeElement)).toBe(true));
  });
});

describe("Canvas gallery in the small layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    canvasState.canvases = [canvas("c1", "Alpha", 3, true), canvas("c2", "Beta", 1)];
    useSettingsStore.setState({
      galleryLayouts: { books: "cards", notes: "cards", canvas: "small", presentations: "cards" },
      canvasSort: "date-desc",
      canvasSearch: "",
      canvasFilters: DEFAULT_CANVAS_FILTERS,
    });
  });

  it("draws each Canvas as a small card with its node count and no table", async () => {
    render(<CanvasGallery />);
    await screen.findByRole("grid", { name: "canvas.collectionLabel" });
    expect(document.querySelector('[data-gallery-layout="small"]')).not.toBeNull();
    expect(screen.queryByRole("columnheader")).toBeNull();
    expect(screen.getByText("Alpha")).toBeInTheDocument();
  });

  it("Enter on a small card opens that Canvas", async () => {
    const user = userEvent.setup();
    render(<CanvasGallery />);
    await screen.findByRole("grid", { name: "canvas.collectionLabel" });
    document.querySelector<HTMLElement>('[data-key="c2"]')?.focus();
    await user.keyboard("{Enter}");
    expect(mockNavigate).toHaveBeenCalledWith("/canvas/c2");
  });

  it("keeps focus on the same Canvas when the layout changes to cards and back", async () => {
    render(<CanvasGallery />);
    await screen.findByRole("grid", { name: "canvas.collectionLabel" });
    document.querySelector<HTMLElement>('[data-key="c2"]')?.focus();
    useSettingsStore.getState().setGalleryLayout("canvas", "cards");
    await waitFor(() => expect(document.querySelector('[data-key="c2"]')).toHaveFocus());
    useSettingsStore.getState().setGalleryLayout("canvas", "small");
    await waitFor(() => expect(document.querySelector('[data-key="c2"]')).toHaveFocus());
  });

  it("going from Cards to Small cards and back redraws every Canvas", async () => {
    useSettingsStore.getState().setGalleryLayout("canvas", "cards");
    render(<CanvasGallery />);
    expect(
      (await screen.findAllByRole("button", { name: "canvas.renameCanvas" })).length
    ).toBeGreaterThan(1);
    act(() => useSettingsStore.getState().setGalleryLayout("canvas", "small"));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "canvas.renameCanvas" })).toBeNull()
    );
    act(() => useSettingsStore.getState().setGalleryLayout("canvas", "cards"));
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "canvas.renameCanvas" }).length).toBeGreaterThan(
        1
      )
    );
  });

  it("deleting from a small card asks first and moves focus to the next card", async () => {
    const user = userEvent.setup();
    render(<CanvasGallery />);
    await screen.findByRole("grid", { name: "canvas.collectionLabel" });
    const card = document.querySelector<HTMLElement>('[data-key="c1"]');
    if (card === null) throw new Error("Missing card");
    act(() => card.focus());
    const more = within(card).getByRole("button", { name: /^common\.moreActionsFor/ });
    for (let step = 0; step < 4 && document.activeElement !== more; step++) await user.tab();
    expect(more).toHaveFocus();
    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu");
    const remove = within(menu).getByRole("menuitem", { name: "canvas.deleteCanvas" });
    for (let step = 0; step < 8 && document.activeElement !== remove; step++) {
      await user.keyboard("{ArrowDown}");
    }
    expect(remove).toHaveFocus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "canvas.deleteCanvas" }));
    await waitFor(() => expect(canvasState.deleteCanvas).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(document.querySelector('[data-key="c2"]')).toHaveFocus());
  });
});
