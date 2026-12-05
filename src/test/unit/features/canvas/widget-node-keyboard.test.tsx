import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReactFlow, ReactFlowProvider, type NodeChange } from "@xyflow/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nodeTypes } from "@/features/canvas/nodes";
import { toFlowNodes } from "@/features/canvas/reactFlowAdapter";
import { useCanvasStore } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type WidgetCanvasNode } from "@/features/canvas/types";
import { widgetTitle } from "@/features/canvas/widget";
import { WIDGET_ESCAPE_MESSAGE, WIDGET_INIT_MESSAGE } from "@/features/canvas/widgetShim";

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

async function renderWidgetFlow(node: WidgetCanvasNode = widget) {
  const onNodesChange = vi.fn();
  const flowNodes = toFlowNodes([node], {
    selectedNodeId: null,
    canvasId: "canvas",
    canvasTitle: "Map",
    edges: [],
    widgetAriaLabel: (candidate) => widgetTitle(candidate.html) || "canvas.widget",
  });

  render(
    <ReactFlowProvider>
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={flowNodes} nodeTypes={nodeTypes} onNodesChange={onNodesChange} />
      </div>
    </ReactFlowProvider>
  );

  return {
    onNodesChange,
    node: await screen.findByRole("group", { name: "Novel map" }),
    frame: screen.getByTitle("Novel map") as HTMLIFrameElement,
  };
}

/** Opens the focused node's Item Menu the way a keyboard author does: Shift+F10. */
async function openItemMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard("{Shift>}{F10}{/Shift}");
  return screen.findByRole("menu", { name: "canvas.nodeActions" });
}

async function chooseActivateWidget(user: ReturnType<typeof userEvent.setup>) {
  await openItemMenu(user);
  // The item's accessible name includes its Enter shortcut hint.
  const item = screen.getByRole("menuitem", { name: /canvas\.activateWidget/ });
  for (let step = 0; step < 8 && document.activeElement !== item; step += 1) {
    await user.keyboard("{ArrowDown}");
  }
  expect(item).toHaveFocus();
  await user.keyboard("{Enter}");
}

describe("a Canvas Widget in a real React Flow", () => {
  it("is reachable by Tab and moves with ArrowRight", async () => {
    const user = userEvent.setup();
    const { onNodesChange, node } = await renderWidgetFlow();

    await user.tab();
    expect(node).toHaveFocus();

    // Enter activates the Widget, so the author selects with Space first.
    await user.keyboard(" {ArrowRight}");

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

  it("activates with Enter, focusing the frame and enabling its pointers", async () => {
    const user = userEvent.setup();
    const { node, frame } = await renderWidgetFlow();

    await user.tab();
    expect(node).toHaveFocus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(frame).toHaveFocus());
    expect(frame).toHaveClass("pointer-events-auto");
  });

  it("deactivates with Escape, returning focus to the node", async () => {
    const user = userEvent.setup();
    const { node, frame } = await renderWidgetFlow();

    await user.tab();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(frame).toHaveFocus());

    await user.keyboard("{Escape}");

    await waitFor(() => expect(node).toHaveFocus());
    expect(frame).toHaveClass("pointer-events-none");
  });

  it("deactivates on a pointerdown outside the node", async () => {
    const user = userEvent.setup();
    const { node, frame } = await renderWidgetFlow();

    await user.tab();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(frame).toHaveFocus());

    fireEvent.pointerDown(document.body);

    await waitFor(() => expect(node).toHaveFocus());
    expect(frame).toHaveClass("pointer-events-none");
  });

  it("activates from the node menu", async () => {
    const user = userEvent.setup();
    const { node, frame } = await renderWidgetFlow();

    await user.tab();
    expect(node).toHaveFocus();
    await chooseActivateWidget(user);

    await waitFor(() => expect(frame).toHaveFocus());
    expect(frame).toHaveClass("pointer-events-auto");
  });

  it("keeps a Live Widget active without an Activate action", async () => {
    const user = userEvent.setup();
    const { node, frame } = await renderWidgetFlow({ ...widget, live: true });

    expect(frame).toHaveClass("pointer-events-auto");
    await user.tab();
    expect(node).toHaveFocus();

    const menu = await openItemMenu(user);
    expect(within(menu).queryByRole("menuitem", { name: /canvas\.activateWidget/ })).toBeNull();
  });

  it("activates on a double-click without asking the Canvas to place a Text Node", async () => {
    const { frame, onNodesChange } = await renderWidgetFlow();
    const root = frame.parentElement as HTMLElement;

    // A bare dblclick: user-event's pointer sequence trips a jsdom-only
    // d3-drag exception in React Flow before the double-click reaches us.
    fireEvent.dblClick(root);

    await waitFor(() => expect(frame).toHaveFocus());
    expect(onNodesChange).not.toHaveBeenCalled();
  });

  it("activates on a touch tap", async () => {
    const { frame } = await renderWidgetFlow();
    const root = frame.parentElement as HTMLElement;

    // Only the click's native pointerType matters here; pointer sequences
    // trip the same jsdom-only d3-drag exception in React Flow.
    const tap = new MouseEvent("click", { bubbles: true, cancelable: true });
    Object.defineProperty(tap, "pointerType", { value: "touch" });
    fireEvent(root, tap);

    await waitFor(() => expect(frame).toHaveFocus());
  });

  it("deactivates when the Widget document relays Escape over the port", async () => {
    const user = userEvent.setup();
    const { node, frame } = await renderWidgetFlow();
    const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
    fireEvent.load(frame);

    type InitCall = [data: { kind?: string }, origin: string, ports: MessagePort[]];
    const init = (postMessage.mock.calls as unknown as InitCall[]).find(
      ([data]) => data.kind === WIDGET_INIT_MESSAGE
    );
    expect(init).toBeDefined();
    const port = init?.[2][0];
    expect(port).toBeDefined();

    await user.tab();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(frame).toHaveFocus());

    await act(async () => {
      port?.postMessage({ kind: WIDGET_ESCAPE_MESSAGE });
    });

    await waitFor(() => expect(node).toHaveFocus());
    expect(frame).toHaveClass("pointer-events-none");
  });
});
