import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WidgetCodePanel } from "@/features/canvas/WidgetCodePanel";
import { useCanvasStore } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type WidgetCanvasNode } from "@/features/canvas/types";

type CodeMirrorOptions = {
  initialContent: string;
  lint?: boolean;
  onChange: (content: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  keys?: readonly { key: string; run: () => void }[];
  language?: "html" | "css" | "javascript";
  lockedRanges?: (doc: string) => readonly { from: number; to: number; label: string }[];
};

const { mocks } = vi.hoisted(() => ({
  mocks: {
    prettify: vi.fn(),
    toggleWrap: vi.fn(),
    setTheme: vi.fn(),
    loadCodeMirrorTheme: vi.fn(async () => []),
  },
}));

const { translations } = vi.hoisted(() => ({
  translations: {
    "canvas.widgetCodeHelpTitle": "Widget code help",
    "canvas.widgetCodeTabs": "Code",
    "canvas.widgetCodeSettings": "Settings",
    "canvas.widgetCodeHtml": "HTML",
    "canvas.widgetCodeCss": "CSS",
    "canvas.widgetCodeJs": "JS",
    "canvas.widgetCodeRaw": "Raw",
    "canvas.widgetCodeCssMarker": "CSS · edit in the CSS tab",
    "canvas.widgetCodeJsMarker": "JS · edit in the JS tab",
    "canvas.widgetPermission.modals": "Dialogs",
    "canvas.widgetPermissionHelp.modals":
      "With Dialogs off, alert(), confirm() and prompt() do nothing.",
  } as Record<string, string>,
}));

let capturedOptions: CodeMirrorOptions | null = null;

/** The code editor's own Mod-Enter, as CodeMirror's keymap would run it. */
function pressModEnter() {
  capturedOptions?.keys?.find((binding) => binding.key === "Mod-Enter")?.run();
}

vi.mock("@/components/editor/useCodeMirror", () => ({
  useCodeMirror: (options: CodeMirrorOptions) => {
    capturedOptions = options;
    return {
      containerRef: { current: null },
      isLoading: false,
      handle: {
        getContent: vi.fn(),
        setContent: vi.fn(),
        prettify: mocks.prettify,
        toggleWrap: mocks.toggleWrap,
        isWrapped: vi.fn(),
        highlightRange: vi.fn(),
        getSelection: vi.fn(),
        getWarningCount: vi.fn(),
        setTheme: mocks.setTheme,
      },
    };
  },
  loadCodeMirrorTheme: mocks.loadCodeMirrorTheme,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => translations[key] ?? key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("@/features/settings/store", () => {
  const state = { htmlEditorLightTheme: "default", htmlEditorDarkTheme: "default" };
  return { useSettingsStore: (selector: (s: typeof state) => unknown) => selector(state) };
});

vi.mock("@/features/theme/store", () => ({
  useThemeStore: (selector: (s: { theme: string }) => unknown) => selector({ theme: "light" }),
}));

vi.mock("@/lib/platform/detect", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/detect")>()),
  isMac: () => false,
}));

const widget: WidgetCanvasNode = {
  id: "w1",
  kind: "widget",
  html: "<html><head><title>Widget</title></head><body><p>Original</p></body></html>",
  width: 320,
  height: 240,
  position: { x: 0, y: 0 },
  live: false,
  permissions: {
    network: false,
    forms: false,
    modals: false,
    popups: false,
    downloads: false,
  },
  storage: {},
};

function nodeHtml(): string {
  const node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === widget.id);
  return node && node.kind === "widget" ? node.html : "";
}

function openAndRender() {
  act(() => useCanvasStore.getState().openWidgetCode(widget.id));
  render(<WidgetCodePanel />);
}

type User = ReturnType<typeof userEvent.setup>;

/** Tabs until `target` is the active element. */
async function tabToFocused(user: User, target: () => HTMLElement | null) {
  for (let step = 0; step < 30; step += 1) {
    if (target() === document.activeElement) return;
    await user.tab();
  }
  expect(target()).toHaveFocus();
}

beforeEach(() => {
  vi.clearAllMocks();
  useCanvasStore.setState({
    doc: { ...createDefaultCanvasDoc(), nodes: [widget] },
    current: null,
    editorReadOnly: false,
    widgetCodeNodeId: null,
    widgetCodeTab: null,
    widgetHtmlPreview: null,
    past: [],
    future: [],
    selectedNodeId: null,
    selectedEdgeId: null,
    editingNodeId: null,
  });
  capturedOptions = null;
});

describe("WidgetCodePanel", () => {
  it("shows the code view with lint off when a Widget's code view opens", () => {
    openAndRender();

    expect(screen.getByRole("dialog", { name: "canvas.widgetCode" })).toBeInTheDocument();
    expect(capturedOptions?.lint).toBe(false);
  });

  it("selects the Settings tab when the store opens the code view on it", () => {
    act(() => useCanvasStore.getState().openWidgetCode(widget.id, "settings"));
    render(<WidgetCodePanel />);

    expect(screen.getByRole("tab", { name: "Settings" })).toHaveAttribute("aria-selected", "true");
  });

  it("previews an edit after 600 ms without changing the document", async () => {
    openAndRender();

    act(() => capturedOptions?.onChange("<p>new</p>"));
    expect(useCanvasStore.getState().widgetHtmlPreview).toBeNull();

    await waitFor(
      () =>
        expect(useCanvasStore.getState().widgetHtmlPreview).toEqual({
          nodeId: widget.id,
          html: "<p>new</p>",
        }),
      // time-budget: the preview debounce is 600 ms; allow one full tick.
      { timeout: 1500 }
    );
    expect(nodeHtml()).toBe(widget.html);
  });

  it("runs the draft immediately on the code editor's Mod+Enter", () => {
    openAndRender();

    act(() => capturedOptions?.onChange("<p>run me</p>"));
    act(() => pressModEnter());

    expect(useCanvasStore.getState().widgetHtmlPreview).toEqual({
      nodeId: widget.id,
      html: "<p>run me</p>",
    });
  });

  it("saves the draft in one history step on Mod+S", async () => {
    const user = userEvent.setup();
    openAndRender();

    const historyLength = useCanvasStore.getState().past.length;
    act(() => capturedOptions?.onChange("<p>saved</p>"));
    await user.keyboard("{Control>}s{/Control}");

    expect(nodeHtml()).toBe("<p>saved</p>");
    expect(useCanvasStore.getState().past).toHaveLength(historyLength + 1);
    act(() => useCanvasStore.getState().undo());
    expect(nodeHtml()).toBe(widget.html);
  });

  it("closes on Esc when nothing is unsaved", async () => {
    const user = userEvent.setup();
    openAndRender();
    await user.click(screen.getAllByRole("tab")[0]);

    await user.keyboard("{Escape}");

    expect(useCanvasStore.getState().widgetCodeNodeId).toBeNull();
  });

  it("keeps the code view open when Esc closes the network notice", async () => {
    const user = userEvent.setup();
    openAndRender();
    await user.click(screen.getAllByRole("tab")[0]);
    const network = screen.getAllByRole("switch")[1];
    await tabToFocused(user, () => network);

    await user.keyboard(" ");
    expect(await screen.findByRole("dialog", { name: "canvas.widgetNetworkTitle" })).toBeVisible();
    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "canvas.widgetNetworkTitle" })).toBeNull()
    );
    expect(useCanvasStore.getState().widgetCodeNodeId).toBe(widget.id);
  });

  it("asks before closing on Esc with unsaved edits", async () => {
    const user = userEvent.setup();
    openAndRender();
    act(() => capturedOptions?.onChange("<p>unsaved</p>"));
    await user.click(screen.getAllByRole("tab")[0]);

    await user.keyboard("{Escape}");

    // findByRole throws when the prompt never opens.
    await screen.findByRole("dialog", { name: "canvas.widgetCodeUnsavedTitle" });
    expect(useCanvasStore.getState().widgetCodeNodeId).toBe(widget.id);
  });

  it("asks before closing with unsaved edits, and Discard clears the preview", async () => {
    const user = userEvent.setup();
    openAndRender();

    act(() => capturedOptions?.onChange("<p>edit</p>"));
    act(() => pressModEnter());
    expect(useCanvasStore.getState().widgetHtmlPreview).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "common.close" }));
    const dialog = await screen.findByRole("dialog", { name: "canvas.widgetCodeUnsavedTitle" });
    expect(
      within(dialog).getByRole("heading", { name: "canvas.widgetCodeUnsavedTitle" })
    ).toBeInTheDocument();
    expect(within(dialog).getByText("canvas.widgetCodeUnsavedBody")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "canvas.widgetCodeDiscard" }));
    expect(useCanvasStore.getState().widgetCodeNodeId).toBeNull();
    expect(useCanvasStore.getState().widgetHtmlPreview).toBeNull();
    expect(screen.queryByRole("dialog", { name: "canvas.widgetCode" })).toBeNull();
  });

  it("keeps the code view open on Cancel", async () => {
    const user = userEvent.setup();
    openAndRender();

    act(() => capturedOptions?.onChange("<p>edit</p>"));
    await user.click(screen.getByRole("button", { name: "common.close" }));
    const dialog = await screen.findByRole("dialog", { name: "canvas.widgetCodeUnsavedTitle" });
    await user.click(within(dialog).getByRole("button", { name: "common.cancel" }));

    expect(screen.queryByRole("dialog", { name: "canvas.widgetCodeUnsavedTitle" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "canvas.widgetCode" })).toBeInTheDocument();
    expect(useCanvasStore.getState().widgetCodeNodeId).toBe(widget.id);
  });

  it("opens Help by keyboard and lists the Dialogs help", async () => {
    const user = userEvent.setup();
    openAndRender();

    screen.getByRole("button", { name: "canvas.widgetCodeRun" }).focus();
    const help = screen.getByRole("button", { name: "canvas.widgetCodeHelp" });
    for (let step = 0; step < 8 && document.activeElement !== help; step += 1) {
      await user.tab();
    }
    expect(help).toHaveFocus();

    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Widget code help" });
    expect(within(dialog).getByText("Dialogs")).toBeInTheDocument();
    expect(within(dialog).getByText(/alert\(\)/)).toBeInTheDocument();
  });

  it("tabs to the code tab list and ArrowRight moves HTML to CSS to JS to Raw", async () => {
    const user = userEvent.setup();
    openAndRender();

    const html = screen.getByRole("tab", { name: "HTML" });
    await tabToFocused(user, () => html);
    expect(screen.getByRole("tablist", { name: "Code" })).toContainElement(html);
    expect(capturedOptions?.language).toBe("html");
    expect(capturedOptions?.initialContent).toBe(widget.html);

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "CSS" })).toHaveFocus();
    expect(capturedOptions?.language).toBe("css");
    expect(capturedOptions?.initialContent).toBe("");

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "JS" })).toHaveFocus();
    expect(capturedOptions?.language).toBe("javascript");
    expect(capturedOptions?.initialContent).toBe("");

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Raw" })).toHaveFocus();
    expect(capturedOptions?.language).toBe("html");
    expect(capturedOptions?.initialContent).toBe(widget.html);
  });

  it("saves CSS in head and JS before body close when switching tabs with ArrowRight", async () => {
    const user = userEvent.setup();
    openAndRender();

    await tabToFocused(user, () => screen.getByRole("tab", { name: "HTML" }));
    await user.keyboard("{ArrowRight}");
    act(() => capturedOptions?.onChange("p{color:red}"));
    await user.keyboard("{ArrowRight}");
    act(() => capturedOptions?.onChange("console.log(1)"));
    await user.keyboard("{Control>}s{/Control}");

    const saved = nodeHtml();
    const css = "<style>p{color:red}</style>";
    const js = "<script>console.log(1)</script>";
    expect(saved).toContain(css);
    expect(saved.indexOf(css)).toBeLessThan(saved.indexOf("</head>"));
    expect(saved).toContain(js);
    expect(saved.indexOf(js)).toBeLessThan(saved.indexOf("</body>"));
  });

  it("locks the CSS and JS bodies in the HTML tab with their marker labels", () => {
    const doc =
      "<html><head><style>.a{color:blue}</style></head><body><script>alert(1)</script></body></html>";
    act(() =>
      useCanvasStore.setState({
        doc: { ...createDefaultCanvasDoc(), nodes: [{ ...widget, html: doc }] },
      })
    );
    openAndRender();

    const ranges = capturedOptions?.lockedRanges?.(doc) ?? [];
    expect(ranges).toEqual([
      {
        from: doc.indexOf("<style>") + "<style>".length,
        to: doc.indexOf("</style>"),
        label: "CSS · edit in the CSS tab",
      },
      {
        from: doc.indexOf("<script>") + "<script>".length,
        to: doc.indexOf("</script>"),
        label: "JS · edit in the JS tab",
      },
    ]);
  });

  it("formats the CSS tab with the Format button reached by keyboard", async () => {
    const user = userEvent.setup();
    openAndRender();

    await tabToFocused(user, () => screen.getByRole("tab", { name: "HTML" }));
    await user.keyboard("{ArrowRight}");
    const format = screen.getByRole("button", { name: "canvas.widgetCodeFormat" });
    await tabToFocused(user, () => format);
    await user.keyboard("{Enter}");

    expect(mocks.prettify).toHaveBeenCalledTimes(1);
  });
});
