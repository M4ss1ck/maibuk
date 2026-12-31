import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/platform", () => ({
  IS_ANDROID: false,
  IS_TAURI: false,
  IS_DESKTOP: false,
  IS_WEB: false,
  getOS: vi.fn(),
  setLaunchOnStartup: vi.fn(),
}));

const { mockNavigate, canvasState } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  canvasState: {
    canvases: [
      {
        id: "c1",
        title: "Alpha",
        pinned: false,
        order: 0,
        doc: { nodes: [] as unknown[], edges: [] },
        updatedAt: 0,
        contentUpdatedAt: 200,
      },
      {
        id: "c2",
        title: "Beta",
        pinned: false,
        order: 1,
        doc: { nodes: [{ id: "t", kind: "text", html: "<p>lighthouse</p>" }], edges: [] },
        updatedAt: 0,
        contentUpdatedAt: 100,
      },
    ],
    loadCanvases: vi.fn(() => Promise.resolve()),
    createCanvas: vi.fn(() => Promise.resolve({ id: "c3" })),
    deleteCanvas: vi.fn(),
    renameCanvas: vi.fn(),
    updateCanvas: vi.fn(),
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: { count?: number }) =>
      params?.count === undefined || key.startsWith("canvas.nodeCount")
        ? key
        : `${key}:${params.count}`,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock("@/features/canvas/store", () => ({
  useCanvasStore: (selector: (s: typeof canvasState) => unknown) => selector(canvasState),
}));

import { CanvasGallery } from "@/pages/CanvasGallery";
import { useSettingsStore } from "@/features/settings/store";
import { DEFAULT_CANVAS_FILTERS } from "@/features/settings/types";
import { runCommand } from "@/lib/command-runner";

describe("CanvasGallery search persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSettingsStore.setState({
      canvasSearch: "",
      canvasSort: "date-desc",
      canvasFilters: DEFAULT_CANVAS_FILTERS,
    });
  });

  it("activates a card action button without opening the canvas", async () => {
    const user = userEvent.setup();
    render(<CanvasGallery />);

    const pin = (await screen.findAllByRole("button", { name: "canvas.pinCanvas" }))[0];
    pin.focus();
    await user.keyboard("{Enter}");

    expect(canvasState.updateCanvas).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("keeps the search query when the page is left and reopened", async () => {
    const user = userEvent.setup();
    const first = render(<CanvasGallery />);

    await user.type(screen.getByPlaceholderText("canvas.searchPlaceholder"), "Beta");
    expect(screen.getByPlaceholderText("canvas.searchPlaceholder")).toHaveValue("Beta");

    first.unmount();
    render(<CanvasGallery />);

    expect(screen.getByPlaceholderText("canvas.searchPlaceholder")).toHaveValue("Beta");
  });

  it("marks the gallery as a container and lays the canvas grid out with container variants", () => {
    const { container } = render(<CanvasGallery />);

    expect(container.firstElementChild).toHaveClass("@container");
    expect(screen.getByRole("grid", { name: "canvas.collectionLabel" })).toHaveAttribute(
      "data-focus-pane-entry"
    );

    const grid = screen.getByText("Alpha").closest(".grid");
    expect(grid).not.toBeNull();
    expect(grid).toHaveClass(
      "grid-cols-1",
      "@sm:grid-cols-2",
      "@3xl:grid-cols-3",
      "@5xl:grid-cols-4"
    );
    expect(grid).not.toHaveClass("lg:grid-cols-3", "xl:grid-cols-4");
  });

  it("moves between cards with the arrow keys and opens the focused card with Enter", async () => {
    const user = userEvent.setup();
    render(<CanvasGallery />);

    const rows = await screen.findAllByRole("row");
    expect(rows).toHaveLength(2);

    rows[0].focus();
    expect(rows[0]).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(rows[1]).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(mockNavigate).toHaveBeenCalledWith("/canvas/c2");
  });
});

async function tabToPin(
  user: ReturnType<typeof userEvent.setup>,
  row: HTMLElement,
  pin: HTMLElement
) {
  row.focus();
  for (let step = 0; step < 12 && document.activeElement !== pin; step++) {
    await user.tab();
  }
  expect(pin).toHaveFocus();
}

describe("nested row controls by keyboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSettingsStore.setState({
      canvasSearch: "",
      canvasSort: "date-desc",
      canvasFilters: DEFAULT_CANVAS_FILTERS,
    });
  });

  it.each(["{Enter}", " "])(
    "%s on a card's Pin button pins, never opens the canvas",
    async (key) => {
      const user = userEvent.setup();
      render(<CanvasGallery />);

      const rows = await screen.findAllByRole("row");
      const pin = (await screen.findAllByRole("button", { name: "canvas.pinCanvas" }))[0];
      await tabToPin(user, rows[0], pin);
      await user.keyboard(key);

      expect(canvasState.updateCanvas).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
    }
  );
});

describe("CanvasGallery Sort and Filter by keyboard", () => {
  const initialCanvases = canvasState.canvases;

  beforeEach(() => {
    vi.clearAllMocks();
    canvasState.canvases = initialCanvases;
    useSettingsStore.setState({
      canvasSearch: "",
      canvasSort: "date-desc",
      canvasFilters: DEFAULT_CANVAS_FILTERS,
    });
  });

  const titles = () =>
    screen.queryAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
  const searchBox = () => screen.getByRole("searchbox");
  const filtersButton = () => screen.getByRole("button", { name: /^notes\.(filters|advanced)/ });
  const textBoxSwitch = () => screen.getByRole("switch", { name: "canvas.searchTextBoxes" });

  it("chooses a Sort from the trigger and keeps focus on it", async () => {
    const user = userEvent.setup();
    render(<CanvasGallery />);
    expect(titles()).toEqual(["Alpha", "Beta"]);

    const trigger = screen.getByRole("button", { name: /^canvas\.sortTrigger/ });
    trigger.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("listbox");
    await user.keyboard("{Home}{ArrowDown}{Enter}");

    expect(useSettingsStore.getState().canvasSort).toBe("title-desc");
    expect(titles()).toEqual(["Beta", "Alpha"]);
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("keeps the tutorial anchor on the first card when a Sort reorders the cards", () => {
    render(<CanvasGallery />);
    const anchoredRow = () =>
      document.querySelector('[data-tutorial="canvas-gallery.canvas"]')?.closest('[role="row"]');

    expect(anchoredRow()).toHaveTextContent("Alpha");
    act(() => useSettingsStore.getState().setCanvasSort("title-desc"));

    expect(document.querySelectorAll('[data-tutorial="canvas-gallery.canvas"]')).toHaveLength(1);
    expect(anchoredRow()).toHaveTextContent("Beta");
  });

  it("opens the panel on its first control with Mod+Shift+F", async () => {
    const user = userEvent.setup();
    render(<CanvasGallery />);
    expect(filtersButton()).toHaveAttribute("aria-expanded", "false");

    await user.keyboard("{Control>}{Shift>}f{/Shift}{/Control}");

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "canvas.dateFrom" })).toHaveFocus()
    );
  });

  it("focuses the search with Mod+F, then opens the panel with a second Mod+F", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ canvasSearch: "a" });
    render(<CanvasGallery />);

    await user.keyboard("{Control>}f{/Control}");
    expect(searchBox()).toHaveFocus();
    expect((searchBox() as HTMLInputElement).selectionEnd).toBe(1);
    expect(screen.queryByRole("switch")).toBeNull();

    await user.keyboard("{Control>}f{/Control}");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "canvas.dateFrom" })).toHaveFocus()
    );
  });

  it("searches Text Boxes once the switch is on and counts it in the Filters button", async () => {
    const user = userEvent.setup();
    render(<CanvasGallery />);
    await user.keyboard("{Control>}f{/Control}lighthouse");
    expect(titles()).toEqual([]);
    expect(screen.getByText("canvas.matchingCount:0")).toBeInTheDocument();

    await user.keyboard("{Control>}f{/Control}");
    textBoxSwitch().focus();
    await user.keyboard(" ");

    expect(titles()).toEqual(["Beta"]);
    expect(filtersButton()).toHaveAccessibleName("notes.filtersActive:1");
    expect(screen.getByText("canvas.matchingCount:1")).toBeInTheDocument();
    expect(textBoxSwitch()).toHaveFocus();
  });

  it("clears search, dates and switch from the clear button and keeps focus", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({
      canvasSearch: "a",
      canvasFilters: {
        dateFrom: "1970-01-01",
        dateTo: "2030-01-01",
        searchTextBoxes: true,
        showAdvanced: true,
      },
    });
    render(<CanvasGallery />);
    expect(filtersButton()).toHaveAccessibleName("notes.filtersActive:3");

    screen.getByRole("button", { name: "notes.clearFilters" }).focus();
    await user.keyboard("{Enter}");

    expect(useSettingsStore.getState().canvasSearch).toBe("");
    expect(useSettingsStore.getState().canvasFilters).toEqual({
      ...DEFAULT_CANVAS_FILTERS,
      showAdvanced: true,
    });
    expect(textBoxSwitch()).not.toBeChecked();
    expect(filtersButton()).toHaveAccessibleName("notes.advancedFilters");
    expect(screen.queryByRole("button", { name: "notes.clearFilters" })).toBeNull();
    expect(searchBox()).toHaveFocus();
  });

  it("runs the Sort and clear Commands, and clears only while something is active", async () => {
    const user = userEvent.setup();
    render(<CanvasGallery />);
    expect(await runCommand("canvas.clearFilters", { source: "palette" })).toBe("unavailable");

    await act(async () => {
      expect(await runCommand("canvas.sortDateOldest", { source: "palette" })).toBe("ran");
    });
    expect(titles()).toEqual(["Beta", "Alpha"]);
    await act(async () => {
      await runCommand("canvas.sortTitleAsc", { source: "palette" });
    });
    expect(titles()).toEqual(["Alpha", "Beta"]);
    await act(async () => {
      await runCommand("canvas.sortDateNewest", { source: "palette" });
    });
    expect(titles()).toEqual(["Alpha", "Beta"]);
    await act(async () => {
      await runCommand("canvas.sortTitleDesc", { source: "palette" });
    });
    expect(titles()).toEqual(["Beta", "Alpha"]);

    await user.type(searchBox(), "alp");
    await act(async () => {
      expect(await runCommand("canvas.clearFilters", { source: "palette" })).toBe("ran");
    });
    expect(searchBox()).toHaveValue("");
  });

  it("orders the Canvases by node count with the nodes Sort Commands", async () => {
    render(<CanvasGallery />);

    await act(async () => {
      expect(await runCommand("canvas.sortNodesDesc", { source: "palette" })).toBe("ran");
    });
    expect(titles()).toEqual(["Beta", "Alpha"]);
    await act(async () => {
      await runCommand("canvas.sortNodesAsc", { source: "palette" });
    });
    expect(titles()).toEqual(["Alpha", "Beta"]);
  });

  it("offers no Filter Commands without a Canvas but keeps New and Import", async () => {
    canvasState.canvases = [];
    render(<CanvasGallery />);

    for (const id of ["common.find", "canvas.advancedFilters", "canvas.sortTitleAsc"] as const) {
      expect(await runCommand(id, { source: "palette" })).toBe("unavailable");
    }
    expect(await runCommand("canvas.newCanvas", { source: "palette" })).toBe("ran");
  });

  it("keeps focus on the pin button when unpinning moves the card back", async () => {
    const user = userEvent.setup();
    canvasState.canvases = initialCanvases.map((entry) =>
      entry.id === "c2" ? { ...entry, pinned: true } : entry
    );
    const view = render(<CanvasGallery />);
    expect(titles()).toEqual(["Beta", "Alpha"]);
    const pin = screen.getByRole("button", { name: "canvas.unpinCanvas" });
    await tabToPin(user, screen.getAllByRole("row")[0], pin);
    await user.keyboard("{Enter}");
    expect(canvasState.updateCanvas).toHaveBeenCalledWith("c2", { pinned: false });

    canvasState.canvases = initialCanvases;
    view.rerender(<CanvasGallery />);

    expect(titles()).toEqual(["Alpha", "Beta"]);
    expect(pin).toHaveFocus();
    expect(pin).toHaveAccessibleName("canvas.pinCanvas");
  });
});
