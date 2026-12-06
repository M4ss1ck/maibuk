import type { ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ReactFlowProvider } from "@xyflow/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCanvasStore } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type LabelCanvasNode } from "@/features/canvas/types";

const { mockUpdateNodeInternals } = vi.hoisted(() => ({ mockUpdateNodeInternals: vi.fn() }));

vi.mock("@xyflow/react", () => ({
  Handle: () => null,
  Position: { Top: "top", Right: "right", Bottom: "bottom", Left: "left" },
  NodeResizeControl: () => null,
  ResizeControlVariant: { Line: "line", Handle: "handle" },
  ReactFlowProvider: ({ children }: { children: ReactNode }) => children,
  useUpdateNodeInternals: () => mockUpdateNodeInternals,
  // Identity transform: a client pixel is one Canvas unit in these tests. The
  // 40-pixel resize below confirms it, by landing on a 40-unit width change.
  useReactFlow: () => ({
    screenToFlowPosition: (point: { x: number; y: number }) => point,
  }),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));

const { LabelTransformHandles } = await import("@/features/canvas/nodes/LabelTransformHandles");
const { LabelNode } = await import("@/features/canvas/nodes/LabelNode");

function labelNode(patch: Partial<LabelCanvasNode> = {}): LabelCanvasNode {
  return {
    id: "label",
    kind: "label",
    text: "Label",
    font: "Inter",
    size: 24,
    weight: "normal",
    align: "left",
    sizing: "auto",
    width: 200,
    bend: 0,
    rotation: 0,
    position: { x: 100, y: 100 },
    ...patch,
  };
}

function storedLabel(): LabelCanvasNode | undefined {
  const node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === "label");
  return node?.kind === "label" ? node : undefined;
}

function renderHandles(
  node: LabelCanvasNode,
  width = 200,
  height = 48,
  bendX: number | null = null
) {
  useCanvasStore.setState({
    doc: { ...createDefaultCanvasDoc(), nodes: [node] },
    current: null,
    editorReadOnly: false,
    interactivityLocked: false,
    selectedNodeId: null,
    selectedEdgeId: null,
    editingNodeId: null,
    pristineTextBox: null,
    colorPreview: null,
    past: [],
    future: [],
    liveBaseDoc: null,
  });
  return render(
    <ReactFlowProvider>
      <LabelTransformHandles label={node} width={width} height={height} bendX={bendX} />
    </ReactFlowProvider>
  );
}

function renderSelectedLabel(node: LabelCanvasNode) {
  useCanvasStore.setState({
    doc: { ...createDefaultCanvasDoc(), nodes: [node] },
    selectedNodeId: "label",
    editingNodeId: null,
    editorReadOnly: false,
    interactivityLocked: false,
    past: [],
    future: [],
    liveBaseDoc: null,
  });
  return render(
    <ReactFlowProvider>
      <LabelNode
        {...({
          selected: true,
          data: {
            node,
            canvasId: "canvas",
            canvasTitle: "Map",
            connectedSides: {
              top: { connected: false, incoming: false, outgoing: false },
              right: { connected: false, incoming: false, outgoing: false },
              bottom: { connected: false, incoming: false, outgoing: false },
              left: { connected: false, incoming: false, outgoing: false },
            },
          },
        } as Parameters<typeof LabelNode>[0])}
      />
    </ReactFlowProvider>
  );
}

function drag(name: string, from: [number, number], to: [number, number], shiftKey = false) {
  const handle = screen.getByTestId(`label-handle-${name}`);
  fireEvent.pointerDown(handle, {
    button: 0,
    pointerId: 1,
    pointerType: "mouse",
    clientX: from[0],
    clientY: from[1],
  });
  fireEvent.pointerMove(handle, {
    pointerId: 1,
    pointerType: "mouse",
    clientX: to[0],
    clientY: to[1],
    shiftKey,
  });
  fireEvent.pointerUp(handle, { button: 0, pointerId: 1, pointerType: "mouse" });
}

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", {
    configurable: true,
    value: vi.fn(),
  });
});

describe("a Canvas Label's transform handles", () => {
  it("resizes an Auto width Label to Fixed by 40 units with one east-bar drag and one undo", () => {
    const node = labelNode();
    renderHandles(node);

    // The box centre is (200, 124); the east edge is at x = 300.
    drag("e", [300, 124], [340, 124]);

    expect(storedLabel()?.sizing).toBe("fixed");
    expect(storedLabel()?.width).toBe(240);
    expect(storedLabel()?.position).toEqual({ x: 100, y: 100 });
    expect(useCanvasStore.getState().past).toHaveLength(1);

    act(() => useCanvasStore.getState().undo());

    expect(storedLabel()?.sizing).toBe("auto");
    expect(storedLabel()?.width).toBe(200);
  });

  it("doubles size and fixed width when a south-east drag doubles the box width", () => {
    const node = labelNode({ sizing: "fixed" });
    renderHandles(node);

    // The south-east corner starts at (300, 148); a (200, 48) sweep doubles
    // both box axes, so the corner's scale factor is 2.
    drag("se", [300, 148], [500, 196]);

    expect(storedLabel()?.size).toBe(48);
    expect(storedLabel()?.width).toBe(400);
    expect(storedLabel()?.position).toEqual({ x: 100, y: 100 });
  });

  it("turns 90 degrees from above the centre to its right, and undoes it in one step", () => {
    renderHandles(labelNode());

    drag("rotate", [200, 20], [300, 124]);

    expect(storedLabel()?.rotation).toBe(90);
    expect(useCanvasStore.getState().past).toHaveLength(1);

    act(() => useCanvasStore.getState().undo());

    expect(storedLabel()?.rotation).toBe(0);
  });

  it("snaps a shifted 50-degree sweep onto the 15-degree turn step", () => {
    renderHandles(labelNode());

    // 50 degrees from straight up, before the Shift snap to 45.
    const angle = (-90 + 50) * (Math.PI / 180);
    drag("rotate", [200, 20], [200 + 100 * Math.cos(angle), 124 + 100 * Math.sin(angle)], true);

    expect(storedLabel()?.rotation).toBe(45);
  });

  it("draws seven nodrag nopan handles with no touch panning on a selected editable Label", () => {
    const node = labelNode({ sizing: "fixed" });
    useCanvasStore.setState({
      doc: { ...createDefaultCanvasDoc(), nodes: [node] },
      selectedNodeId: "label",
      editingNodeId: null,
      editorReadOnly: false,
      interactivityLocked: false,
    });
    render(
      <ReactFlowProvider>
        <LabelNode
          {...({
            selected: true,
            data: {
              node,
              canvasId: "canvas",
              canvasTitle: "Map",
              connectedSides: {
                top: { connected: false, incoming: false, outgoing: false },
                right: { connected: false, incoming: false, outgoing: false },
                bottom: { connected: false, incoming: false, outgoing: false },
                left: { connected: false, incoming: false, outgoing: false },
              },
            },
          } as Parameters<typeof LabelNode>[0])}
        />
      </ReactFlowProvider>
    );

    for (const name of ["w", "e", "nw", "ne", "se", "sw", "rotate"]) {
      const handle = screen.getByTestId(`label-handle-${name}`);
      expect(handle).toHaveAttribute("aria-hidden", "true");
      expect(handle.className).toContain("nodrag");
      expect(handle.className).toContain("nopan");
      expect(handle).toHaveStyle({ touchAction: "none" });
    }
    expect(screen.getByTestId("label-handle-e").className).toContain("cursor-ew-resize");
    expect(screen.getByTestId("label-handle-se").className).toContain("cursor-nwse-resize");
    // A turn arrow cursor, falling back to grab where the image is refused.
    expect(screen.getByTestId("label-handle-rotate").style.cursor).toMatch(
      /^url\(.+\) 12 12, grab$/
    );
  });

  it("draws no handles for a locked Label or a Label that is not selected", () => {
    const node = labelNode({ locked: true });
    useCanvasStore.setState({
      doc: { ...createDefaultCanvasDoc(), nodes: [node] },
      selectedNodeId: "label",
      editingNodeId: null,
      editorReadOnly: false,
      interactivityLocked: false,
    });
    const locked = render(
      <ReactFlowProvider>
        <LabelNode
          {...({
            selected: true,
            data: {
              node,
              canvasId: "canvas",
              canvasTitle: "Map",
              connectedSides: {
                top: { connected: false, incoming: false, outgoing: false },
                right: { connected: false, incoming: false, outgoing: false },
                bottom: { connected: false, incoming: false, outgoing: false },
                left: { connected: false, incoming: false, outgoing: false },
              },
            },
          } as Parameters<typeof LabelNode>[0])}
        />
      </ReactFlowProvider>
    );
    expect(screen.queryByTestId("label-handle-e")).not.toBeInTheDocument();
    locked.unmount();

    const unlocked = labelNode();
    useCanvasStore.setState({ doc: { ...createDefaultCanvasDoc(), nodes: [unlocked] } });
    render(
      <ReactFlowProvider>
        <LabelNode
          {...({
            selected: false,
            data: {
              node: unlocked,
              canvasId: "canvas",
              canvasTitle: "Map",
              connectedSides: {
                top: { connected: false, incoming: false, outgoing: false },
                right: { connected: false, incoming: false, outgoing: false },
                bottom: { connected: false, incoming: false, outgoing: false },
                left: { connected: false, incoming: false, outgoing: false },
              },
            },
          } as Parameters<typeof LabelNode>[0])}
        />
      </ReactFlowProvider>
    );
    expect(screen.queryByTestId("label-handle-e")).not.toBeInTheDocument();
  });

  it("draws a round bend handle at the apex of a one-line Label's arc", () => {
    renderHandles(labelNode({ bend: 8 }), 200, 48, 80);

    const bend = screen.getByTestId("label-handle-bend");
    expect(bend).toHaveAttribute("aria-hidden", "true");
    expect(bend.className).toContain("nodrag");
    expect(bend.className).toContain("nopan");
    expect(bend.className).toContain("z-30");
    expect(bend.className).toContain("rounded-full");
    expect(bend.className).toContain("pointer-coarse:h-6!");
    expect(bend).toHaveStyle({
      touchAction: "none",
      left: "80px",
      // The drawn line is one line height (24 x 1.2) tall, not the cap-size
      // box, so its middle is 14.4 and the apex sits 8 above it.
      top: "6.4px",
      width: "10px",
      height: "10px",
      transform: "translate(-50%, -50%)",
    });
    // A drawn up-and-down arrow cursor, falling back to the native one.
    expect(bend.style.cursor).toMatch(/^url\(.+\) 12 12, ns-resize$/);
    const svg = bend.style.cursor.match(/url\("data:image\/svg\+xml,([^"]+)"\)/)?.[1] ?? "";
    expect(decodeURIComponent(svg)).toContain("<path d='M12 2v19'/>");
    expect(decodeURIComponent(svg)).toContain("stroke='white'");
    expect(decodeURIComponent(svg)).toContain("stroke='black'");
  });

  it("draws no bend handle when the Label cannot bend", () => {
    renderHandles(labelNode(), 200, 48, null);

    expect(screen.queryByTestId("label-handle-bend")).not.toBeInTheDocument();
  });

  it("bends a Label from its handle in one undo step", () => {
    renderHandles(labelNode(), 200, 48, 100);

    // The chord's middle is the middle of the drawn line (200, 114.4), one
    // line height tall; lifting the pointer 8 units asks for a bend of 8.
    drag("bend", [200, 114.4], [200, 106.4]);

    expect(storedLabel()?.bend).toBe(8);
    expect(useCanvasStore.getState().past).toHaveLength(1);

    act(() => useCanvasStore.getState().undo());

    expect(storedLabel()?.bend).toBe(0);
  });

  it("reads a bend drag from the line's middle after a turn", () => {
    renderHandles(labelNode({ rotation: 90 }), 200, 48, 80);

    // A quarter turn carries the line's middle (20 units left of the drawn
    // centre) to (200, 94.4); moving right 8 units is a bend of 8 in its frame.
    drag("bend", [200, 94.4], [208, 94.4]);

    expect(storedLabel()?.bend).toBe(8);
  });

  it("bends an aligned line from its own chord, not the box centre", () => {
    renderSelectedLabel(labelNode({ text: "Label", sizing: "fixed", position: { x: 0, y: 0 } }));

    // The 60-unit line sits at the left of the 200-unit box, so its middle is
    // (30, 14.4), not the box centre (100, 14.4).
    drag("bend", [30, 14.4], [30, 6.4]);

    expect(storedLabel()?.bend).toBe(8);
  });

  it("places a selected Label's bend handle at the middle of its line, by alignment", () => {
    const left = renderSelectedLabel(labelNode({ text: "Label", sizing: "fixed" }));
    // A 60-unit line in a 200-unit box: left middle is x = 30.
    expect(screen.getByTestId("label-handle-bend")).toHaveStyle({ left: "30px", top: "14.4px" });
    left.unmount();

    const center = renderSelectedLabel(
      labelNode({ text: "Label", sizing: "fixed", align: "center", bend: 6 })
    );
    expect(screen.getByTestId("label-handle-bend")).toHaveStyle({ left: "100px", top: "8.4px" });
    center.unmount();

    const right = renderSelectedLabel(
      labelNode({ text: "Label", sizing: "fixed", align: "right" })
    );
    expect(screen.getByTestId("label-handle-bend")).toHaveStyle({ left: "170px" });
    right.unmount();
  });

  it("draws no bend handle on a selected Label of several lines", () => {
    renderSelectedLabel(labelNode({ text: "North\nSea" }));

    expect(screen.queryByTestId("label-handle-bend")).not.toBeInTheDocument();
  });
});
