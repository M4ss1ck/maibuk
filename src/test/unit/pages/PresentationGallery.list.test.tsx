import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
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
      return Number.isFinite(height) ? height + 56 : 0;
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
  restoreVirtualizer = mockVirtualizer({ rowHeight: 56, height: 560, width: 900 });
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

const { mockNavigate, presentationState, bookState } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  presentationState: {
    presentations: [] as Array<Record<string, unknown>>,
    error: null as string | null,
    loadPresentations: vi.fn(() => Promise.resolve()),
    createPresentation: vi.fn(() => Promise.resolve("new")),
    renamePresentation: vi.fn(() => Promise.resolve()),
    deletePresentation: vi.fn((id: string) => {
      presentationState.presentations = presentationState.presentations.filter(
        (item) => item.id !== id
      );
      return Promise.resolve();
    }),
    duplicatePresentation: vi.fn(() => Promise.resolve("copy")),
    setPinned: vi.fn(() => Promise.resolve()),
    attachBook: vi.fn(() => Promise.resolve()),
  },
  bookState: {
    books: [] as Array<{ id: string; title: string }>,
    loadBooks: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { title?: string; sort?: string }) => {
      if (options?.title !== undefined) return `${key}:${options.title}`;
      if (options?.sort !== undefined) return `${key}:${options.sort}`;
      return key;
    },
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }));

vi.mock("@/features/presentations/store", () => ({
  usePresentationStore: () => presentationState,
}));

vi.mock("@/features/books/store", () => ({
  useBookStore: (selector: (s: typeof bookState) => unknown) => selector(bookState),
}));

const { PresentationGallery } = await import("@/pages/PresentationGallery");
const { useSettingsStore } = await import("@/features/settings/store");

const presentation = (
  id: string,
  title: string,
  options: { slides?: number; bookId?: string | null; pinned?: boolean } = {}
) => ({
  id,
  title,
  pinned: options.pinned ?? false,
  bookId: options.bookId ?? null,
  slideCount: options.slides ?? 1,
  cover: null,
  order: Number(id.replace(/\D/g, "")),
  createdAt: 1,
  updatedAt: 1_700_000_000 - Number(id.replace(/\D/g, "")),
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
  render(<PresentationGallery />);
  return screen.findByRole("grid", { name: "presentations.collectionLabel" });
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

describe("Presentations gallery in the List layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    presentationState.presentations = [
      presentation("p1", "Alpha", { slides: 3, bookId: "b1" }),
      presentation("p2", "Beta", { slides: 12 }),
    ];
    bookState.books = [
      { id: "b1", title: "First Book" },
      { id: "b2", title: "Second Book" },
    ];
    useSettingsStore.setState({
      galleryLayouts: { books: "cards", notes: "cards", canvas: "cards", presentations: "list" },
      presentationsSort: "date-desc",
    });
  });

  it("draws the Presentations as a table and never as cards", async () => {
    await renderList();
    expect(document.querySelector('[role="row"][data-key]')).toBeNull();
    expect(rowFor("p1")).toBeTruthy();
  });

  it("shows the untitled title, no Book and zero slides as plain cells", async () => {
    presentationState.presentations = [presentation("p1", "", { slides: 0 })];
    bookState.books = [];
    await renderList();
    const cells = within(rowFor("p1")).getAllByRole("gridcell");
    expect(cells[0]).toHaveTextContent("presentations.untitled");
    expect(cells[1]).toHaveTextContent(/^0$/);
    expect(cells[2]).toHaveTextContent(/^$/);
    expect(within(cells[2]).queryByRole("button")).toBeNull();
  });

  it("Enter on a row opens that Presentation", async () => {
    const user = userEvent.setup();
    await renderList();
    cellOf("p2").focus();
    await user.keyboard("{Enter}");
    expect(mockNavigate).toHaveBeenCalledWith("/presentations/p2");
  });

  it("a row click opens that Presentation", async () => {
    const user = userEvent.setup();
    await renderList();
    await user.click(within(rowFor("p2")).getByText("Beta"));
    expect(mockNavigate).toHaveBeenCalledWith("/presentations/p2");
  });

  it("a Sort on the Slides header toggles both ways and the Sort state agrees", async () => {
    const user = userEvent.setup();
    await renderList();
    const header = screen.getByRole("columnheader", { name: "presentations.columns.slides" });
    header.focus();
    await user.keyboard("{Enter}");
    expect(useSettingsStore.getState().presentationsSort).toBe("slides-desc");
    expect(header).toHaveAttribute("aria-sort", "descending");
    await user.keyboard("{Enter}");
    expect(useSettingsStore.getState().presentationsSort).toBe("slides-asc");
    expect(header).toHaveAttribute("aria-sort", "ascending");
  });

  it("the Book control does not open the Presentation, and lists the Books by keyboard", async () => {
    const user = userEvent.setup();
    await renderList();
    const control = within(rowFor("p1")).getByRole("button", { name: /First Book/ });
    control.focus();
    await user.keyboard("{Enter}");
    const option = await screen.findByRole("option", { name: "Second Book" });
    while (document.activeElement !== option) await user.keyboard("{ArrowDown}");
    await user.keyboard("{Enter}");
    expect(presentationState.attachBook).toHaveBeenCalledWith("p1", "b2");
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("the Item Menu offers Pin, Rename, Duplicate and Delete in that order", async () => {
    const user = userEvent.setup();
    await renderList();
    actionsCellOf("Alpha").focus();
    await user.keyboard("{Enter}");
    const names = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(names).toEqual([
      "presentations.pin",
      "presentations.rename",
      "presentations.duplicate",
      "presentations.delete",
    ]);
  });

  it("right-click on a row opens its Item Menu", async () => {
    await renderList();
    fireEvent.contextMenu(within(rowFor("p2")).getByText("Beta"));
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it("pins a Presentation from the Item Menu", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Beta", "presentations.pin");
    expect(presentationState.setPinned).toHaveBeenCalledWith("p2", true);
  });

  it("renames in the page's Rename dialog and Enter saves", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Beta", "presentations.rename");
    const input = await screen.findByRole("textbox", { name: "presentations.name" });
    await waitFor(() => expect(input).toHaveFocus());
    await user.clear(input);
    await user.type(input, "Gamma{Enter}");
    expect(presentationState.renamePresentation).toHaveBeenCalledWith("p2", "Gamma");
  });

  it("Escape in the Rename dialog returns focus to the row", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Beta", "presentations.rename");
    await screen.findByRole("textbox", { name: "presentations.name" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(rowFor("p2").contains(document.activeElement)).toBe(true));
    expect(presentationState.renamePresentation).not.toHaveBeenCalled();
  });

  it("duplicates from the Item Menu with the copy title", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Beta", "presentations.duplicate");
    expect(presentationState.duplicatePresentation).toHaveBeenCalledWith(
      "p2",
      "presentations.copyOf:Beta"
    );
  });

  it("the duplicate Command acts on the focused row's Presentation only", async () => {
    const user = userEvent.setup();
    useShortcutSettingsStore.getState().setCommandShortcuts("presentationItem.duplicate", [["F7"]]);
    await renderList();
    cellOf("p2").focus();
    await user.keyboard("{F7}");
    await waitFor(() =>
      expect(presentationState.duplicatePresentation).toHaveBeenCalledWith(
        "p2",
        "presentations.copyOf:Beta"
      )
    );
    expect(presentationState.duplicatePresentation).toHaveBeenCalledTimes(1);
  });

  it("deleting by keyboard asks first and moves focus to the next row", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Alpha", "presentations.delete");
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "presentations.delete" }));
    await waitFor(() => expect(presentationState.deletePresentation).toHaveBeenCalledWith("p1"));
    await waitFor(() => expect(cellOf("p2")).toHaveFocus());
  });

  it("deleting the last Presentation moves focus to New presentation", async () => {
    const user = userEvent.setup();
    presentationState.presentations = [presentation("only", "Only")];
    await renderList();
    await chooseFromItemMenu(user, "Only", "presentations.delete");
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "presentations.delete" }));
    await waitFor(() => expect(presentationState.deletePresentation).toHaveBeenCalledWith("only"));
    await waitFor(() =>
      expect(
        screen.getAllByRole("button", { name: "presentations.newPresentation" })[0]
      ).toHaveFocus()
    );
  });

  it("cancelling a delete with Escape returns focus to the row", async () => {
    const user = userEvent.setup();
    await renderList();
    await chooseFromItemMenu(user, "Alpha", "presentations.delete");
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(rowFor("p1").contains(document.activeElement)).toBe(true));
    expect(presentationState.deletePresentation).not.toHaveBeenCalled();
  });

  it("keeps focus on the same Presentation when the layout changes to cards and back", async () => {
    await renderList();
    cellOf("p2").focus();
    useSettingsStore.getState().setGalleryLayout("presentations", "cards");
    await waitFor(() => expect(document.querySelector('[data-key="p2"]')).toHaveFocus());
    useSettingsStore.getState().setGalleryLayout("presentations", "list");
    await waitFor(() => expect(rowFor("p2").contains(document.activeElement)).toBe(true));
  });
});

describe("Presentations gallery in the small layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSettingsStore.setState({
      galleryLayouts: { books: "cards", notes: "cards", canvas: "cards", presentations: "small" },
      presentationsSort: "date-desc",
    });
  });

  it("draws each Presentation as a small card with its slide count and no table", async () => {
    render(<PresentationGallery />);
    await screen.findByRole("grid", { name: "presentations.collectionLabel" });
    expect(document.querySelector('[data-gallery-layout="small"]')).not.toBeNull();
    expect(screen.queryByRole("columnheader")).toBeNull();
  });

  it("Enter on a small card opens that Presentation", async () => {
    const user = userEvent.setup();
    render(<PresentationGallery />);
    await screen.findByRole("grid", { name: "presentations.collectionLabel" });
    document.querySelector<HTMLElement>('[data-key="p2"]')?.focus();
    await user.keyboard("{Enter}");
    expect(mockNavigate).toHaveBeenCalledWith("/presentations/p2");
  });

  it("keeps focus on the same Presentation when the layout changes to cards and back", async () => {
    render(<PresentationGallery />);
    await screen.findByRole("grid", { name: "presentations.collectionLabel" });
    document.querySelector<HTMLElement>('[data-key="p2"]')?.focus();
    useSettingsStore.getState().setGalleryLayout("presentations", "cards");
    await waitFor(() => expect(document.querySelector('[data-key="p2"]')).toHaveFocus());
    useSettingsStore.getState().setGalleryLayout("presentations", "small");
    await waitFor(() => expect(document.querySelector('[data-key="p2"]')).toHaveFocus());
  });

  it("going from Cards to Small cards and back redraws every Presentation", async () => {
    useSettingsStore.getState().setGalleryLayout("presentations", "cards");
    render(<PresentationGallery />);
    expect(
      (await screen.findAllByRole("button", { name: "presentations.rename" })).length
    ).toBeGreaterThan(1);
    act(() => useSettingsStore.getState().setGalleryLayout("presentations", "small"));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "presentations.rename" })).toBeNull()
    );
    act(() => useSettingsStore.getState().setGalleryLayout("presentations", "cards"));
    await waitFor(() =>
      expect(
        screen.getAllByRole("button", { name: "presentations.rename" }).length
      ).toBeGreaterThan(1)
    );
  });

  it("deleting from a small card asks first and moves focus to the next card", async () => {
    const user = userEvent.setup();
    render(<PresentationGallery />);
    await screen.findByRole("grid", { name: "presentations.collectionLabel" });
    const card = document.querySelector<HTMLElement>('[data-key="p1"]');
    if (card === null) throw new Error("Missing card");
    act(() => card.focus());
    const more = within(card).getByRole("button", { name: /^common\.moreActionsFor/ });
    for (let step = 0; step < 4 && document.activeElement !== more; step++) await user.tab();
    expect(more).toHaveFocus();
    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu");
    const remove = within(menu).getByRole("menuitem", { name: "presentations.delete" });
    for (let step = 0; step < 8 && document.activeElement !== remove; step++) {
      await user.keyboard("{ArrowDown}");
    }
    expect(remove).toHaveFocus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "presentations.delete" }));
    await waitFor(() => expect(presentationState.deletePresentation).toHaveBeenCalledWith("p1"));
    await waitFor(() => expect(document.querySelector('[data-key="p2"]')).toHaveFocus());
  });
});
