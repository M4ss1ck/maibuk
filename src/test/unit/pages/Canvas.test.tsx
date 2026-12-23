import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "@/components/ui";
import { MODEL_CATALOG } from "@/features/dictation/catalog";
import { useDictationStore } from "@/features/dictation/store";
import { WIDGET_TEMPLATES } from "@/features/canvas/widgetTemplates";
import { useSnapGuides } from "@/features/canvas/canvasSnap";
import { WIDGET_DEFAULT_SIZE, WIDGET_NO_PERMISSIONS } from "@/features/canvas/widget";
import { LabelNode } from "@/features/canvas/nodes/LabelNode";
import type { LabelCanvasNode } from "@/features/canvas/types";
import { FONT_FAMILIES } from "@/lib/fonts";
import { CanvasImageError } from "@/features/canvas/encodeCanvasImage";
import { noteReferenceSource } from "@/features/canvas/noteReferenceSource";
import { useSettingsStore } from "@/features/settings/store";
import { useBoundShortcutStore } from "@/lib/bound-shortcuts";
import { runCommand } from "@/lib/command-runner";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const actions = {
    loadCanvas: vi.fn().mockResolvedValue(undefined),
    closeCanvas: vi.fn(),
    persistCanvas: vi.fn().mockResolvedValue(undefined),
    saveDoc: vi.fn().mockResolvedValue(null),
    replaceCorruptDocWithDefault: vi.fn().mockResolvedValue(undefined),
    addNode: vi.fn(),
    addNodes: vi.fn(),
    placeTextBox: vi.fn(),
    placeLabel: vi.fn(),
    commitLabelText: vi.fn(),
    addEdge: vi.fn(),
    updateEdge: vi.fn(),
    previewEdgeColor: vi.fn(),
    updateTextBox: vi.fn(),
    moveNodeLive: vi.fn(),
    beginLiveChange: vi.fn(),
    endLiveChange: vi.fn(),
    selectNode: vi.fn(),
    selectEdge: vi.fn(),
    beginNodeEdit: vi.fn(),
    endNodeEdit: vi.fn(),
    clearSelection: vi.fn(),
    deleteSelection: vi.fn(),
    setViewport: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    renameCanvas: vi.fn().mockResolvedValue(undefined),
    setToolMode: vi.fn(),
    setPenWidth: vi.fn(),
    setPenColor: vi.fn(),
    toggleInteractivityLocked: vi.fn(),
    addStroke: vi.fn(),
    removeStroke: vi.fn(),
    loadBooks: vi.fn().mockResolvedValue(undefined),
    loadNotes: vi.fn().mockResolvedValue(undefined),
    openConnectPicker: vi.fn(),
    closeConnectPicker: vi.fn(),
    connectNodes: vi.fn(),
    openImageDialog: vi.fn((target: unknown) => {
      state.imageDialog = target;
    }),
    closeImageDialog: vi.fn(),
    closeWidgetFullscreen: vi.fn(),
  };
  const flowActions = {
    fitView: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    getViewport: vi.fn(() => ({ x: 0, y: 0, zoom: 1 })),
    setViewport: vi.fn(),
  };
  const state: Record<string, unknown> = {};
  const flowState = {
    transform: [0, 0, 1] as [number, number, number],
    width: 1000,
    height: 800,
    nodeLookup: new Map([
      [
        "node",
        {
          id: "node",
          type: "text",
          measured: { width: 100, height: 50 },
          internals: { positionAbsolute: { x: 0, y: 0 } },
        },
      ],
      [
        "b",
        {
          id: "b",
          type: "text",
          measured: { width: 100, height: 50 },
          internals: { positionAbsolute: { x: 200, y: 0 } },
        },
      ],
    ]),
  };
  return {
    actions,
    flowActions,
    state,
    flowState,
    notes: [] as Array<{ id: string; title: string }>,
    flowProps: { current: null as Record<string, unknown> | null },
  };
});

vi.mock("../../../features/canvas/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/canvas/store")>();
  const useCanvasStore = (selector: (state: Record<string, unknown>) => unknown) =>
    selector(mocks.state);
  useCanvasStore.getState = () => mocks.state;
  return { ...actual, useCanvasStore, canvasWriteQueue: actual.canvasWriteQueue };
});

vi.mock("../../../features/notes", () => ({
  useNoteStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ notes: mocks.notes, loadNotes: mocks.actions.loadNotes }),
}));

vi.mock("../../../features/books/store", () => ({
  useBookStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ loadBooks: mocks.actions.loadBooks }),
}));

vi.mock("../../../features/canvas/nodes", () => ({ nodeTypes: {} }));

const { mockEncode } = vi.hoisted(() => ({ mockEncode: vi.fn() }));

vi.mock("@/features/canvas/encodeCanvasImage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/canvas/encodeCanvasImage")>();
  return { ...actual, encodeCanvasImage: mockEncode };
});

const { mockReadCopiedImageFile } = vi.hoisted(() => ({ mockReadCopiedImageFile: vi.fn() }));
const { mockSetWindowFullscreen } = vi.hoisted(() => ({
  mockSetWindowFullscreen: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  IS_TAURI: false,
  setWindowFullscreen: mockSetWindowFullscreen,
  getClipboard: async () => ({
    readText: vi.fn(),
    writeText: vi.fn(),
    readCopiedImageFile: mockReadCopiedImageFile,
  }),
}));

vi.mock("@xyflow/react", () => ({
  ConnectionMode: { Loose: "loose" },
  MarkerType: { ArrowClosed: "arrowclosed" },
  Handle: () => null,
  Position: { Top: "top", Right: "right", Bottom: "bottom", Left: "left" },
  ReactFlowProvider: ({ children }: { children: React.ReactNode }) => children,
  ReactFlow: (props: Record<string, unknown>) => {
    mocks.flowProps.current = props;
    return <div data-testid="react-flow" />;
  },
  Background: () => null,
  Controls: () => null,
  useReactFlow: () => ({
    ...mocks.flowActions,
    screenToFlowPosition: (point: { x: number; y: number }) => point,
    flowToScreenPosition: (point: { x: number; y: number }) => point,
    getZoom: () => 1,
  }),
  ViewportPortal: ({ children }: { children: React.ReactNode }) => children,
  useUpdateNodeInternals: () => () => {},
  useReactFlowStoreApi: () => {
    const store = { getState: () => mocks.flowState };
    return { viewportStore: store, nodesStore: store };
  },
  useViewportStore: (selector: (state: typeof mocks.flowState) => unknown) =>
    selector(mocks.flowState),
}));

const { mockT } = vi.hoisted(() => ({ mockT: vi.fn((key: string) => key) }));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: mockT }),
}));

const esFast = MODEL_CATALOG.find((m) => m.languages[0] === "es" && m.tier === "fast")!.id;
const enFast = MODEL_CATALOG.find((m) => m.languages[0] === "en" && m.tier === "fast")!.id;

vi.mock("@/features/dictation/runtime", () => ({
  getDictation: async () => ({ session: { toggle: vi.fn() } }),
}));

const syncButtonProps = { current: null as null | { defaultScope?: string } };
vi.mock("@/components/sync/SyncStatusButton", () => ({
  SyncStatusButton: (props: { defaultScope?: string }) => {
    syncButtonProps.current = props;
    return <button type="button">sync</button>;
  },
}));

const { mockExportCanvasFile } = vi.hoisted(() => ({ mockExportCanvasFile: vi.fn() }));
vi.mock("@/features/canvas/canvasFileTransfer", () => ({
  exportCanvasFile: mockExportCanvasFile,
}));

const { Canvas } = await import("@/pages/Canvas");

function deferred() {
  let resolve!: (value: null) => void;
  const promise = new Promise<null>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

const navigateTo = { current: null as null | ((to: string, state?: unknown) => void) };

function NavigateProbe() {
  const navigate = useNavigate();
  navigateTo.current = (to, state) => navigate(to, { state: state ?? null });
  return null;
}

function readyState() {
  const doc = {
    schemaVersion: 2,
    nodes: [{ id: "node", kind: "text", html: "<p>Idea</p>", position: { x: 0, y: 0 } }],
    edges: [{ id: "edge", source: "node", target: "node", label: "Old" }],
    strokes: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
  Object.assign(mocks.state, mocks.actions, {
    current: { id: "canvas-1", title: "Map", doc },
    doc,
    loadState: "ready",
    saveState: "idle",
    docLoadError: null,
    docWriteBlocked: false,
    editorReadOnly: false,
    corruptDocReplacementAllowed: false,
    dirty: false,
    revision: 0,
    savedRevision: 0,
    externalDocNonce: 0,
    past: [],
    future: [],
    liveBaseDoc: null,
    editingNodeId: null,
    selectedNodeId: null,
    selectedEdgeId: "edge",
    toolMode: "select",
    lastLabelFont: null,
    penWidth: 3,
    penColor: "#ef4444",
    interactivityLocked: false,
    connectSourceNodeId: null,
    imageDialog: null,
    widgetCodeNodeId: null,
    widgetFullscreenNodeId: null,
    widgetHtmlPreview: null,
  });
}

function canvasTree(
  initialEntries: Array<{ pathname: string; state?: unknown }> = [{ pathname: "/canvas/canvas-1" }]
) {
  return (
    <MemoryRouter initialEntries={initialEntries}>
      <NavigateProbe />
      <Routes>
        <Route path="/canvas/:canvasId" element={<Canvas />} />
        <Route path="/canvas" element={<div>canvas gallery</div>} />
        <Route path="/canvas/canvas-0" element={<div>origin canvas</div>} />
      </Routes>
    </MemoryRouter>
  );
}

function renderCanvas(
  initialEntries: Array<{ pathname: string; state?: unknown }> = [{ pathname: "/canvas/canvas-1" }]
) {
  return render(canvasTree(initialEntries));
}

function labelFlowNode(node: LabelCanvasNode) {
  const sides = { connected: false, incoming: false, outgoing: false };
  return (
    // biome-ignore lint/a11y/useSemanticElements: React Flow wraps a node in a focusable div.
    // biome-ignore lint/a11y/noNoninteractiveTabindex: React Flow makes that wrapper keyboard reachable.
    <div className="react-flow__node" role="group" tabIndex={0} aria-label={`flow node ${node.id}`}>
      <LabelNode
        {...({
          selected: false,
          data: {
            node,
            canvasId: "canvas-1",
            canvasTitle: "Map",
            connectedSides: { top: sides, right: sides, bottom: sides, left: sides },
          },
        } as Parameters<typeof LabelNode>[0])}
      />
    </div>
  );
}

function storedLabel(id: string) {
  const doc = mocks.state.doc as { nodes: LabelCanvasNode[] };
  const node = doc.nodes.find((candidate) => candidate.id === id);
  return node?.kind === "label" ? node : undefined;
}

function boundIds() {
  return Object.keys(useBoundShortcutStore.getState().counts);
}

describe("Canvas page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.flowProps.current = null;
    mocks.notes = [];
    useSettingsStore.setState({ widgetRiskNoticeDismissed: false });
    readyState();
  });

  afterEach(() => {
    useDictationStore.setState({
      enabled: true,
      barSize: "full",
      barCollapsed: false,
      support: null,
      installed: [],
      announcement: "",
      languageOverride: null,
      snapshot: {
        status: "idle",
        language: null,
        modelId: null,
        level: 0,
        hasTarget: false,
        recording: false,
      },
    });
  });

  it("fills the current window with a fullscreen Widget without entering native full screen, hides the Canvas chrome, and restores the viewport on exit", () => {
    const widget = {
      id: "w1",
      kind: "widget" as const,
      html: "<title>Calculator</title>",
      width: 320,
      height: 240,
      position: { x: 100, y: 120 },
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
    const doc = {
      schemaVersion: 2,
      nodes: [widget],
      edges: [{ id: "edge", source: "w1", target: "w1" }],
      strokes: [],
      viewport: { x: 10, y: 20, zoom: 0.5 },
    };
    Object.assign(mocks.state, {
      doc,
      current: { id: "canvas-1", title: "Map", doc },
      widgetFullscreenNodeId: "w1",
    });
    mocks.flowActions.getViewport.mockReturnValue({ x: 10, y: 20, zoom: 0.5 });

    const view = renderCanvas();

    expect(view.container.firstChild).toHaveClass("fixed", "inset-0", "z-50");
    expect(screen.queryByRole("button", { name: "canvas.backToCanvasGallery" })).toBeNull();
    expect(mocks.flowProps.current?.edges).toEqual([]);
    expect((mocks.flowProps.current?.nodes as Array<{ style?: unknown }>)?.[0].style).toEqual({
      width: "100vw",
      height: "100dvh",
      visibility: "visible",
      zIndex: 1000,
    });
    expect(mocks.flowProps.current?.panOnDrag).toBe(false);
    expect(mocks.flowProps.current?.nodesDraggable).toBe(false);
    expect(mocks.flowActions.setViewport).toHaveBeenCalledWith(
      { x: 0, y: 0, zoom: 1 },
      { duration: 0 }
    );
    expect(mockSetWindowFullscreen).not.toHaveBeenCalled();

    act(() => {
      mocks.state.widgetFullscreenNodeId = null;
    });
    view.rerender(canvasTree());

    expect(view.container.firstChild).not.toHaveClass("fixed");
    expect(screen.getByRole("button", { name: "canvas.backToCanvasGallery" })).toBeInTheDocument();
    expect(mocks.flowActions.setViewport).toHaveBeenCalledWith(
      { x: 10, y: 20, zoom: 0.5 },
      { duration: 0 }
    );
    expect(mockSetWindowFullscreen).not.toHaveBeenCalled();
  });

  it("loads the books and Notes the canvas page shares with the Library, including Notes for a Text Box Link dialog on a Canvas with no references", () => {
    renderCanvas();
    expect(mocks.actions.loadBooks).toHaveBeenCalledTimes(1);
    expect(mocks.actions.loadNotes).toHaveBeenCalledTimes(1);
  });

  it("returns to the Canvas that opened it from a Canvas Reference", async () => {
    const user = userEvent.setup();
    renderCanvas([
      {
        pathname: "/canvas/canvas-1",
        state: { returnTo: "/canvas/canvas-0", returnLabel: "Origin" },
      },
    ]);

    expect(mockT).toHaveBeenCalledWith("nav.backTo", { title: "Origin" });
    await user.click(screen.getByRole("button", { name: "nav.backTo" }));

    expect(screen.getByText("origin canvas")).toBeInTheDocument();
  });

  it("returns to the canvas gallery when no Canvas opened it", async () => {
    const user = userEvent.setup();
    renderCanvas();

    await user.click(screen.getByRole("button", { name: "canvas.backToCanvasGallery" }));

    expect(screen.getByText("canvas gallery")).toBeInTheDocument();
  });

  it("takes the return target from this visit's navigation state only", async () => {
    renderCanvas([
      {
        pathname: "/canvas/canvas-1",
        state: { returnTo: "/canvas/canvas-0", returnLabel: "Origin" },
      },
    ]);
    expect(screen.getByRole("button", { name: "nav.backTo" })).toBeInTheDocument();

    await act(async () => {
      navigateTo.current?.("/canvas/canvas-1");
    });

    expect(screen.queryByRole("button", { name: "nav.backTo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "canvas.backToCanvasGallery" })).toBeInTheDocument();
  });

  it("loads the next Canvas only after the Canvas being left has been saved", async () => {
    const leavingSave = deferred();
    mocks.actions.saveDoc.mockReturnValueOnce(leavingSave.promise);
    renderCanvas();

    mocks.state.revision = 1;
    fireEvent.change(screen.getByRole("textbox", { name: "canvas.renameCanvas" }), {
      target: { value: "Map edited" },
    });

    await act(async () => {
      navigateTo.current?.("/canvas/canvas-2");
    });

    expect(mocks.actions.saveDoc).toHaveBeenCalled();
    expect(mocks.actions.loadCanvas).not.toHaveBeenCalledWith("canvas-2");

    await act(async () => {
      leavingSave.resolve(null);
      await leavingSave.promise;
    });

    await waitFor(() => expect(mocks.actions.loadCanvas).toHaveBeenCalledWith("canvas-2"));
  });

  it("lists the canvas tool shortcuts as bound once the canvas is ready", () => {
    Object.assign(mocks.state, { toolMode: "textBox" });
    renderCanvas();

    expect(boundIds()).toEqual(
      expect.arrayContaining([
        "canvas.toolSelect",
        "canvas.toolPen",
        "canvas.toolEraser",
        "canvas.addTextNode",
        "canvas.addLabel",
        "canvas.addReference",
        "canvas.placeArmedTool",
        "canvas.editTextNode",
        "common.zoomIn",
        "common.zoomOut",
        "canvas.fitView",
        "canvas.lock",
      ])
    );
  });

  it("binds the Enter placement only while a placement tool is armed", () => {
    const { unmount } = renderCanvas();
    expect(boundIds()).not.toContain("canvas.placeArmedTool");
    unmount();

    Object.assign(mocks.state, { toolMode: "reference" });
    renderCanvas();
    expect(boundIds()).toContain("canvas.placeArmedTool");
  });

  it("disables built-in deletion and synchronizes React Flow node selection to the store", () => {
    renderCanvas();
    expect(mocks.flowProps.current?.deleteKeyCode).toBeNull();
    expect(mocks.flowProps.current?.connectionMode).toBe("loose");
    act(() => {
      const onSelectionChange = mocks.flowProps.current?.onSelectionChange as (
        value: Record<string, unknown>
      ) => void;
      onSelectionChange({ nodes: [{ id: "node" }], edges: [] });
    });
    expect(mocks.actions.selectNode).toHaveBeenCalledWith("node");
    act(() => {
      const onSelectionChange = mocks.flowProps.current?.onSelectionChange as (
        value: Record<string, unknown>
      ) => void;
      onSelectionChange({ nodes: [], edges: [{ id: "edge" }] });
    });
    expect(mocks.actions.selectEdge).not.toHaveBeenCalled();
  });

  it("arms the Text Box tool from the floating panel without placing anything", () => {
    renderCanvas();
    fireEvent.click(screen.getByRole("button", { name: "canvas.addTextBox" }));

    expect(mocks.actions.setToolMode).toHaveBeenCalledWith("textBox");
    expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
    expect(mocks.actions.addNode).not.toHaveBeenCalled();
  });

  it("records a keyboard arrow key as one live move so the node persists", () => {
    renderCanvas();
    mocks.actions.beginLiveChange.mockClear();
    mocks.actions.endLiveChange.mockClear();

    act(() => {
      const onNodesChange = mocks.flowProps.current?.onNodesChange as (
        changes: Record<string, unknown>[]
      ) => void;
      onNodesChange([{ type: "position", id: "node", position: { x: 5, y: 0 }, dragging: false }]);
    });

    expect(mocks.actions.beginLiveChange).toHaveBeenCalledTimes(1);
    expect(mocks.actions.moveNodeLive).toHaveBeenCalledWith("node", { x: 5, y: 0 });
    expect(mocks.actions.endLiveChange).toHaveBeenCalledTimes(1);
  });

  it("snaps a drag to a nearby node and drops the guide on drag stop", () => {
    renderCanvas();
    mocks.state.liveBaseDoc = { nodes: [] };
    act(() => useSnapGuides.setState({ guideX: null, guideY: null, altHeld: false }));

    act(() => {
      const onNodesChange = mocks.flowProps.current?.onNodesChange as (
        changes: Record<string, unknown>[]
      ) => void;
      onNodesChange([{ type: "position", id: "node", position: { x: 97, y: 0 }, dragging: true }]);
    });

    expect(mocks.actions.moveNodeLive).toHaveBeenCalledWith("node", { x: 100, y: 0 });
    expect(useSnapGuides.getState().guideX).toBe(200);

    act(() => {
      const onNodeDragStop = mocks.flowProps.current?.onNodeDragStop as () => void;
      onNodeDragStop();
    });

    expect(useSnapGuides.getState().guideX).toBeNull();
    expect(useSnapGuides.getState().guideY).toBeNull();
    expect(screen.queryAllByTestId("canvas-snap-guide")).toHaveLength(0);
  });

  it("marks the surface moving for a node drag, so Widget frames ignore the pointer", () => {
    const { container } = renderCanvas();
    const surface = () => container.querySelector("[data-canvas-moving]");
    expect(surface()).toBeNull();

    act(() => (mocks.flowProps.current?.onNodeDragStart as () => void)?.());
    expect(surface()).not.toBeNull();

    act(() => (mocks.flowProps.current?.onNodeDragStop as () => void)?.());
    expect(surface()).toBeNull();
  });

  it("leaves a pointer drag bracketed by its own begin and end", () => {
    renderCanvas();
    mocks.actions.beginLiveChange.mockClear();
    mocks.actions.endLiveChange.mockClear();
    mocks.state.liveBaseDoc = { nodes: [] };

    act(() => {
      const onNodesChange = mocks.flowProps.current?.onNodesChange as (
        changes: Record<string, unknown>[]
      ) => void;
      onNodesChange([{ type: "position", id: "node", position: { x: 30, y: 0 }, dragging: true }]);
    });

    expect(mocks.actions.beginLiveChange).not.toHaveBeenCalled();
    expect(mocks.actions.endLiveChange).not.toHaveBeenCalled();
    expect(mocks.actions.moveNodeLive).toHaveBeenCalledWith("node", { x: 30, y: 0 });
  });

  it("opens the focused Text Box for editing from the F2 shortcut", () => {
    renderCanvas();
    const node = document.createElement("div");
    node.className = "react-flow__node react-flow__node-text";
    node.dataset.id = "node";
    node.tabIndex = 0;
    document.body.append(node);
    node.focus();

    fireEvent.keyDown(window, { key: "F2" });

    expect(mocks.actions.beginNodeEdit).toHaveBeenCalledWith("node");
    node.remove();
  });

  describe("placement tools", () => {
    function armTool(toolMode: "textBox" | "reference" | "image" | "widget") {
      Object.assign(mocks.state, { toolMode });
    }

    beforeEach(() => {
      Object.assign(mocks.state, { selectedEdgeId: null });
    });

    function paneElement() {
      const pane = document.createElement("div");
      pane.className = "react-flow__pane";
      return pane;
    }

    function doubleClickSurface(target: Element, clientX = 40, clientY = 60) {
      const onDoubleClick = mocks.flowProps.current?.onDoubleClick as (event: {
        target: Element;
        clientX: number;
        clientY: number;
      }) => void;
      act(() => onDoubleClick({ target, clientX, clientY }));
    }

    it("arms Text Box with T and Note Reference with N from the keyboard", async () => {
      const user = userEvent.setup();
      renderCanvas();

      await user.keyboard("t");
      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("textBox");

      await user.keyboard("n");
      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("reference");
    });

    it("arms the image tool with I from the keyboard", async () => {
      const user = userEvent.setup();
      renderCanvas();

      await user.keyboard("i");

      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("image");
    });

    it("opens the image dialog for the view center with the second Enter", async () => {
      const user = userEvent.setup();
      armTool("image");
      renderCanvas();

      await user.keyboard("{Enter}");

      expect(mocks.actions.openImageDialog).toHaveBeenCalledWith({
        kind: "place",
        position: { x: 24, y: 24 },
      });
      expect(mocks.state.imageDialog).toEqual({ kind: "place", position: { x: 24, y: 24 } });
      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("select");
      expect(mocks.actions.addNode).not.toHaveBeenCalled();
      expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
    });

    it("places nothing when the image dialog is dismissed with Escape", async () => {
      const user = userEvent.setup();
      Object.assign(mocks.state, {
        imageDialog: { kind: "place", position: { x: 24, y: 24 } },
      });
      renderCanvas();

      await screen.findByRole("dialog", { name: "canvas.addImage" });
      await user.keyboard("{Escape}");

      expect(mocks.actions.closeImageDialog).toHaveBeenCalled();
      expect(mocks.actions.addNode).not.toHaveBeenCalled();
    });

    it("places an armed Text Box at the view center with the second Enter, stepping out by 24 when the center is occupied", async () => {
      const user = userEvent.setup();
      armTool("textBox");
      renderCanvas();

      await user.keyboard("{Enter}");

      expect(mocks.actions.placeTextBox).toHaveBeenCalledTimes(1);
      const placed = mocks.actions.placeTextBox.mock.calls[0][0];
      expect(placed).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          kind: "text",
          html: "<p></p>",
          position: { x: 24, y: 24 },
        })
      );
      expect(placed).not.toHaveProperty("width");
    });

    it("places an armed Label at the view center and types straight into it", async () => {
      const user = userEvent.setup();
      mocks.actions.placeLabel.mockImplementation((node: LabelCanvasNode) => {
        const doc = mocks.state.doc as { nodes: LabelCanvasNode[] };
        Object.assign(mocks.state, {
          doc: { ...doc, nodes: [...doc.nodes, node] },
          editingNodeId: node.id,
          toolMode: "select",
        });
      });
      mocks.actions.commitLabelText.mockImplementation((id: string, text: string) => {
        const doc = mocks.state.doc as { nodes: LabelCanvasNode[] };
        const nodes = text.trim()
          ? doc.nodes.map((node) => (node.id === id ? { ...node, text } : node))
          : doc.nodes.filter((node) => node.id !== id);
        Object.assign(mocks.state, { doc: { ...doc, nodes } });
      });
      const { unmount } = renderCanvas();

      await user.click(screen.getByRole("button", { name: "canvas.addLabel" }));
      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("label");

      unmount();
      Object.assign(mocks.state, { toolMode: "label" });
      renderCanvas();

      await user.keyboard("{Enter}");

      expect(mocks.actions.placeLabel).toHaveBeenCalledTimes(1);
      const placed = mocks.actions.placeLabel.mock.calls[0][0] as LabelCanvasNode;
      expect(placed).toEqual({
        id: expect.any(String),
        kind: "label",
        text: "",
        font: FONT_FAMILIES[0],
        size: 32,
        weight: "normal",
        align: "left",
        sizing: "auto",
        width: 1,
        bend: 0,
        rotation: 0,
        position: { x: 24, y: 24 },
      });
      expect(storedLabel(placed.id)).toEqual(placed);
      expect(mocks.state.editingNodeId).toBe(placed.id);

      render(labelFlowNode(placed));
      const textbox = screen.getByRole("textbox", { name: "canvas.labelText" });
      expect(textbox).toHaveFocus();

      await user.keyboard("Title");
      expect(textbox).toHaveValue("Title");

      await user.keyboard("{Escape}");
      expect(storedLabel(placed.id)?.text).toBe("Title");
    });

    it("uses the last picked font for a placed Label", async () => {
      const user = userEvent.setup();
      Object.assign(mocks.state, { toolMode: "label", lastLabelFont: "Garamond" });
      renderCanvas();

      await user.keyboard("{Enter}");

      expect(mocks.actions.placeLabel).toHaveBeenCalledTimes(1);
      expect(mocks.actions.placeLabel.mock.calls[0][0]).toEqual(
        expect.objectContaining({ kind: "label", font: "Garamond" })
      );
    });

    it("leaves Enter to a focused toolbar button while a tool is armed", async () => {
      const user = userEvent.setup();
      armTool("textBox");
      renderCanvas();

      screen.getByRole("button", { name: "canvas.zoomIn" }).focus();
      await user.keyboard("{Enter}");

      expect(mocks.flowActions.zoomIn).toHaveBeenCalledTimes(1);
      expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
    });

    it("leaves Enter to a focused control the Canvas does not know about", async () => {
      const user = userEvent.setup();
      armTool("textBox");
      renderCanvas();
      const tab = document.createElement("div");
      tab.setAttribute("role", "tab");
      tab.tabIndex = 0;
      document.body.append(tab);

      tab.focus();
      await user.keyboard("{Enter}");
      tab.remove();

      expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
    });

    it("does nothing on Enter while Select is active", async () => {
      const user = userEvent.setup();
      renderCanvas();

      await user.keyboard("{Enter}");

      expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
    });

    it("cancels an armed tool with Escape and keeps the selection", async () => {
      const user = userEvent.setup();
      armTool("textBox");
      renderCanvas();

      await user.keyboard("{Escape}");

      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("select");
      expect(mocks.actions.clearSelection).not.toHaveBeenCalled();
    });

    it("clears the selection with Escape when no tool is armed", async () => {
      const user = userEvent.setup();
      renderCanvas();

      await user.keyboard("{Escape}");

      expect(mocks.actions.clearSelection).toHaveBeenCalledTimes(1);
    });

    it("places a Text Box where the pane is double clicked in Select", () => {
      renderCanvas();

      doubleClickSurface(paneElement(), 40, 60);

      expect(mocks.actions.placeTextBox).toHaveBeenCalledTimes(1);
      const placed = mocks.actions.placeTextBox.mock.calls[0][0];
      expect(placed).toEqual(
        expect.objectContaining({ kind: "text", html: "<p></p>", position: { x: 40, y: 60 } })
      );
      expect(placed).not.toHaveProperty("width");
    });

    it("ignores a double click on something other than the pane", () => {
      renderCanvas();

      doubleClickSurface(document.createElement("div"));

      expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
    });

    it.each(["pen", "eraser"] as const)(
      "ignores a pane double click while %s is active",
      (mode) => {
        Object.assign(mocks.state, { toolMode: mode });
        renderCanvas();

        doubleClickSurface(paneElement());

        expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
      }
    );

    it("ignores a pane double click while the canvas is locked", () => {
      Object.assign(mocks.state, { interactivityLocked: true });
      renderCanvas();

      doubleClickSurface(paneElement());

      expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
    });

    it("ignores a pane double click while the canvas is read-only", () => {
      Object.assign(mocks.state, { editorReadOnly: true });
      renderCanvas();

      doubleClickSurface(paneElement());

      expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
    });

    it("drops back to Select when the canvas turns read-only with a tool armed", () => {
      Object.assign(mocks.state, { toolMode: "textBox", editorReadOnly: true });
      renderCanvas();

      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("select");
    });

    it("opens the reference picker on Enter and places the chosen note there", async () => {
      const user = userEvent.setup();
      vi.spyOn(noteReferenceSource, "list").mockResolvedValue([
        { id: "note-1", title: "Chapter notes" },
      ]);
      vi.spyOn(noteReferenceSource, "resolve").mockResolvedValue({});
      vi.spyOn(noteReferenceSource, "subscribe").mockReturnValue(() => {});
      const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
      armTool("reference");
      renderCanvas();

      await user.keyboard("{Enter}");

      const dialog = await screen.findByRole("dialog", { name: "canvas.addReference" });
      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("select");

      const option = await within(dialog).findByRole("option", { name: "Chapter notes" });
      act(() => option.focus());
      await user.keyboard("{Enter}");

      expect(mocks.actions.addNode).toHaveBeenCalledWith(
        expect.objectContaining({
          id: expect.any(String),
          kind: "reference",
          source: "note",
          targetId: "note-1",
          label: "Chapter notes",
          position: { x: 24, y: 24 },
        })
      );
      const added = mocks.actions.addNode.mock.calls[0][0];
      expect(mocks.actions.selectNode).toHaveBeenCalledWith(added.id);
      expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
      expect(debug).toHaveBeenCalledWith("[canvas] reference placed", {
        source: "note",
        result: "placed",
      });
      vi.restoreAllMocks();
    });

    it("places nothing when the reference picker is cancelled with Escape", async () => {
      const user = userEvent.setup();
      vi.spyOn(noteReferenceSource, "list").mockResolvedValue([
        { id: "note-1", title: "Chapter notes" },
      ]);
      vi.spyOn(noteReferenceSource, "resolve").mockResolvedValue({});
      vi.spyOn(noteReferenceSource, "subscribe").mockReturnValue(() => {});
      armTool("reference");
      renderCanvas();

      await user.keyboard("{Enter}");
      await screen.findByRole("dialog", { name: "canvas.addReference" });
      await user.keyboard("{Escape}");

      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "canvas.addReference" })
        ).not.toBeInTheDocument()
      );
      expect(mocks.actions.addNode).not.toHaveBeenCalled();
      expect(mocks.actions.placeTextBox).not.toHaveBeenCalled();
      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("select");
      vi.restoreAllMocks();
    });

    it("arms the widget tool from the canvas.addWidget command", async () => {
      renderCanvas();

      expect(await runCommand("canvas.addWidget", { source: "voice" })).toBe("ran");
      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("widget");
    });

    async function pickTemplate(user: ReturnType<typeof userEvent.setup>, labelKey: string) {
      const dialog = await screen.findByRole("dialog", { name: "canvas.widgetPickerTitle" });
      const button = within(dialog).getByRole("button", { name: labelKey });
      while (document.activeElement !== button) await user.tab();
      await user.keyboard("{Enter}");
    }

    function templateLabelKey(id: (typeof WIDGET_TEMPLATES)[number]["id"]) {
      return `canvas.widgetTemplate${id.charAt(0).toUpperCase()}${id.slice(1)}`;
    }

    it.each(WIDGET_TEMPLATES)(
      "places the $id Widget template at the stored position and opens the risk notice",
      async (template) => {
        const user = userEvent.setup();
        armTool("widget");
        renderCanvas();

        await user.keyboard("{Enter}");
        await pickTemplate(user, templateLabelKey(template.id));

        expect(mocks.actions.addNode).toHaveBeenCalledTimes(1);
        expect(mocks.actions.addNode).toHaveBeenCalledWith({
          id: expect.any(String),
          kind: "widget",
          position: { x: 24, y: 24 },
          html: template.html,
          width: template.width,
          height: template.height,
          live: template.live,
          permissions: { ...WIDGET_NO_PERMISSIONS },
          storage: {},
        });
        const placed = mocks.actions.addNode.mock.calls[0][0];
        expect(mocks.actions.selectNode).toHaveBeenCalledWith(placed.id);
        expect(mocks.actions.setToolMode).toHaveBeenCalledWith("select");
        await screen.findByRole("dialog", { name: "canvas.widgetRiskTitle" });
      }
    );

    it("opens no risk notice after a widget insert once it was dismissed", async () => {
      const user = userEvent.setup();
      useSettingsStore.setState({ widgetRiskNoticeDismissed: true });
      armTool("widget");
      renderCanvas();

      await user.keyboard("{Enter}");
      await pickTemplate(user, templateLabelKey("blank"));

      expect(mocks.actions.addNode).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByRole("dialog", { name: "canvas.widgetRiskTitle" })
      ).not.toBeInTheDocument();
    });

    it("places nothing when the Widget template picker is cancelled with Escape", async () => {
      const user = userEvent.setup();
      armTool("widget");
      renderCanvas();

      await user.keyboard("{Enter}");
      await screen.findByRole("dialog", { name: "canvas.widgetPickerTitle" });
      await user.keyboard("{Escape}");

      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "canvas.widgetPickerTitle" })
        ).not.toBeInTheDocument()
      );
      expect(mocks.actions.addNode).not.toHaveBeenCalled();
      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("select");
    });

    it("drops the widget tool back to Select when the canvas turns read-only", () => {
      Object.assign(mocks.state, { toolMode: "widget", editorReadOnly: true });
      renderCanvas();

      expect(mocks.actions.setToolMode).toHaveBeenCalledWith("select");
    });
  });

  describe("pasting an image", () => {
    const imageFile = () => new File(["png"], "cat.png", { type: "image/png" });

    function imageClipboard(file: File): DataTransfer {
      return {
        files: [file] as unknown as FileList,
        items: [
          { kind: "file", type: file.type, getAsFile: () => file } as DataTransferItem,
        ] as unknown as DataTransferItemList,
        types: ["Files"],
        getData: () => "",
      } as unknown as DataTransfer;
    }

    beforeEach(() => {
      mockEncode.mockReset();
      mockReadCopiedImageFile.mockReset();
      mockReadCopiedImageFile.mockResolvedValue(null);
    });

    it("places the pasted image at the viewport center and selects it", async () => {
      const user = userEvent.setup();
      mockEncode.mockResolvedValue({ src: "data:image/jpeg;base64,NEW", width: 640, height: 320 });
      renderCanvas();

      await user.paste(imageClipboard(imageFile()));

      await waitFor(() => expect(mocks.actions.addNode).toHaveBeenCalledTimes(1));
      expect(mockEncode).toHaveBeenCalledWith(expect.any(File));
      const added = mocks.actions.addNode.mock.calls[0][0];
      expect(added).toEqual({
        id: expect.any(String),
        kind: "image",
        src: "data:image/jpeg;base64,NEW",
        width: 320,
        height: 160,
        position: { x: 0, y: 0 },
        fileName: "cat.png",
      });
      expect(mocks.actions.selectNode).toHaveBeenCalledWith(added.id);
    });

    function copiedFileClipboard(): DataTransfer {
      return {
        files: [] as unknown as FileList,
        items: [
          { kind: "string", type: "text/uri-list", getAsFile: () => null } as DataTransferItem,
        ] as unknown as DataTransferItemList,
        types: ["text/uri-list"],
        getData: () => "",
      } as unknown as DataTransfer;
    }

    it("places the image file a file manager copied", async () => {
      const user = userEvent.setup();
      mockEncode.mockResolvedValue({ src: "data:image/png;base64,OS", width: 640, height: 320 });
      mockReadCopiedImageFile.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
      renderCanvas();

      await user.paste(copiedFileClipboard());

      await waitFor(() => expect(mocks.actions.addNode).toHaveBeenCalledTimes(1));
      expect(mockReadCopiedImageFile).toHaveBeenCalledTimes(1);
      expect(mockEncode).toHaveBeenCalledWith(expect.any(Blob));
      const added = mocks.actions.addNode.mock.calls[0][0];
      expect(added).toEqual({
        id: expect.any(String),
        kind: "image",
        src: "data:image/png;base64,OS",
        width: 320,
        height: 160,
        position: { x: 0, y: 0 },
      });
      expect(mocks.actions.selectNode).toHaveBeenCalledWith(added.id);
    });

    it("places the picture WebKitGTK pastes natively when the event carries no data", async () => {
      const picture = new Blob(["png"], { type: "image/png" });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ blob: async () => picture }))
      );
      mockEncode.mockResolvedValue({ src: "data:image/png;base64,PIC", width: 640, height: 320 });
      renderCanvas();
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", {
        value: { files: [], items: [], types: [], getData: () => "" },
      });

      act(() => {
        document.body.dispatchEvent(event);
        const img = document.createElement("img");
        img.setAttribute("src", "blob:http://localhost/1");
        (document.activeElement as HTMLElement).append(img);
      });

      await waitFor(() => expect(mocks.actions.addNode).toHaveBeenCalledTimes(1));
      expect(mockEncode).toHaveBeenCalledWith(picture);
      expect(mocks.actions.addNode.mock.calls[0][0]).toMatchObject({
        kind: "image",
        src: "data:image/png;base64,PIC",
      });
      vi.unstubAllGlobals();
    });

    it("places nothing and reports nothing when no clipboard holds an image", async () => {
      const user = userEvent.setup();
      const toastError = vi.spyOn(toast, "error");
      renderCanvas();

      await user.paste(copiedFileClipboard());

      await waitFor(() => expect(mockReadCopiedImageFile).toHaveBeenCalledTimes(1));
      expect(mockEncode).not.toHaveBeenCalled();
      expect(mocks.actions.addNode).not.toHaveBeenCalled();
      expect(toastError).not.toHaveBeenCalled();
      toastError.mockRestore();
    });

    it("reports an unsupported image and places nothing", async () => {
      const user = userEvent.setup();
      const toastError = vi.spyOn(toast, "error");
      mockEncode.mockRejectedValue(new CanvasImageError("unsupported"));
      renderCanvas();

      await user.paste(imageClipboard(imageFile()));

      await waitFor(() => expect(toastError).toHaveBeenCalledWith("canvas.imageUnsupported"));
      expect(mocks.actions.addNode).not.toHaveBeenCalled();
      expect(mocks.actions.selectNode).not.toHaveBeenCalled();
      toastError.mockRestore();
    });

    it("reports an image that fails to read, rather than rejecting unhandled", async () => {
      const user = userEvent.setup();
      const toastError = vi.spyOn(toast, "error");
      mockEncode.mockRejectedValue(new DOMException("read failed", "NotReadableError"));
      renderCanvas();

      await user.paste(imageClipboard(imageFile()));

      await waitFor(() => expect(toastError).toHaveBeenCalledWith("canvas.imageUnsupported"));
      expect(mocks.actions.addNode).not.toHaveBeenCalled();
      toastError.mockRestore();
    });

    it("leaves a paste that began in a Text Box even after the editor ends editing mid-event on a WebKitGTK text/uri-list paste", async () => {
      mockReadCopiedImageFile.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
      Object.assign(mocks.state, { editingNodeId: "node" });
      renderCanvas();
      const editor = document.createElement("div");
      editor.setAttribute("contenteditable", "true");
      const trailingBreak = document.createElement("br");
      editor.append(trailingBreak);
      document.body.append(editor);
      editor.focus();
      editor.addEventListener("paste", () => {
        Object.assign(mocks.state, { editingNodeId: null });
        editor.removeAttribute("contenteditable");
        editor.remove();
      });

      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", {
        value: { files: [], items: [], types: ["text/uri-list"], getData: () => "" },
      });
      act(() => {
        trailingBreak.dispatchEvent(event);
      });
      await act(async () => {});

      expect(mockReadCopiedImageFile).not.toHaveBeenCalled();
      expect(mocks.actions.addNode).not.toHaveBeenCalled();
    });

    it("places nothing while a Text Box is being edited", async () => {
      const user = userEvent.setup();
      Object.assign(mocks.state, { editingNodeId: "node" });
      renderCanvas();

      await user.paste(imageClipboard(imageFile()));

      expect(mockEncode).not.toHaveBeenCalled();
      expect(mocks.actions.addNode).not.toHaveBeenCalled();
    });
  });

  describe("pasting an HTML document", () => {
    const HTML_DOCUMENT = "<!doctype html><html><head><title>T</title></head><body></body></html>";

    function textClipboard(text: string): DataTransfer {
      return {
        files: [] as unknown as FileList,
        items: [
          { kind: "string", type: "text/plain", getAsFile: () => null } as DataTransferItem,
        ] as unknown as DataTransferItemList,
        types: ["text/plain"],
        getData: (type: string) => (type === "text/plain" ? text : ""),
      } as unknown as DataTransfer;
    }

    it("turns a pasted HTML document into a Widget and opens the risk notice", async () => {
      const user = userEvent.setup();
      renderCanvas();

      await user.paste(textClipboard(HTML_DOCUMENT));

      expect(mocks.actions.addNode).toHaveBeenCalledTimes(1);
      expect(mocks.actions.addNode).toHaveBeenCalledWith({
        id: expect.any(String),
        kind: "widget",
        position: { x: 0, y: 0 },
        html: HTML_DOCUMENT,
        width: WIDGET_DEFAULT_SIZE.width,
        height: WIDGET_DEFAULT_SIZE.height,
        live: false,
        permissions: { ...WIDGET_NO_PERMISSIONS },
        storage: {},
      });
      const placed = mocks.actions.addNode.mock.calls[0][0];
      expect(mocks.actions.selectNode).toHaveBeenCalledWith(placed.id);
      await screen.findByRole("dialog", { name: "canvas.widgetRiskTitle" });
    });

    it("opens no risk notice after pasting a Widget once it was dismissed", async () => {
      const user = userEvent.setup();
      useSettingsStore.setState({ widgetRiskNoticeDismissed: true });
      renderCanvas();

      await user.paste(textClipboard(HTML_DOCUMENT));

      expect(mocks.actions.addNode).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByRole("dialog", { name: "canvas.widgetRiskTitle" })
      ).not.toBeInTheDocument();
    });

    it("adds no Widget for markup that is not a full document", async () => {
      const user = userEvent.setup();
      renderCanvas();

      await user.paste(textClipboard("<p>hi</p>"));

      expect(mocks.actions.addNode).not.toHaveBeenCalled();
      expect(mocks.actions.selectNode).not.toHaveBeenCalled();
    });

    it("adds no Widget while a Text Box is being edited", async () => {
      const user = userEvent.setup();
      Object.assign(mocks.state, { editingNodeId: "node" });
      renderCanvas();

      await user.paste(textClipboard(HTML_DOCUMENT));

      expect(mocks.actions.addNode).not.toHaveBeenCalled();
      expect(mocks.actions.selectNode).not.toHaveBeenCalled();
    });
  });

  describe("dropping image files", () => {
    const imageFile = (name: string) => new File(["png"], name, { type: "image/png" });

    function fileTransfer(files: File[]): DataTransfer {
      return {
        files: files as unknown as FileList,
        items: files.map(
          (file) => ({ kind: "file", type: file.type, getAsFile: () => file }) as DataTransferItem
        ) as unknown as DataTransferItemList,
        types: ["Files"],
        getData: () => "",
        dropEffect: "none",
      } as unknown as DataTransfer;
    }

    function dragEvent(type: string, files: File[], at = { x: 100, y: 200 }): Event {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { value: fileTransfer(files) });
      Object.defineProperty(event, "clientX", { value: at.x });
      Object.defineProperty(event, "clientY", { value: at.y });
      return event;
    }

    function dropOnSurface(event: Event) {
      act(() => {
        screen.getByTestId("react-flow").dispatchEvent(event);
      });
    }

    beforeEach(() => {
      mockEncode.mockReset();
    });

    it("places every dropped image cascaded from the drop point, in one history step", async () => {
      const toastError = vi.spyOn(toast, "error");
      mockEncode.mockImplementation(async (source: Blob) => {
        if (source.type !== "image/png") throw new CanvasImageError("unsupported");
        return { src: "data:image/png;base64,DROP", width: 640, height: 320 };
      });
      Object.assign(mocks.state, { past: [{ nodes: [], edges: [] }] });
      renderCanvas();

      dropOnSurface(
        dragEvent("drop", [
          imageFile("one.png"),
          new File(["notes"], "notes.txt", { type: "text/plain" }),
          imageFile("two.png"),
        ])
      );

      await waitFor(() => expect(mocks.actions.addNodes).toHaveBeenCalledTimes(1));
      const added = mocks.actions.addNodes.mock.calls[0][0] as Array<{
        id: string;
        position: { x: number; y: number };
        fileName?: string;
      }>;
      expect(added).toHaveLength(2);
      expect(added[0]).toMatchObject({
        kind: "image",
        src: "data:image/png;base64,DROP",
        position: { x: 100, y: 200 },
        fileName: "one.png",
      });
      expect(added[1].position).toEqual({ x: 124, y: 224 });
      expect(added[1].fileName).toBe("two.png");
      expect(mocks.actions.selectNode).toHaveBeenCalledWith(added[1].id);
      await waitFor(() => expect(toastError).toHaveBeenCalledWith("canvas.dropSkipped"));
      expect(mockT).toHaveBeenCalledWith("canvas.dropSkipped", { count: 1 });

      fireEvent.click(screen.getByRole("button", { name: "canvas.undo" }));
      expect(mocks.actions.undo).toHaveBeenCalledTimes(1);
      expect(mocks.actions.addNodes).toHaveBeenCalledTimes(1);
      toastError.mockRestore();
    });

    it("places nothing while the Canvas is read-only", async () => {
      mockEncode.mockResolvedValue({ src: "data:image/png;base64,DROP", width: 640, height: 320 });
      Object.assign(mocks.state, { editorReadOnly: true });
      renderCanvas();

      dropOnSurface(dragEvent("drop", [imageFile("one.png")]));
      await act(async () => {});

      expect(mockEncode).not.toHaveBeenCalled();
      expect(mocks.actions.addNodes).not.toHaveBeenCalled();
      expect(mocks.actions.selectNode).not.toHaveBeenCalled();
    });

    it("claims a drop onto a Text Box's editor, so the editor never inlines it", async () => {
      mockEncode.mockResolvedValue({ src: "data:image/png;base64,DROP", width: 640, height: 320 });
      renderCanvas();
      const editor = document.createElement("div");
      editor.setAttribute("contenteditable", "true");
      const editorDrop = vi.fn();
      editor.addEventListener("drop", editorDrop);
      screen.getByTestId("react-flow").appendChild(editor);

      act(() => {
        editor.dispatchEvent(dragEvent("drop", [imageFile("one.png")]));
      });

      await waitFor(() => expect(mocks.actions.addNodes).toHaveBeenCalledTimes(1));
      expect(editorDrop).not.toHaveBeenCalled();
    });

    it("accepts a file drag over the surface", () => {
      renderCanvas();
      const event = dragEvent("dragover", [imageFile("one.png")]);

      dropOnSurface(event);

      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe("Connect to…", () => {
    function withTwoNodes(overrides: Record<string, unknown> = {}) {
      const doc = {
        ...(mocks.state.doc as Record<string, unknown>),
        nodes: [
          { id: "node", kind: "text", html: "<p>Idea</p>", position: { x: 0, y: 0 } },
          { id: "other", kind: "text", html: "<p>Second thought</p>", position: { x: 300, y: 0 } },
          { id: "third", kind: "text", html: "<p>Third</p>", position: { x: 0, y: 300 } },
        ],
        edges: [],
      };
      Object.assign(mocks.state, {
        doc,
        selectedNodeId: "node",
        selectedEdgeId: null,
        ...overrides,
      });
    }

    it("opens the picker for the selected node from the side panel by keyboard", async () => {
      const user = userEvent.setup();
      withTwoNodes();
      renderCanvas();

      const button = screen.getByRole("button", { name: "canvas.connectTo" });
      button.focus();
      await user.keyboard("{Enter}");

      expect(mocks.actions.openConnectPicker).toHaveBeenCalledWith("node");
    });

    it("hides the side-panel entry when nothing is selected or the canvas is locked", () => {
      withTwoNodes({ selectedNodeId: null });
      const { unmount } = renderCanvas();
      expect(screen.queryByRole("button", { name: "canvas.connectTo" })).toBeNull();
      unmount();

      withTwoNodes({ interactivityLocked: true });
      renderCanvas();
      expect(screen.queryByRole("button", { name: "canvas.connectTo" })).toBeNull();
    });

    it("connects to a searched node with the keyboard", async () => {
      const user = userEvent.setup();
      withTwoNodes({ connectSourceNodeId: "node" });
      renderCanvas();

      const dialog = await screen.findByRole("dialog", { name: "canvas.connectFrom" });
      expect(dialog).toHaveTextContent("Second thought");
      expect(dialog).toHaveTextContent("Third");
      await waitFor(() =>
        expect(screen.getByRole("textbox", { name: "canvas.searchNodesPlaceholder" })).toHaveFocus()
      );
      await user.keyboard("second");
      expect(dialog).not.toHaveTextContent("Third");
      await user.tab();
      expect(screen.getByRole("button", { name: "Second thought" })).toHaveFocus();
      await user.keyboard("{Enter}");

      expect(mocks.actions.connectNodes).toHaveBeenCalledWith("node", "other");
      expect(mocks.actions.closeConnectPicker).toHaveBeenCalled();
    });

    it("leaves out nodes it is already connected to, and closes with Escape", async () => {
      const user = userEvent.setup();
      withTwoNodes({ connectSourceNodeId: "node" });
      (mocks.state.doc as { edges: unknown[] }).edges = [
        { id: "e", source: "other", target: "node" },
      ];
      renderCanvas();

      const dialog = await screen.findByRole("dialog", { name: "canvas.connectFrom" });
      expect(dialog).not.toHaveTextContent("Second thought");
      expect(dialog).toHaveTextContent("Third");
      await user.keyboard("{Escape}");

      expect(mocks.actions.closeConnectPicker).toHaveBeenCalled();
      expect(mocks.actions.connectNodes).not.toHaveBeenCalled();
    });
  });

  it("turns a React Flow keyboard node selection into a store selection", async () => {
    const { NodeChangeset } =
      await vi.importActual<typeof import("@xyflow/react")>("@xyflow/react");
    renderCanvas();
    const onNodesChange = mocks.flowProps.current?.onNodesChange as (
      changes: InstanceType<typeof NodeChangeset>
    ) => void;

    act(() => {
      onNodesChange(new NodeChangeset([{ type: "select", id: "node", selected: true }]));
    });
    expect(mocks.actions.selectNode).toHaveBeenCalledWith("node");

    mocks.state.selectedNodeId = "node";
    act(() => {
      onNodesChange(new NodeChangeset([{ type: "select", id: "node", selected: false }]));
    });
    expect(mocks.actions.clearSelection).toHaveBeenCalled();
  });

  it("turns a React Flow keyboard edge selection into a store selection", () => {
    renderCanvas();
    const onEdgesChange = mocks.flowProps.current?.onEdgesChange as (
      changes: Record<string, unknown>[]
    ) => void;

    act(() => {
      onEdgesChange([{ type: "select", id: "edge", selected: true }]);
    });
    expect(mocks.actions.selectEdge).toHaveBeenCalledWith("edge");
  });

  it("selects a node on click", () => {
    renderCanvas();
    act(() => {
      const onNodeClick = mocks.flowProps.current?.onNodeClick as (
        event: Record<string, unknown>,
        node: { id: string }
      ) => void;
      onNodeClick({}, { id: "node" });
    });
    expect(mocks.actions.selectNode).toHaveBeenCalledWith("node");
  });

  it("selects an edge on click and clears selection on pane click", () => {
    renderCanvas();
    const stopPropagation = vi.fn();
    act(() => {
      const onEdgeClick = mocks.flowProps.current?.onEdgeClick as (
        event: { stopPropagation: () => void },
        edge: { id: string }
      ) => void;
      onEdgeClick({ stopPropagation }, { id: "edge" });
    });
    expect(stopPropagation).toHaveBeenCalled();
    expect(mocks.actions.selectEdge).toHaveBeenCalledWith("edge");
    act(() => {
      const onPaneClick = mocks.flowProps.current?.onPaneClick as () => void;
      onPaneClick();
    });
    expect(mocks.actions.clearSelection).toHaveBeenCalled();
  });

  it("keeps the Canvas title focused on an IME Enter and blurs on a plain one", () => {
    renderCanvas();
    const title = screen.getByRole("textbox", { name: "canvas.renameCanvas" });
    act(() => title.focus());
    fireEvent.change(title, { target: { value: "Atlas" } });

    fireEvent.keyDown(title, { key: "Enter", isComposing: true });
    fireEvent.keyDown(title, { key: "Enter", keyCode: 229 });
    expect(title).toHaveFocus();
    expect(mocks.actions.renameCanvas).not.toHaveBeenCalled();

    fireEvent.keyDown(title, { key: "Enter" });
    expect(title).not.toHaveFocus();
    expect(mocks.actions.renameCanvas).toHaveBeenCalledWith("canvas-1", "Atlas");
  });

  it("shows the title overflow ellipsis only while the title is unfocused", () => {
    renderCanvas();
    const title = screen.getByRole("textbox", { name: "canvas.renameCanvas" });
    Object.defineProperties(title, {
      scrollWidth: { configurable: true, value: 300 },
      clientWidth: { configurable: true, value: 120 },
    });

    fireEvent.change(title, { target: { value: "A very long canvas title" } });
    expect(screen.getByText("…")).toBeInTheDocument();

    act(() => title.focus());
    expect(screen.queryByText("…")).not.toBeInTheDocument();

    act(() => title.blur());
    expect(screen.getByText("…")).toBeInTheDocument();
  });

  it("uses editor-safe delete and undo shortcuts", () => {
    renderCanvas();
    fireEvent.keyDown(window, { key: "Backspace" });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(mocks.actions.deleteSelection).toHaveBeenCalledTimes(1);
    expect(mocks.actions.undo).toHaveBeenCalledTimes(1);

    const title = screen.getByLabelText("canvas.renameCanvas");
    fireEvent.keyDown(title, { key: "Backspace" });
    expect(mocks.actions.deleteSelection).toHaveBeenCalledTimes(1);
  });

  it("updates the selected edge label and directed flag", () => {
    renderCanvas();
    const label = screen.getByLabelText("canvas.edgeLabel");
    fireEvent.change(label, { target: { value: "New label" } });
    fireEvent.blur(label);
    fireEvent.click(screen.getByRole("switch"));
    expect(mocks.actions.updateEdge).toHaveBeenCalledWith("edge", { label: "New label" });
    expect(mocks.actions.updateEdge).toHaveBeenCalledWith("edge", { directed: true });
  });

  it("sends the selected edge's thickness and line style picks to the store by keyboard", async () => {
    const user = userEvent.setup();
    renderCanvas();
    act(() =>
      screen.getByRole("radio", { name: "canvas.connectionThicknessOptions.thin" }).focus()
    );
    await user.keyboard("{ArrowRight}");
    act(() => screen.getByRole("radio", { name: "canvas.lineStyles.solid" }).focus());
    await user.keyboard("{ArrowRight}");
    expect(mocks.actions.updateEdge).toHaveBeenCalledWith("edge", { width: 2 });
    expect(mocks.actions.updateEdge).toHaveBeenCalledWith("edge", { lineStyle: "dashed" });
  });

  it("gives an uncolored arrowhead the theme's line color", () => {
    renderCanvas();
    expect(mocks.flowProps.current?.defaultMarkerColor).toBe("var(--xy-edge-stroke-default)");
  });

  it("dismisses the edge inspector from its close button", () => {
    renderCanvas();
    fireEvent.click(screen.getByRole("button", { name: "common.close" }));
    expect(mocks.actions.clearSelection).toHaveBeenCalledTimes(1);
  });

  it("dismisses the edge inspector on Escape while focus is inside it", () => {
    renderCanvas();
    fireEvent.keyDown(screen.getByLabelText("canvas.edgeLabel"), { key: "Escape" });
    expect(mocks.actions.clearSelection).toHaveBeenCalledTimes(1);
  });

  it("keeps the floating tool column and the edge inspector each scrollable in short heights", () => {
    const { rerender } = renderCanvas();
    const toolbar = screen.getByRole("toolbar", { name: "canvas.tools" });
    const beltSlot = toolbar.parentElement;
    const toolArea = beltSlot?.parentElement?.parentElement;
    const column = toolArea?.parentElement;
    expect(toolbar.closest("main")?.className).toContain("@container");
    expect(beltSlot?.className).toContain("@max-[640px]:absolute");
    expect(beltSlot?.className).toContain("@max-[640px]:bottom-0");
    expect(beltSlot?.className).toContain("@max-[640px]:left-0");
    expect(column?.className).toContain("inset-y-4");
    expect(column?.className).toContain("flex-col");
    expect(column?.className).toContain("@max-[640px]:pb-16");
    expect(toolArea?.className).toContain("min-h-24");
    expect(toolArea?.className).toContain("flex-1");
    expect(toolArea?.className).toContain("overflow-y-auto");

    const closeButton = screen.getByRole("button", { name: "common.close" });
    const inspector = closeButton.parentElement?.parentElement;
    expect(inspector?.className).toContain("w-56");
    expect(inspector?.className).not.toContain("absolute");
    expect(inspector?.parentElement?.className).toContain("min-h-0");
    expect(inspector?.parentElement?.className).toContain("overflow-y-auto");
    expect(inspector?.parentElement?.parentElement).toBe(column);

    Object.assign(mocks.state, { selectedEdgeId: null });
    rerender(
      <MemoryRouter initialEntries={["/canvas/canvas-1"]}>
        <Routes>
          <Route path="/canvas/:canvasId" element={<Canvas />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.queryByRole("button", { name: "common.close" })).not.toBeInTheDocument();
  });

  it("docks the Dictation Bar below the edge inspector in the right column", () => {
    useDictationStore.setState({
      enabled: true,
      barSize: "full",
      barCollapsed: false,
      support: { supported: true },
      installed: [esFast, enFast],
      announcement: "",
      languageOverride: null,
      snapshot: {
        status: "idle",
        language: null,
        modelId: null,
        level: 0,
        hasTarget: true,
        recording: false,
      },
    });

    renderCanvas();

    const mics = document.querySelectorAll('[data-bar-part="mic"]');
    expect(mics).toHaveLength(1);
    const mic = mics[0]!;
    const closeButton = screen.getByRole("button", { name: "common.close" });
    const inspector = closeButton.parentElement?.parentElement;
    const inspectorSlot = inspector?.parentElement;

    expect(mic.parentElement?.parentElement?.parentElement).toBe(inspectorSlot?.parentElement);
    expect(inspectorSlot?.parentElement?.className).toContain("inset-y-4");
    expect(
      inspectorSlot!.compareDocumentPosition(mic) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("zooms and fits the view from the floating toolbar", () => {
    renderCanvas();
    fireEvent.click(screen.getByRole("button", { name: "canvas.zoomIn" }));
    fireEvent.click(screen.getByRole("button", { name: "canvas.zoomOut" }));
    fireEvent.click(screen.getByRole("button", { name: "canvas.fitView" }));
    expect(mocks.flowActions.zoomIn).toHaveBeenCalledTimes(1);
    expect(mocks.flowActions.zoomOut).toHaveBeenCalledTimes(1);
    expect(mocks.flowActions.fitView).toHaveBeenCalledTimes(1);
  });

  it("disables React Flow interactions when the canvas is locked", () => {
    Object.assign(mocks.state, { interactivityLocked: true });
    renderCanvas();
    expect(mocks.flowProps.current?.panOnDrag).toBe(false);
    expect(mocks.flowProps.current?.nodesDraggable).toBe(false);
    expect(mocks.flowProps.current?.elementsSelectable).toBe(false);
    expect(mocks.flowProps.current?.zoomOnScroll).toBe(false);
    expect(mocks.flowProps.current?.zoomOnPinch).toBe(false);
  });

  it("keeps React Flow's own double-click zoom off so a double click can add a Text Box", () => {
    renderCanvas();
    expect(mocks.flowProps.current?.zoomOnDoubleClick).toBe(false);
  });

  it("toggles canvas interactivity lock from the toolbar", () => {
    renderCanvas();
    fireEvent.click(screen.getByRole("button", { name: "canvas.lockInteractivity" }));
    expect(mocks.actions.toggleInteractivityLocked).toHaveBeenCalledTimes(1);
  });

  it("puts Export between Sync, scoped to Canvases, and Delete Selection", () => {
    renderCanvas();
    const syncButton = screen.getByRole("button", { name: "sync" });
    const exportButton = screen.getByRole("button", { name: "canvas.exportCanvas" });
    const deleteButton = screen.getByRole("button", { name: "canvas.deleteSelection" });

    expect(syncButtonProps.current?.defaultScope).toBe("canvases");
    expect(syncButton.nextElementSibling).toBe(exportButton);
    expect(exportButton.nextElementSibling).toBe(deleteButton);
  });

  describe("Export", () => {
    const label: LabelCanvasNode = {
      id: "label-1",
      kind: "label",
      text: "Old",
      font: FONT_FAMILIES[0],
      size: 32,
      weight: "normal",
      align: "left",
      sizing: "auto",
      width: 100,
      bend: 0,
      rotation: 0,
      position: { x: 0, y: 0 },
    };

    function editLabelOnCanvas() {
      const doc = mocks.state.doc as { nodes: unknown[] };
      Object.assign(mocks.state, { doc: { ...doc, nodes: [label] }, editingNodeId: label.id });
      mocks.actions.commitLabelText.mockImplementation((id: string, text: string) => {
        const current = mocks.state.doc as { nodes: LabelCanvasNode[] };
        const nodes = current.nodes.map((node) => (node.id === id ? { ...node, text } : node));
        Object.assign(mocks.state, { doc: { ...current, nodes } });
      });
      renderCanvas();
      render(labelFlowNode(label));
      return screen.getByRole("textbox", { name: "canvas.labelText" });
    }

    function exportedLabelText() {
      const doc = mockExportCanvasFile.mock.calls[0][1] as { nodes: LabelCanvasNode[] };
      return doc.nodes[0].text;
    }

    beforeEach(() => {
      mockExportCanvasFile.mockResolvedValue("saved");
    });

    it.each(["{Enter}", " "])(
      "%s on the header button exports the title and document on screen",
      async (key) => {
        const user = userEvent.setup();
        const success = vi.spyOn(toast, "success");
        renderCanvas();
        const title = screen.getByRole("textbox", { name: "canvas.renameCanvas" });
        await user.clear(title);
        await user.type(title, "New name");
        for (
          let step = 0;
          step < 12 && document.activeElement?.getAttribute("aria-label") !== "canvas.exportCanvas";
          step++
        ) {
          await user.tab();
        }

        await user.keyboard(key);

        expect(mockExportCanvasFile).toHaveBeenCalledTimes(1);
        expect(mockExportCanvasFile).toHaveBeenCalledWith("New name", mocks.state.doc);
        await waitFor(() => expect(success).toHaveBeenCalledWith("canvas.exportSuccess"));
      }
    );

    it("reports a failed Export and stays silent about a cancelled one", async () => {
      const user = userEvent.setup();
      const success = vi.spyOn(toast, "success");
      const error = vi.spyOn(toast, "error");
      renderCanvas();
      const button = screen.getByRole("button", { name: "canvas.exportCanvas" });

      mockExportCanvasFile.mockResolvedValueOnce("cancelled");
      await user.click(button);
      expect(error).not.toHaveBeenCalled();

      mockExportCanvasFile.mockResolvedValueOnce("failed");
      await user.click(button);
      await waitFor(() => expect(error).toHaveBeenCalledWith("canvas.exportFailed"));
      expect(success).not.toHaveBeenCalled();
    });

    it("includes the Label text still being typed when the button is clicked", async () => {
      const user = userEvent.setup();
      const textbox = editLabelOnCanvas();
      await user.clear(textbox);
      await user.type(textbox, "Typed");

      await user.click(screen.getByRole("button", { name: "canvas.exportCanvas" }));

      expect(exportedLabelText()).toBe("Typed");
    });

    it("includes the Label text still being typed when the Command runs without moving focus", async () => {
      const user = userEvent.setup();
      const textbox = editLabelOnCanvas();
      await user.clear(textbox);
      await user.type(textbox, "Typed");
      expect(textbox).toHaveFocus();

      await act(async () => {
        expect(await runCommand("canvas.exportCanvas", { source: "voice" })).toBe("ran");
      });

      expect(exportedLabelText()).toBe("Typed");
      expect(screen.getByRole("group", { name: "flow node label-1" })).toHaveFocus();
    });

    it("is off when the Canvas failed to load", () => {
      Object.assign(mocks.state, { loadState: "error", editorReadOnly: true });
      renderCanvas();
      expect(screen.getByRole("button", { name: "canvas.exportCanvas" })).toBeDisabled();
    });
  });

  it("keeps the header sync button enabled with no elements selected", () => {
    Object.assign(mocks.state, { selectedNodeId: null, selectedEdgeId: null });
    renderCanvas();
    const syncButton = screen.getByRole("button", { name: "sync" });
    const deleteButton = screen.getByRole("button", { name: "canvas.deleteSelection" });

    expect(mocks.state.selectedNodeId).toBeNull();
    expect(mocks.state.selectedEdgeId).toBeNull();
    expect(deleteButton).toBeDisabled();
    expect(syncButton).toBeEnabled();
  });

  it("renders recovery UI instead of React Flow for a corrupt document", () => {
    Object.assign(mocks.state, {
      loadState: "error",
      docLoadError: { code: "corrupt-json", message: "bad" },
      docWriteBlocked: true,
      editorReadOnly: true,
    });
    renderCanvas();
    expect(screen.getByText("canvas.corruptDocTitle")).toBeInTheDocument();
    expect(screen.queryByTestId("react-flow")).not.toBeInTheDocument();
  });
});
