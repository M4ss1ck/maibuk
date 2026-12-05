import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReactFlow, ReactFlowProvider, type NodeChange } from "@xyflow/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nodeTypes } from "@/features/canvas/nodes";
import { toFlowNodes } from "@/features/canvas/reactFlowAdapter";
import { useCanvasStore } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type WidgetCanvasNode } from "@/features/canvas/types";
import { widgetTitle } from "@/features/canvas/widget";

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/lib/platform/detect", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/detect")>()),
  isMac: () => false,
}));

const widget: WidgetCanvasNode = {
  id: "widget",
  kind: "widget",
  html: "<title>Novel map</title><p>Author body</p>",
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

const originalTransform = typeof DOMMatrixReadOnly === "undefined" ? undefined : DOMMatrixReadOnly;
const originalRect = Element.prototype.getBoundingClientRect;

beforeAll(() => {
  // React Flow reads the viewport transform through DOMMatrixReadOnly and
  // sizes its wrapper from getBoundingClientRect; jsdom has neither behaviour.
  if (typeof DOMMatrixReadOnly === "undefined") {
    vi.stubGlobal(
      "DOMMatrixReadOnly",
      class {
        m22 = 1;
      }
    );
  }
  Element.prototype.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    }) as DOMRect;
});

afterAll(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(globalThis, "DOMMatrixReadOnly", {
    configurable: true,
    writable: true,
    value: originalTransform,
  });
  Element.prototype.getBoundingClientRect = originalRect;
});

beforeEach(() => {
  useCanvasStore.setState({
    doc: { ...createDefaultCanvasDoc(), nodes: [widget] },
    current: null,
    editorReadOnly: false,
    interactivityLocked: false,
    selectedNodeId: null,
    selectedEdgeId: null,
    pristineTextNode: null,
    colorPreview: null,
    imageDialog: null,
  });
});

describe("a Canvas Widget in a real React Flow", () => {
  it("is reachable by Tab and moves with ArrowRight", async () => {
    const user = userEvent.setup();
    const onNodesChange = vi.fn();
    const flowNodes = toFlowNodes([widget], {
      selectedNodeId: null,
      canvasId: "canvas",
      canvasTitle: "Map",
      edges: [],
      widgetAriaLabel: (node) => widgetTitle(node.html) || "canvas.widget",
    });

    render(
      <ReactFlowProvider>
        <div style={{ width: 800, height: 600 }}>
          <ReactFlow nodes={flowNodes} nodeTypes={nodeTypes} onNodesChange={onNodesChange} />
        </div>
      </ReactFlowProvider>
    );

    await user.tab();
    const node = await screen.findByRole("group", { name: "Novel map" });
    expect(node).toHaveFocus();

    // React Flow selects the focused node with Enter before arrows move it.
    await user.keyboard("{Enter}{ArrowRight}");

    await waitFor(() =>
      expect(
        onNodesChange.mock.calls.some(([changes]) =>
          (changes as NodeChange[]).some(
            (change) => change.type === "position" && change.id === widget.id
          )
        )
      ).toBe(true)
    );
  });
});
