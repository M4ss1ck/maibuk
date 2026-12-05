import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReactFlow, ReactFlowProvider, type NodeChange } from "@xyflow/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nodeTypes } from "@/features/canvas/nodes";
import { toFlowNodes } from "@/features/canvas/reactFlowAdapter";
import { useCanvasStore } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type WidgetCanvasNode } from "@/features/canvas/types";
import { widgetTitle } from "@/features/canvas/widget";
import {
  WIDGET_ALT_MESSAGE,
  WIDGET_CONTEXT_MENU_MESSAGE,
  WIDGET_ESCAPE_MESSAGE,
  WIDGET_INIT_MESSAGE,
  WIDGET_WHEEL_MESSAGE,
} from "@/features/canvas/widgetShim";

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
    widgetCodeNodeId: null,
    widgetCodeTab: null,
    widgetHtmlPreview: null,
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

/** Fires the one load handshake and returns the MessagePort the Widget received. */
function captureWidgetPort(frame: HTMLIFrameElement): MessagePort | undefined {
  const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
  fireEvent.load(frame);

  type InitCall = [data: { kind?: string }, origin: string, ports: MessagePort[]];
  const init = (postMessage.mock.calls as unknown as InitCall[]).find(
    ([data]) => data.kind === WIDGET_INIT_MESSAGE
  );
  expect(init).toBeDefined();
  expect(init?.[1]).toBe("*");
  expect(init?.[2]).toHaveLength(1);
  return init?.[2][0];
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

  it("opens the code view from the node menu", async () => {
    const user = userEvent.setup();
    await renderWidgetFlow();

    await user.tab();
    expect(screen.getByRole("group", { name: "Novel map" })).toHaveFocus();
    await openItemMenu(user);
    const item = screen.getByRole("menuitem", { name: /canvas\.editWidgetCode/ });
    for (let step = 0; step < 8 && document.activeElement !== item; step += 1) {
      await user.keyboard("{ArrowDown}");
    }
    expect(item).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(useCanvasStore.getState().widgetCodeNodeId).toBe(widget.id);
  });

  it("opens the code view on its Settings tab from the node menu", async () => {
    const user = userEvent.setup();
    await renderWidgetFlow();

    await user.tab();
    expect(screen.getByRole("group", { name: "Novel map" })).toHaveFocus();
    await openItemMenu(user);
    const item = screen.getByRole("menuitem", { name: /canvas\.widgetCodeSettings/ });
    for (let step = 0; step < 8 && document.activeElement !== item; step += 1) {
      await user.keyboard("{ArrowDown}");
    }
    expect(item).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(useCanvasStore.getState().widgetCodeNodeId).toBe(widget.id);
    expect(useCanvasStore.getState().widgetCodeTab).toBe("settings");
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

  it("lets Alt-drag a Live Widget by turning its frame's pointers off", async () => {
    const user = userEvent.setup();
    const { frame } = await renderWidgetFlow({ ...widget, live: true });

    expect(frame).toHaveClass("pointer-events-auto");
    await user.keyboard("{Alt>}");
    await waitFor(() => expect(frame).toHaveClass("pointer-events-none"));
    await user.keyboard("{/Alt}");
    await waitFor(() => expect(frame).toHaveClass("pointer-events-auto"));
  });

  it("turns the frame's pointers off when the Widget document holds Alt over the port", async () => {
    const { frame } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(frame);
    // Alt reaches the Widget document only while the frame holds focus.
    act(() => frame.focus());

    await act(async () => {
      port?.postMessage({ kind: WIDGET_ALT_MESSAGE, down: true });
    });
    expect(frame).toHaveClass("pointer-events-none");

    await act(async () => {
      port?.postMessage({ kind: WIDGET_ALT_MESSAGE, down: false });
    });
    expect(frame).toHaveClass("pointer-events-auto");
  });

  it("hands the pointer back once a host pointer event shows Alt released", async () => {
    const { frame } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(frame);
    // Alt reaches the Widget document only while the frame holds focus.
    act(() => frame.focus());

    // Alt went down in the frame, then focus left it (an Alt-drag, or the
    // window losing focus), so no Alt up ever arrives over the port.
    await act(async () => {
      port?.postMessage({ kind: WIDGET_ALT_MESSAGE, down: true });
    });
    expect(frame).toHaveClass("pointer-events-none");

    fireEvent.pointerMove(document, { altKey: true });
    expect(frame).toHaveClass("pointer-events-none");
    fireEvent.pointerMove(document, { altKey: false });
    await waitFor(() => expect(frame).toHaveClass("pointer-events-auto"));
  });

  it("relays a Widget wheel to the React Flow pane so the Canvas can zoom", async () => {
    const { frame } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(frame);
    // d3-zoom listens on the pane and stops the wheel there, so that is the
    // React Flow container the relayed event has to reach.
    const pane = frame.closest(".react-flow__pane") as HTMLElement;
    expect(pane).not.toBeNull();
    const onWheel = vi.fn();
    pane.addEventListener("wheel", onWheel);

    await act(async () => {
      port?.postMessage({
        kind: WIDGET_WHEEL_MESSAGE,
        deltaX: 0,
        deltaY: -100,
        deltaMode: 0,
        ctrlKey: true,
        clientX: 12,
        clientY: 34,
      });
    });

    expect(onWheel).toHaveBeenCalledTimes(1);
    const event = onWheel.mock.calls[0][0] as WheelEvent;
    expect(event).toBeInstanceOf(WheelEvent);
    expect(event.bubbles).toBe(true);
    expect(event.cancelable).toBe(true);
    expect(event.ctrlKey).toBe(true);
    expect(event.deltaY).toBe(-100);
    expect(event.clientX).toBe(12);
    expect(event.clientY).toBe(34);
  });

  it("opens the node Item Menu when the Widget document relays a right-click", async () => {
    const { frame } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(frame);

    await act(async () => {
      port?.postMessage({
        kind: WIDGET_CONTEXT_MENU_MESSAGE,
        clientX: 12,
        clientY: 34,
      });
    });

    const menu = await screen.findByRole("menu", { name: "canvas.nodeActions" });
    expect(within(menu).getByRole("menuitem", { name: /canvas\.editWidgetCode/ })).toBeTruthy();
  });

  it("ignores Escape and Alt from a Widget document that does not hold focus", async () => {
    // A hostile Widget could post these at will: unfocused, they must not move
    // focus out of whatever the author is typing in, or switch the frame off.
    const { frame } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(frame);
    const field = document.createElement("input");
    document.body.append(field);
    act(() => field.focus());

    await act(async () => {
      port?.postMessage({ kind: WIDGET_ESCAPE_MESSAGE });
      port?.postMessage({ kind: WIDGET_ALT_MESSAGE, down: true });
    });

    expect(field).toHaveFocus();
    expect(frame).toHaveClass("pointer-events-auto");
    field.remove();
  });

  it("drops a relayed wheel whose numbers are not finite", async () => {
    const { frame } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(frame);
    const pane = frame.closest(".react-flow__pane") as HTMLElement;
    const onWheel = vi.fn();
    pane.addEventListener("wheel", onWheel);
    const wheel = {
      kind: WIDGET_WHEEL_MESSAGE,
      deltaX: 0,
      deltaY: -100,
      deltaMode: 0,
      ctrlKey: true,
      clientX: 12,
      clientY: 34,
    };

    await act(async () => {
      port?.postMessage({ ...wheel, clientX: "x" });
      port?.postMessage({ ...wheel, deltaY: Number.NaN });
      port?.postMessage({ ...wheel, deltaX: Number.POSITIVE_INFINITY });
      port?.postMessage({ ...wheel, ctrlKey: "yes" });
      port?.postMessage({ ...wheel, deltaY: -1 });
    });

    // Only the last, well-formed wheel reaches the pane.
    await waitFor(() => expect(onWheel).toHaveBeenCalledTimes(1));
    expect((onWheel.mock.calls[0][0] as WheelEvent).deltaY).toBe(-1);
  });

  it("leaves Enter to the armed tool instead of activating", async () => {
    const user = userEvent.setup();
    const { node, frame } = await renderWidgetFlow();
    useCanvasStore.setState({ toolMode: "textNode" });

    await user.tab();
    expect(node).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(node).toHaveFocus();
    expect(frame).toHaveClass("pointer-events-none");
  });

  it("renders a drag strip React Flow can drag the node from", async () => {
    const { frame } = await renderWidgetFlow();
    const strip = frame.parentElement?.querySelector<HTMLElement>("[data-widget-drag-strip]");

    expect(strip).not.toBeNull();
    expect(strip).toHaveAttribute("aria-hidden", "true");
    expect(strip).not.toHaveClass("nodrag");
    expect(strip).toHaveClass("h-3", "cursor-grab", "active:cursor-grabbing", "bg-muted");
  });

  it("ignores the pointer while the Canvas viewport moves", async () => {
    const { frame } = await renderWidgetFlow();
    expect(frame).toHaveClass("in-data-canvas-moving:pointer-events-none");
  });
});
