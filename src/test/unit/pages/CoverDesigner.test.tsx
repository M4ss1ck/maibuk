import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface TestBook {
  id: string;
  title: string;
  authorName: string;
  coverData: string | null;
}

const { mockRasterize, mockUpdateBook, mockLoadBook, mockIngestCoverImage, bookState } = vi.hoisted(
  () => ({
    mockRasterize: vi.fn().mockResolvedValue("data:image/png;base64,AAA"),
    mockUpdateBook: vi.fn().mockResolvedValue(undefined),
    mockLoadBook: vi.fn().mockResolvedValue(undefined),
    mockIngestCoverImage: vi.fn(),
    bookState: {
      currentBook: null as TestBook | null,
    },
  })
);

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

vi.mock("@/features/covers/image-ingest", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/covers/image-ingest")>();
  return { ...actual, ingestCoverImage: mockIngestCoverImage };
});

import { CoverDesigner } from "@/pages/CoverDesigner";
import { runCommand } from "@/lib/command-runner";
import { CanvasImageError } from "@/features/canvas/encodeCanvasImage";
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

/** The Layers card is shut until the belt asks for it, as in Maps. */
function openLayers(): void {
  fireEvent.click(screen.getByRole("button", { name: "cover.svg.layers.title" }));
}

function renderPage() {
  const result = render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/book/:bookId/cover", element: <CoverDesigner /> }], {
        initialEntries: ["/book/book-1/cover"],
      })}
    />
  );
  openLayers();
  return result;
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
  screen.getByRole("application", { name: "cover.svg.stageLabel" }).focus();
}

function propertyValue(label: string): string {
  return (screen.getByLabelText(label) as HTMLInputElement).value;
}

const originalResizeObserver = globalThis.ResizeObserver;

beforeEach(() => {
  vi.clearAllMocks();
  mockIngestCoverImage.mockResolvedValue({
    src: "data:image/png;base64,AAAA",
    width: 2,
    height: 2,
  });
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

const TOOL_KEYS = [
  ["cover.svg.toolSelect", "v"],
  ["cover.svg.toolHand", "h"],
  ["cover.svg.toolText", "t"],
  ["cover.svg.toolPencil", "p"],
  ["cover.svg.toolPen", "n"],
  ["cover.svg.toolEllipse", "o"],
  ["cover.svg.toolRectangle", "r"],
  ["cover.svg.toolPolygon", "s"],
  ["cover.svg.toolEraser", "e"],
  ["cover.svg.toolBucket", "b"],
] as const;

/** A tiny PNG header is enough: the ingest is mocked, so no decoder runs. */
function pngFile(): File {
  return new File([Uint8Array.from([137, 80, 78, 71])], "tiny.png", { type: "image/png" });
}

describe("CoverDesigner", () => {
  it("keeps Layers shut until the belt toggle asks for it", () => {
    render(
      <RouterProvider
        router={createMemoryRouter([{ path: "/book/:bookId/cover", element: <CoverDesigner /> }], {
          initialEntries: ["/book/book-1/cover"],
        })}
      />
    );
    expect(screen.queryByTestId("cover-svg-layers")).toBeNull();
    const toggle = screen.getByRole("button", { name: "cover.svg.layers.title" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(screen.getByTestId("cover-svg-layers")).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toggle);
    expect(screen.queryByTestId("cover-svg-layers")).toBeNull();
  });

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
      [{ path: "/book/:bookId/cover", element: <CoverDesigner /> }],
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
      [{ path: "/book/:bookId/cover", element: <CoverDesigner /> }],
      { initialEntries: ["/book/book-1/cover"] }
    );
    render(<RouterProvider router={router} />);
    expect(screen.getByText("common.loading")).toBeInTheDocument();

    await bookArrives(router);
    openLayers();

    await waitFor(() => expect(within(layerList()).getAllByRole("listitem")).toHaveLength(2));
  });

  it("saves with Mod+S, writing a v2 scene and a rasterized image", async () => {
    const user = userEvent.setup();
    renderPage();
    await selectAndOpenProperties(user, "author");
    await user.keyboard("{ArrowRight}");
    const nudgedX = await waitFor(() => propertyValue("cover.svg.properties.x"));

    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(mockUpdateBook).toHaveBeenCalledTimes(1));

    const [id, patch] = mockUpdateBook.mock.calls[0] as [string, Record<string, string>];
    expect(id).toBe("book-1");
    expect(JSON.parse(patch.coverData).schemaVersion).toBe(2);
    expect(JSON.parse(patch.coverData).layers[1].x).toBe(Number(nudgedX));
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

  it("names every tool on the belt in a tooltip on hover", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("cover-page");
    for (const [name] of TOOL_KEYS) {
      const button = screen.getByRole("button", { name });
      await user.hover(button);
      expect(await screen.findByRole("tooltip")).toHaveTextContent(name);
      await user.unhover(button);
      await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    }
  });

  it("pours the Bucket colour picked after the Cover opened", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("cover-page");
    await user.keyboard("b");
    // The Bucket's colour is a tool default, shown in Properties.
    await user.click(await screen.findByRole("button", { name: "cover.props.fill" }));
    const hex = await screen.findByRole("textbox", { name: "colorPicker.hexValue" });
    await user.clear(hex);
    await user.type(hex, "#ff0000");
    await user.keyboard("{Enter}");
    // Enter commits but keeps the popover open; Escape closes it.
    await user.keyboard("{Escape}");

    const surface = screen.getByRole("application", { name: "cover.svg.stageLabel" });
    surface.focus();
    expect(document.activeElement).toBe(surface);
    await user.keyboard("{ArrowRight}{Enter}");

    await waitFor(() =>
      expect(screen.getByTestId("cover-page").getAttribute("fill")).toBe("#FF0000")
    );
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

  it("pans the view by millimetres with the pan keys and restores it with fit", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("cover-page");
    const viewBox = () =>
      document.querySelector('[data-testid="cover-page"]')?.closest("svg")?.getAttribute("viewBox");

    expect(viewBox()).toBe("0 0 152.4 228.6");
    screen.getByRole("application", { name: "cover.svg.stageLabel" }).focus();

    await user.keyboard("{Alt>}{ArrowRight}{/Alt}");
    await waitFor(() => expect(viewBox()).toBe("20 0 152.4 228.6"));
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    await waitFor(() => expect(viewBox()).toBe("20 -20 152.4 228.6"));

    await user.keyboard("{Control>}0{/Control}");
    await waitFor(() => expect(viewBox()).toBe("0 0 152.4 228.6"));
    expect(screen.getByTestId("cover-svg-zoom-percent").textContent).toBe("100%");
  });

  it("nudges the selected Layer by 1 and by 10 doc px", async () => {
    const user = userEvent.setup();
    renderPage();
    await selectAndOpenProperties(user, "author");
    const start = Number(propertyValue("cover.svg.properties.x"));
    const x = () => Number(propertyValue("cover.svg.properties.x"));

    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(x()).toBe(start + 1));
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    await waitFor(() => expect(x()).toBe(start + 11));
    await user.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    await waitFor(() => expect(x()).toBe(start + 1));
  });

  it("reorders the selected Layer with [ and ]", async () => {
    const user = userEvent.setup();
    renderPage();
    const first = () => within(layerList()).getAllByRole("listitem")[0].textContent;

    await waitFor(() => expect(first()).toContain("author"));
    const item = row("title");
    within(item).getAllByRole("button")[0].focus();
    await user.keyboard("{Enter}");
    screen.getByRole("application", { name: "cover.svg.stageLabel" }).focus();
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
    const start = Number(propertyValue("cover.svg.properties.x"));
    const x = () => Number(propertyValue("cover.svg.properties.x"));

    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(x()).toBe(start + 1));

    await user.keyboard("{Control>}z{/Control}");
    await waitFor(() => expect(x()).toBe(start));
    await user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await waitFor(() => expect(x()).toBe(start + 1));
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

  it.each(TOOL_KEYS)("activates the %s belt button with its key", async (name, key) => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("cover-stage");
    screen.getByRole("application", { name: "cover.svg.stageLabel" }).focus();

    await user.keyboard(key);

    const button = screen.getByRole("button", { name });
    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));
    for (const [other] of TOOL_KEYS) {
      if (other !== name) {
        expect(screen.getByRole("button", { name: other })).toHaveAttribute(
          "aria-pressed",
          "false"
        );
      }
    }
  });

  it("opens the file chooser with Insert and adds a Picture from an uploaded PNG", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("cover-stage");
    screen.getByRole("application", { name: "cover.svg.stageLabel" }).focus();
    const input = screen.getByTestId("cover-insert-input") as HTMLInputElement;
    expect(input.accept).toBe("image/*");
    const click = vi.spyOn(input, "click");

    try {
      await user.keyboard("i");
      // Insert is a tool with a card, and its key opens the chooser at once.
      expect(click).toHaveBeenCalledTimes(1);
      await screen.findByRole("button", { name: "cover.svg.uploadPicture" });

      await user.upload(input, pngFile());
      await waitFor(() =>
        expect(mockIngestCoverImage).toHaveBeenCalledWith(
          expect.objectContaining({ type: "image/png" }),
          expect.objectContaining({ width: expect.any(Number) })
        )
      );
      await waitFor(() => expect(within(layerList()).getAllByRole("listitem")).toHaveLength(3));
      expect(
        within(layerList())
          .getAllByRole("listitem")
          .some((item) => item.textContent?.includes("Picture"))
      ).toBe(true);
      // The picture is in and selected, so the page hands the author Select.
      expect(screen.getByRole("button", { name: "cover.svg.toolSelect" })).toHaveAttribute(
        "aria-pressed",
        "true"
      );
      expect(screen.getByRole("button", { name: "cover.svg.toolInsert" })).toHaveAttribute(
        "aria-pressed",
        "false"
      );
    } finally {
      click.mockRestore();
    }
  });

  it("shows a localized error when an inserted image cannot be read", async () => {
    mockIngestCoverImage.mockRejectedValueOnce(new CanvasImageError("unsupported"));
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("cover-stage");
    const input = screen.getByTestId("cover-insert-input") as HTMLInputElement;
    // The error shows in the Insert card, which only exists while Insert is the tool.
    await user.keyboard("i");

    await user.upload(input, pngFile());

    expect(await screen.findByRole("alert")).toHaveTextContent("cover.svg.insertFailed");
    expect(within(layerList()).getAllByRole("listitem")).toHaveLength(2);
  });
});
