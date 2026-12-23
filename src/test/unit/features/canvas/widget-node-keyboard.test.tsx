import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  NodeChangeset,
  ReactFlow,
  ReactFlowProvider,
  type Node,
  type NodeChange,
  type OnNodesChange,
} from "@xyflow/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import { useBoundShortcutStore } from "@/lib/bound-shortcuts";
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
import "@/test/support/canvas-jsdom-polyfills";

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

beforeEach(() => {
  useCanvasStore.setState({
    doc: { ...createDefaultCanvasDoc(), nodes: [widget] },
    current: null,
    editorReadOnly: false,
    interactivityLocked: false,
    selectedNodeId: null,
    selectedEdgeId: null,
    pristineTextBox: null,
    colorPreview: null,
    imageDialog: null,
    widgetCodeNodeId: null,
    widgetFullscreenNodeId: null,
    widgetCodeTab: null,
    widgetHtmlPreview: null,
  });
});

function ControlledFlow({
  initialNodes,
  onNodesChange,
}: {
  initialNodes: Node[];
  onNodesChange: OnNodesChange;
}) {
  const [nodes, setNodes] = useState(initialNodes);
  return (
    <ReactFlow
      nodes={nodes}
      nodeTypes={nodeTypes}
      onNodesChange={(changes) => {
        onNodesChange(changes);
        const selections = changes.getByType("select");
        if (selections.length === 0) return;
        setNodes((current) => new NodeChangeset(selections).applyTo(current));
      }}
    />
  );
}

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
        <ControlledFlow initialNodes={flowNodes as Node[]} onNodesChange={onNodesChange} />
      </div>
    </ReactFlowProvider>
  );

  return {
    onNodesChange,
    node: await screen.findByRole("group", { name: "Novel map" }),
    frame: screen.getByTitle("Novel map") as HTMLIFrameElement,
  };
}

function stopCanvasPointerHandlingAtWidgetRoot(root: HTMLElement) {
  root.addEventListener(
    "mousedown",
    (event) => {
      event.stopPropagation();
    },
    true
  );
  root.addEventListener(
    "click",
    (event) => {
      event.stopPropagation();
    },
    true
  );
}

function restoreTouchTapClickAtWidgetRoot(root: HTMLElement) {
  root.addEventListener(
    "mousedown",
    (event) => {
      event.stopPropagation();
    },
    true
  );
  root.addEventListener(
    "click",
    (event) => {
      if ((event as PointerEvent).pointerType === "touch") return;
      event.stopPropagation();
      root.dispatchEvent(
        new PointerEvent("click", { bubbles: true, cancelable: true, pointerType: "touch" })
      );
    },
    true
  );
}

async function openItemMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard("{Shift>}{F10}{/Shift}");
  return screen.findByRole("menu", { name: "canvas.nodeActions" });
}

function captureWidgetPort(iframe: HTMLIFrameElement): MessagePort | undefined {
  const postMessage = vi.spyOn(iframe.contentWindow as Window, "postMessage");
  fireEvent.load(iframe);

  type InitCall = [data: { kind?: string }, origin: string, ports: MessagePort[]];
  const init = (postMessage.mock.calls as unknown as InitCall[]).find(
    ([data]) => data.kind === WIDGET_INIT_MESSAGE
  );
  expect(init).toBeDefined();
  expect(init?.[1]).toBe("*");
  expect(init?.[2]).toHaveLength(1);
  return init?.[2][0];
}

async function chooseMenuItem(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await openItemMenu(user);
  const item = screen.getByRole("menuitem", { name });
  for (let step = 0; step < 12 && document.activeElement !== item; step += 1) {
    await user.keyboard("{ArrowDown}");
  }
  expect(item).toHaveFocus();
  await user.keyboard("{Enter}");
}

async function chooseActivateWidget(user: ReturnType<typeof userEvent.setup>) {
  await chooseMenuItem(user, /canvas\.activateWidget/);
}

describe("a Canvas Widget in a real React Flow", () => {
  it("is reachable by Tab and moves with ArrowRight", async () => {
    const user = userEvent.setup();
    const { onNodesChange, node } = await renderWidgetFlow();

    await user.tab();
    expect(node).toHaveFocus();

    await user.keyboard(" {ArrowRight}");

    await waitFor(() =>
      expect(
        onNodesChange.mock.calls.some(([changes]) =>
          [...(changes as Iterable<NodeChange>)].some(
            (change) => change.type === "position" && change.id === widget.id
          )
        )
      ).toBe(true)
    );
  });

  it("activates with Enter, focusing the iframe and enabling its pointers", async () => {
    const user = userEvent.setup();
    const { node, frame: iframe } = await renderWidgetFlow();

    await user.tab();
    expect(node).toHaveFocus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(iframe).toHaveFocus());
    expect(iframe).toHaveClass("pointer-events-auto");
  });

  it("deactivates on a pointerdown outside the node", async () => {
    const user = userEvent.setup();
    const { node, frame: iframe } = await renderWidgetFlow();

    await user.tab();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(iframe).toHaveFocus());

    fireEvent.pointerDown(document.body);

    await waitFor(() => expect(node).toHaveFocus());
    expect(iframe).toHaveClass("pointer-events-none");
  });

  it("activates from the node menu", async () => {
    const user = userEvent.setup();
    const { node, frame: iframe } = await renderWidgetFlow();

    await user.tab();
    expect(node).toHaveFocus();
    await chooseActivateWidget(user);

    await waitFor(() => expect(iframe).toHaveFocus());
    expect(iframe).toHaveClass("pointer-events-auto");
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
    const { node, frame: iframe } = await renderWidgetFlow({ ...widget, live: true });

    expect(iframe).toHaveClass("pointer-events-auto");
    await user.tab();
    expect(node).toHaveFocus();

    const menu = await openItemMenu(user);
    expect(within(menu).queryByRole("menuitem", { name: /canvas\.activateWidget/ })).toBeNull();
  });

  it("activates on a double-click without asking the Canvas to place a Text Box", async () => {
    const user = userEvent.setup();
    const { frame: iframe, onNodesChange } = await renderWidgetFlow();
    const root = iframe.parentElement as HTMLElement;

    stopCanvasPointerHandlingAtWidgetRoot(root);
    await user.dblClick(root);

    await waitFor(() => expect(iframe).toHaveFocus());
    expect(onNodesChange).not.toHaveBeenCalled();
  });

  it("activates on a touch tap", async () => {
    const user = userEvent.setup();
    const { frame: iframe } = await renderWidgetFlow();
    const root = iframe.parentElement as HTMLElement;

    restoreTouchTapClickAtWidgetRoot(root);
    await user.pointer({ keys: "[TouchA]", target: root });

    await waitFor(() => expect(iframe).toHaveFocus());
    fireEvent.pointerCancel(root, { pointerType: "touch" });
  });

  it("deactivates when the Widget document relays Escape over the port", async () => {
    const user = userEvent.setup();
    const { node, frame: iframe } = await renderWidgetFlow();
    const postMessage = vi.spyOn(iframe.contentWindow as Window, "postMessage");
    fireEvent.load(iframe);

    type InitCall = [data: { kind?: string }, origin: string, ports: MessagePort[]];
    const init = (postMessage.mock.calls as unknown as InitCall[]).find(
      ([data]) => data.kind === WIDGET_INIT_MESSAGE
    );
    expect(init).toBeDefined();
    const port = init?.[2][0];
    expect(port).toBeDefined();

    await user.tab();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(iframe).toHaveFocus());

    await act(async () => {
      port?.postMessage({ kind: WIDGET_ESCAPE_MESSAGE });
    });

    await waitFor(() => expect(node).toHaveFocus());
    expect(iframe).toHaveClass("pointer-events-none");
  });

  it("lets Alt-drag a Live Widget by turning its iframe's pointers off", async () => {
    const user = userEvent.setup();
    const { frame: iframe } = await renderWidgetFlow({ ...widget, live: true });

    expect(iframe).toHaveClass("pointer-events-auto");
    await user.keyboard("{Alt>}");
    await waitFor(() => expect(iframe).toHaveClass("pointer-events-none"));
    await user.keyboard("{/Alt}");
    await waitFor(() => expect(iframe).toHaveClass("pointer-events-auto"));
  });

  it("turns the iframe's pointers off when the Widget document holds Alt over the port", async () => {
    const { frame: iframe } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(iframe);
    act(() => iframe.focus());

    await act(async () => {
      port?.postMessage({ kind: WIDGET_ALT_MESSAGE, down: true });
    });
    expect(iframe).toHaveClass("pointer-events-none");

    await act(async () => {
      port?.postMessage({ kind: WIDGET_ALT_MESSAGE, down: false });
    });
    expect(iframe).toHaveClass("pointer-events-auto");
  });

  it("hands the pointer back once a host pointer event shows Alt released", async () => {
    const { frame: iframe } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(iframe);
    act(() => iframe.focus());

    await act(async () => {
      port?.postMessage({ kind: WIDGET_ALT_MESSAGE, down: true });
    });
    expect(iframe).toHaveClass("pointer-events-none");

    fireEvent.pointerMove(document, { altKey: true });
    expect(iframe).toHaveClass("pointer-events-none");
    fireEvent.pointerMove(document, { altKey: false });
    await waitFor(() => expect(iframe).toHaveClass("pointer-events-auto"));
  });

  it("relays a Widget wheel to the React Flow pane so the Canvas can zoom", async () => {
    const { frame: iframe } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(iframe);
    const pane = iframe.closest(".react-flow__pane") as HTMLElement;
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
    const { frame: iframe } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(iframe);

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
    const { frame: iframe } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(iframe);
    const field = document.createElement("input");
    document.body.append(field);
    act(() => field.focus());

    await act(async () => {
      port?.postMessage({ kind: WIDGET_ESCAPE_MESSAGE });
      port?.postMessage({ kind: WIDGET_ALT_MESSAGE, down: true });
    });

    expect(field).toHaveFocus();
    expect(iframe).toHaveClass("pointer-events-auto");
    field.remove();
  });

  it("drops a relayed wheel whose numbers are not finite", async () => {
    const { frame: iframe } = await renderWidgetFlow({ ...widget, live: true });
    const port = captureWidgetPort(iframe);
    const pane = iframe.closest(".react-flow__pane") as HTMLElement;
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

    await waitFor(() => expect(onWheel).toHaveBeenCalledTimes(1));
    expect((onWheel.mock.calls[0][0] as WheelEvent).deltaY).toBe(-1);
  });

  it("leaves Enter to the armed tool instead of activating", async () => {
    const user = userEvent.setup();
    const { node, frame: iframe } = await renderWidgetFlow();
    useCanvasStore.setState({ toolMode: "textBox" });

    await user.tab();
    expect(node).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(node).toHaveFocus();
    expect(iframe).toHaveClass("pointer-events-none");
  });

  it("renders a drag strip React Flow can drag the node from", async () => {
    const { frame: iframe } = await renderWidgetFlow();
    const strip = iframe.parentElement?.querySelector<HTMLElement>("[data-widget-drag-strip]");

    expect(strip).not.toBeNull();
    expect(strip).toHaveAttribute("aria-hidden", "true");
    expect(strip).not.toHaveClass("nodrag");
    expect(strip).toHaveClass("h-3", "cursor-grab", "active:cursor-grabbing");
  });

  it("ignores the pointer while the Canvas viewport moves", async () => {
    const { frame: iframe } = await renderWidgetFlow();
    expect(iframe).toHaveClass("in-data-canvas-moving:pointer-events-none");
  });
});

describe("a full screen Canvas Widget", () => {
  it("opens from the node menu, keeps the same iframe mounted, and labels the dialog", async () => {
    const user = userEvent.setup();
    const { node, frame: iframe } = await renderWidgetFlow();

    await user.tab();
    expect(node).toHaveFocus();
    await chooseMenuItem(user, /canvas\.fullscreenWidget/);

    await waitFor(() => expect(useCanvasStore.getState().widgetFullscreenNodeId).toBe(widget.id));
    await waitFor(() => expect(iframe).toHaveFocus());
    expect(screen.getByTitle("Novel map")).toBe(iframe);
    expect(iframe).toHaveClass("pointer-events-auto");
    expect(iframe).toHaveAttribute("tabindex", "0");

    const root = iframe.parentElement as HTMLElement;
    expect(root).toHaveAttribute("data-widget-fullscreen");
    expect(root).toHaveAttribute("role", "dialog");
    expect(root).toHaveAttribute("aria-label", "Novel map");
    expect(root.querySelector("[data-widget-drag-strip]")).toBeNull();
    expect(screen.queryByText("Novel map")).toBeNull();
    expect(screen.getByRole("button", { name: "canvas.exitWidgetFullscreen" })).toBeInTheDocument();
  });

  it("exits when the Widget document relays Escape and returns focus to the node", async () => {
    const user = userEvent.setup();
    const { node, frame: iframe } = await renderWidgetFlow();
    const port = captureWidgetPort(iframe);

    await user.tab();
    await chooseMenuItem(user, /canvas\.fullscreenWidget/);
    await waitFor(() => expect(iframe).toHaveFocus());

    await act(async () => {
      port?.postMessage({ kind: WIDGET_ESCAPE_MESSAGE });
    });

    await waitFor(() => expect(useCanvasStore.getState().widgetFullscreenNodeId).toBeNull());
    await waitFor(() => expect(node).toHaveFocus());
    expect(screen.getByTitle("Novel map")).toBe(iframe);
    expect(iframe).toHaveClass("pointer-events-none");
    expect(iframe).toHaveAttribute("tabindex", "-1");
  });

  it("exits on Escape pressed on the exit button and returns focus to the node", async () => {
    const user = userEvent.setup();
    const { node, frame: iframe } = await renderWidgetFlow();

    await user.tab();
    await chooseMenuItem(user, /canvas\.fullscreenWidget/);
    await waitFor(() => expect(iframe).toHaveFocus());
    act(() => screen.getByRole("button", { name: "canvas.exitWidgetFullscreen" }).focus());

    await user.keyboard("{Escape}");

    await waitFor(() => expect(useCanvasStore.getState().widgetFullscreenNodeId).toBeNull());
    await waitFor(() => expect(node).toHaveFocus());
    expect(iframe).toHaveClass("pointer-events-none");
  });

  it("keeps Tab and Shift+Tab from the exit button inside the dialog and exits from the button", async () => {
    const user = userEvent.setup();
    const { node, frame: iframe } = await renderWidgetFlow();
    const outside = document.createElement("button");
    outside.textContent = "Outside";
    document.body.append(outside);

    await user.tab();
    await chooseMenuItem(user, /canvas\.fullscreenWidget/);
    await waitFor(() => expect(iframe).toHaveFocus());

    const exit = screen.getByRole("button", { name: "canvas.exitWidgetFullscreen" });
    act(() => exit.focus());
    await user.tab();
    expect(iframe).toHaveFocus();

    act(() => exit.focus());
    await user.tab({ shift: true });
    expect(iframe).toHaveFocus();
    expect(outside).not.toHaveFocus();

    act(() => exit.focus());
    await user.keyboard("{Enter}");

    await waitFor(() => expect(useCanvasStore.getState().widgetFullscreenNodeId).toBeNull());
    await waitFor(() => expect(node).toHaveFocus());
    expect(iframe).toHaveAttribute("tabindex", "-1");
    outside.remove();
  });

  it("binds Full screen as a Command on a focused Widget and runs its custom shortcut", async () => {
    useShortcutSettingsStore
      .getState()
      .setCommandShortcuts("canvasNode.fullscreenWidget", [["Mod+Shift+f"]]);
    try {
      const user = userEvent.setup();
      const { node } = await renderWidgetFlow();

      await user.tab();
      expect(node).toHaveFocus();
      expect(
        useBoundShortcutStore.getState().counts["canvasNode.fullscreenWidget"]
      ).toBeGreaterThan(0);

      await user.keyboard("{Control>}{Shift>}F{/Shift}{/Control}");

      await waitFor(() => expect(useCanvasStore.getState().widgetFullscreenNodeId).toBe(widget.id));
    } finally {
      useShortcutSettingsStore.getState().resetCommandShortcuts("canvasNode.fullscreenWidget");
    }
  });

  it("closes full screen before opening Edit code from the Widget context menu", async () => {
    const { frame: iframe } = await renderWidgetFlow();
    const port = captureWidgetPort(iframe);

    act(() => useCanvasStore.getState().openWidgetFullscreen(widget.id));
    await waitFor(() => expect(useCanvasStore.getState().widgetFullscreenNodeId).toBe(widget.id));

    await act(async () => {
      port?.postMessage({
        kind: WIDGET_CONTEXT_MENU_MESSAGE,
        clientX: 12,
        clientY: 34,
      });
    });
    const menu = await screen.findByRole("menu", { name: "canvas.nodeActions" });
    const item = within(menu).getByRole("menuitem", { name: /canvas\.editWidgetCode/ });
    item.focus();
    await userEvent.keyboard("{Enter}");

    await waitFor(() => expect(useCanvasStore.getState().widgetFullscreenNodeId).toBeNull());
    expect(useCanvasStore.getState().widgetCodeNodeId).toBe(widget.id);
  });
});
