import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface TestBook {
  id: string;
  title: string;
  authorName: string;
  coverData: string | null;
}

const { mockRasterize, mockUpdateBook, mockLoadBook, bookState } = vi.hoisted(() => ({
  mockRasterize: vi.fn().mockResolvedValue("data:image/png;base64,AAA"),
  mockUpdateBook: vi.fn().mockResolvedValue(undefined),
  mockLoadBook: vi.fn().mockResolvedValue(undefined),
  bookState: {
    currentBook: null as TestBook | null,
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { percent?: number }) =>
      options?.percent === undefined ? key : `${options.percent}%`,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("@/lib/platform", () => ({
  IS_WEB: false,
  IS_TAURI: true,
  IS_DESKTOP: true,
  IS_ANDROID: false,
  getDialog: vi.fn(),
  getFileSystem: vi.fn(),
  getOS: vi.fn().mockResolvedValue({ locale: vi.fn().mockResolvedValue("en") }),
}));

vi.mock("@/features/books/store", () => {
  const store = {
    get currentBook() {
      return bookState.currentBook;
    },
    isLoading: false,
    books: [],
    error: null,
    loadBook: mockLoadBook,
    updateBook: mockUpdateBook,
  };
  const useBookStore = (selector?: (state: typeof store) => unknown) =>
    selector ? (selector(store) as never) : store;
  useBookStore.getState = () => store;
  return { useBookStore };
});

vi.mock("@/features/covers/scene/svg", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/covers/scene/svg")>();
  return { ...actual, rasterizeCoverSvg: mockRasterize };
});

import { CoverDesignerSvg } from "@/pages/CoverDesignerSvg";
import { runCommand } from "@/lib/command-runner";
import { createDefaultScene, createTextLayer } from "@/features/covers/scene/defaults";
import type { CoverScene } from "@/features/covers/scene/schema";
import { sceneToV2 } from "@/features/covers/scene/migrate-v2";

function v1Cover(): CoverScene {
  const base = createDefaultScene("6x9");
  return {
    ...base,
    layers: [
      createTextLayer({ role: "title", text: "A Title", docWidth: 1800, docHeight: 2700 }),
      createTextLayer({ role: "author", text: "An Author", docWidth: 1800, docHeight: 2700 }),
    ],
  };
}

function openCover(cover: CoverScene | { schemaVersion: number }): void {
  bookState.currentBook = {
    id: "book-1",
    title: "Cover Book",
    authorName: "Test Author",
    coverData: JSON.stringify(cover),
  };
}

function renderPage() {
  return render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/book/:bookId/cover", element: <CoverDesignerSvg /> }], {
        initialEntries: ["/book/book-1/cover"],
      })}
    />
  );
}

/** The mocked store is not reactive: a fresh location re-renders the page with the new Book. */
async function bookArrives(
  router: ReturnType<typeof createMemoryRouter>,
  cover: CoverScene = v1Cover()
): Promise<void> {
  openCover(cover);
  await act(() =>
    router.navigate("/book/book-1/cover", { replace: true, state: { loaded: true } })
  );
}

function layerList(): HTMLElement {
  return screen.getByTestId("cover-svg-layers");
}

function row(name: string): HTMLElement {
  return within(layerList())
    .getAllByRole("listitem")
    .find((item) => item.textContent?.includes(name))!;
}

async function selectAndOpenProperties(user: ReturnType<typeof userEvent.setup>, name: string) {
  const item = row(name);
  within(item).getAllByRole("button")[0].focus();
  await user.keyboard("{Enter}");

  const menuTrigger = within(item).getByRole("button", { name: "cover.svg.layers.menu" });
  menuTrigger.focus();
  await user.keyboard("{Enter}");
  const menu = await screen.findByRole("menu");
  within(menu).getByRole("menuitem", { name: "cover.svg.layers.properties" }).focus();
  await user.keyboard("{Enter}");
  await screen.findByRole("region", { name: "cover.svg.properties.title" });
  // React Aria hands focus back to a menu trigger that the re-render replaced.
  // Move it to the stage so the next key press is delivered to the document.
  screen.getByTestId("cover-stage").focus();
}

function propertyValue(label: string): string {
  return (screen.getByLabelText(label) as HTMLInputElement).value;
}

const originalResizeObserver = globalThis.ResizeObserver;

beforeEach(() => {
  vi.clearAllMocks();
  bookState.currentBook = null;
  globalThis.ResizeObserver = class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe() {
      this.callback(
        [{ contentRect: { width: 800, height: 1200 } } as unknown as ResizeObserverEntry],
        this as unknown as ResizeObserver
      );
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof globalThis.ResizeObserver;
  openCover(v1Cover());
});

afterEach(() => {
  globalThis.ResizeObserver = originalResizeObserver;
});

describe("CoverDesignerSvg", () => {
  it("opens a v1 Cover and shows its Layers", async () => {
    renderPage();

    await waitFor(() => expect(within(layerList()).getAllByRole("listitem")).toHaveLength(2));
    const names = within(layerList())
      .getAllByRole("listitem")
      .map((item) => item.textContent);
    expect(names[0]).toContain("author");
    expect(names[1]).toContain("title");
    expect(screen.getByTestId("cover-stage")).toBeInTheDocument();
  });

  it("fits the loaded Cover's own page size when the Book arrives after the first render", async () => {
    bookState.currentBook = null;
    const router = createMemoryRouter(
      [{ path: "/book/:bookId/cover", element: <CoverDesignerSvg /> }],
      { initialEntries: ["/book/book-1/cover"] }
    );
    render(<RouterProvider router={router} />);
    expect(screen.getByText("common.loading")).toBeInTheDocument();

    // 5x8 differs from the 6x9 page used before a Cover loads.
    await bookArrives(router, createDefaultScene("5x8"));

    // 100% means the view was fitted to the measured stage area and to this Cover's page.
    await waitFor(() =>
      expect(screen.getByTestId("cover-svg-zoom-percent").textContent).toBe("100%")
    );
  });

  it("waits for the routed Book instead of opening the Book loaded before it", async () => {
    openCover(v1Cover());
    bookState.currentBook = { ...bookState.currentBook!, id: "other-book", coverData: null };
    const router = createMemoryRouter(
      [{ path: "/book/:bookId/cover", element: <CoverDesignerSvg /> }],
      { initialEntries: ["/book/book-1/cover"] }
    );
    render(<RouterProvider router={router} />);
    expect(screen.getByText("common.loading")).toBeInTheDocument();

    await bookArrives(router);

    await waitFor(() => expect(within(layerList()).getAllByRole("listitem")).toHaveLength(2));
  });

  it("saves with Mod+S, writing a v2 scene and a rasterized image", async () => {
    const user = userEvent.setup();
    renderPage();
    await selectAndOpenProperties(user, "author");
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(propertyValue("cover.svg.properties.x")).toBe("181"));

    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(mockUpdateBook).toHaveBeenCalledTimes(1));

    const [id, patch] = mockUpdateBook.mock.calls[0] as [string, Record<string, string>];
    expect(id).toBe("book-1");
    expect(JSON.parse(patch.coverData).schemaVersion).toBe(2);
    expect(JSON.parse(patch.coverData).layers[1].x).toBe(181);
    expect(patch.coverImagePath).toBe("data:image/png;base64,AAA");
    await screen.findByRole("button", { name: "cover.saved" });
  });

  it("saves with the Save button", async () => {
    const user = userEvent.setup();
    renderPage();
    await selectAndOpenProperties(user, "author");
    await user.keyboard("{ArrowRight}");
    const save = await screen.findByRole("button", { name: "cover.saveCover" });

    await user.click(save);
    await waitFor(() => expect(mockUpdateBook).toHaveBeenCalledTimes(1));
    await screen.findByRole("button", { name: "cover.saved" });
  });

  it("changes the shown zoom with zoom in, zoom out and fit keys", async () => {
    const user = userEvent.setup();
    renderPage();
    const percent = () => screen.getByTestId("cover-svg-zoom-percent").textContent;

    await waitFor(() => expect(percent()).toBe("100%"));
    await user.keyboard("{Control>}={/Control}");
    await waitFor(() => expect(percent()).toBe("125%"));
    await user.keyboard("{Control>}-{/Control}");
    await waitFor(() => expect(percent()).toBe("100%"));
    await user.keyboard("{Control>}0{/Control}");
    await waitFor(() => expect(percent()).toBe("100%"));
  });

  it("nudges the selected Layer by 1 and by 10 doc px", async () => {
    const user = userEvent.setup();
    renderPage();
    await selectAndOpenProperties(user, "author");
    expect(propertyValue("cover.svg.properties.x")).toBe("180");

    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(propertyValue("cover.svg.properties.x")).toBe("181"));
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    await waitFor(() => expect(propertyValue("cover.svg.properties.x")).toBe("191"));
    await user.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    await waitFor(() => expect(propertyValue("cover.svg.properties.x")).toBe("181"));
  });

  it("reorders the selected Layer with [ and ]", async () => {
    const user = userEvent.setup();
    renderPage();
    const first = () => within(layerList()).getAllByRole("listitem")[0].textContent;

    await waitFor(() => expect(first()).toContain("author"));
    const item = row("title");
    within(item).getAllByRole("button")[0].focus();
    await user.keyboard("{Enter}");
    screen.getByTestId("cover-stage").focus();
    await user.keyboard("]");
    await waitFor(() => expect(first()).toContain("title"));
    await user.keyboard("[[");
    await waitFor(() => expect(first()).toContain("author"));
  });

  it("turns the selected Layer by 15 degrees with . and ,", async () => {
    const user = userEvent.setup();
    renderPage();
    await selectAndOpenProperties(user, "author");

    expect(propertyValue("cover.svg.properties.rotation")).toBe("0");
    await user.keyboard(".");
    await waitFor(() => expect(propertyValue("cover.svg.properties.rotation")).toBe("15"));
    await user.keyboard(",");
    await waitFor(() => expect(propertyValue("cover.svg.properties.rotation")).toBe("0"));
  });

  it("aligns the selected Layer through the align Commands, as voice runs them", async () => {
    const user = userEvent.setup();
    renderPage();
    await selectAndOpenProperties(user, "author");

    await act(async () => {
      expect(await runCommand("coverDesigner.alignLeft", { source: "voice" })).toBe("ran");
    });
    await waitFor(() => expect(propertyValue("cover.svg.properties.x")).toBe("0"));
    await act(async () => {
      expect(await runCommand("coverDesigner.alignTop", { source: "voice" })).toBe("ran");
    });
    await waitFor(() => expect(propertyValue("cover.svg.properties.y")).toBe("0"));
  });

  it("refuses the align Commands with no Layer selected", async () => {
    renderPage();
    await waitFor(() => expect(within(layerList()).getAllByRole("listitem")).toHaveLength(2));

    expect(await runCommand("coverDesigner.alignLeft", { source: "voice" })).not.toBe("ran");
  });

  it("duplicates the selected Layer with Mod+D", async () => {
    const user = userEvent.setup();
    renderPage();
    const item = row("author");
    within(item).getAllByRole("button")[0].focus();
    await user.keyboard("{Enter}");

    await user.keyboard("{Control>}d{/Control}");
    await waitFor(() => expect(within(layerList()).getAllByRole("listitem")).toHaveLength(3));
  });

  it("undoes and redoes an edit with Mod+Z and Mod+Shift+Z", async () => {
    const user = userEvent.setup();
    renderPage();
    await selectAndOpenProperties(user, "author");
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(propertyValue("cover.svg.properties.x")).toBe("181"));

    await user.keyboard("{Control>}z{/Control}");
    await waitFor(() => expect(propertyValue("cover.svg.properties.x")).toBe("180"));
    await user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await waitFor(() => expect(propertyValue("cover.svg.properties.x")).toBe("181"));
  });

  it("shows the read-only banner and disables Save for a newer Cover", async () => {
    openCover({ ...sceneToV2(v1Cover()), schemaVersion: 3 });
    renderPage();

    expect(await screen.findByRole("status")).toHaveTextContent("cover.newerVersionReadOnly");
    expect(screen.getByRole("button", { name: "cover.saved" })).toBeDisabled();

    const user = userEvent.setup();
    await user.keyboard("{Control>}s{/Control}");
    expect(mockUpdateBook).not.toHaveBeenCalled();
  });
});
