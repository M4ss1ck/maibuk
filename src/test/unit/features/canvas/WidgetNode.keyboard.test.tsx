import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCanvasStore } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type WidgetCanvasNode } from "@/features/canvas/types";
import { buildWidgetSandbox } from "@/features/canvas/widgetSandbox";
import {
  WIDGET_CONSOLE_LOG_MESSAGE,
  WIDGET_CONSOLE_MESSAGE,
  WIDGET_INIT_MESSAGE,
} from "@/features/canvas/widgetShim";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";

vi.mock("@xyflow/react", () => ({
  Handle: () => null,
  Position: { Top: "top", Right: "right", Bottom: "bottom", Left: "left" },
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/lib/platform/detect", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/detect")>()),
  isMac: () => false,
}));

const { WidgetNode } = await import("@/features/canvas/nodes/WidgetNode");

function connectedSides() {
  return {
    top: { connected: false, incoming: false, outgoing: false },
    right: { connected: false, incoming: false, outgoing: false },
    bottom: { connected: false, incoming: false, outgoing: false },
    left: { connected: false, incoming: false, outgoing: false },
  };
}

function widgetNode(patch: Partial<WidgetCanvasNode> = {}): WidgetCanvasNode {
  return {
    id: "widget",
    kind: "widget",
    html: "<title>A widget</title><p>Author body</p>",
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
    ...patch,
  };
}

function nodeProps(node: WidgetCanvasNode) {
  return {
    selected: false,
    data: {
      node,
      canvasId: "canvas",
      canvasTitle: "Map",
      connectedSides: connectedSides(),
    },
  } as Parameters<typeof WidgetNode>[0];
}

/** The wrapper React Flow puts around every node and focuses for the keyboard. */
function FlowNode({ node }: { node: WidgetCanvasNode }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a Canvas node wrapper is a div, as React Flow renders it.
    // biome-ignore lint/a11y/noNoninteractiveTabindex: React Flow makes that wrapper focusable so the keyboard drives the node.
    <div className="react-flow__node" role="group" tabIndex={0} aria-label={`flow node ${node.id}`}>
      <WidgetNode {...nodeProps(node)} />
    </div>
  );
}

beforeEach(() => {
  useShortcutSettingsStore.setState({
    shortcuts: { version: 2, custom: {}, voice: {}, singleKeyEnabled: true },
  });
  useCanvasStore.setState({
    doc: { ...createDefaultCanvasDoc(), nodes: [widgetNode()] },
    current: null,
    editorReadOnly: false,
    interactivityLocked: false,
    selectedNodeId: null,
    selectedEdgeId: null,
    pristineTextNode: null,
    colorPreview: null,
    imageDialog: null,
    widgetConsole: {},
    widgetConsoleLog: false,
    widgetCodeNodeId: null,
  });
});

/** The one load handshake, returning the MessagePort the Widget received. */
function captureWidgetPort(frame: HTMLIFrameElement): MessagePort | undefined {
  const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
  fireEvent.load(frame);

  type InitCall = [data: { kind?: string }, origin: string, ports: MessagePort[]];
  const init = (postMessage.mock.calls as unknown as InitCall[]).find(
    ([data]) => data.kind === WIDGET_INIT_MESSAGE
  );
  expect(init).toBeDefined();
  return init?.[2][0];
}

describe("a Canvas Widget's iframe", () => {
  it("carries the sandbox the permissions build, without allow-same-origin", () => {
    const permissions = {
      network: true,
      forms: true,
      modals: false,
      popups: true,
      downloads: false,
    };
    render(<FlowNode node={widgetNode({ permissions })} />);

    const frame = screen.getByTitle("A widget");
    expect(frame).toHaveAttribute("sandbox", buildWidgetSandbox(permissions).sandbox);
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
  });

  it("holds the CSP meta and the author's markup in srcdoc", () => {
    render(<FlowNode node={widgetNode()} />);

    const srcDoc = screen.getByTitle("A widget").getAttribute("srcdoc") ?? "";
    expect(srcDoc).toContain('http-equiv="Content-Security-Policy"');
    expect(srcDoc).toContain(buildWidgetSandbox(widgetNode().permissions).csp);
    expect(srcDoc).toContain("<p>Author body</p>");
  });

  it("runs its own code view draft and ignores another Widget's", () => {
    useCanvasStore.setState({ widgetHtmlPreview: { nodeId: "other", html: "<p>Other</p>" } });
    render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget");
    expect(frame.getAttribute("srcdoc")).toContain("<p>Author body</p>");

    act(() => useCanvasStore.getState().previewWidgetHtml("widget", "<p>Draft</p>"));
    expect(frame.getAttribute("srcdoc")).toContain("<p>Draft</p>");
    expect(frame.getAttribute("srcdoc")).not.toContain("<p>Author body</p>");
  });

  it("uses the title text, or the localized Widget fallback", () => {
    const { unmount } = render(<FlowNode node={widgetNode()} />);
    expect(screen.getByTitle("A widget")).toBeInTheDocument();
    unmount();

    render(<FlowNode node={widgetNode({ html: "<p>No title here</p>" })} />);
    expect(screen.getByTitle("canvas.widget")).toBeInTheDocument();
  });

  it("ignores pointers and stays out of the tab order", () => {
    render(<FlowNode node={widgetNode()} />);

    const frame = screen.getByTitle("A widget");
    expect(frame).toHaveClass("pointer-events-none");
    expect(frame).toHaveAttribute("tabindex", "-1");
  });

  it("posts one widget-init with one MessagePort when it loads", () => {
    render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget") as HTMLIFrameElement;
    const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");

    fireEvent.load(frame);

    type InitCall = [data: { kind?: string }, origin: string, ports: MessagePort[]];
    const calls = postMessage.mock.calls as unknown as InitCall[];
    const init = calls.find(([data]) => data.kind === WIDGET_INIT_MESSAGE);
    expect(init).toBeDefined();
    expect(init?.[1]).toBe("*");
    expect(init?.[2]).toHaveLength(1);
    expect(typeof init?.[2][0].postMessage).toBe("function");
  });

  it("shows a red error dot while the node has unseen errors", () => {
    useCanvasStore.setState({
      widgetConsole: { widget: { entries: [], unseen: true } },
    });
    render(<FlowNode node={widgetNode()} />);

    const dot = screen.getByRole("img", { name: "canvas.widgetHasErrors" });
    expect(dot).toBeInTheDocument();
    expect(dot).toHaveClass("bg-destructive", "rounded-full", "pointer-events-none");
  });

  it("shows no error dot without console entries", () => {
    render(<FlowNode node={widgetNode()} />);
    expect(screen.queryByRole("img", { name: "canvas.widgetHasErrors" })).toBeNull();
  });

  it("clears the error dot once the code view opens for the node", () => {
    useCanvasStore.setState({
      widgetConsole: { widget: { entries: [], unseen: true } },
    });
    render(<FlowNode node={widgetNode()} />);
    expect(screen.getByRole("img", { name: "canvas.widgetHasErrors" })).toBeInTheDocument();

    act(() => useCanvasStore.getState().openWidgetCode("widget"));

    expect(screen.queryByRole("img", { name: "canvas.widgetHasErrors" })).toBeNull();
  });

  it("logs a console error relayed by the node frame and raises the dot", async () => {
    render(<FlowNode node={widgetNode()} />);
    const port = captureWidgetPort(screen.getByTitle("A widget") as HTMLIFrameElement);

    await act(async () => {
      port?.postMessage({ kind: WIDGET_CONSOLE_MESSAGE, level: "error", text: "boom" });
    });

    await waitFor(() =>
      expect(useCanvasStore.getState().widgetConsole.widget?.entries).toEqual([
        expect.objectContaining({ level: "error", text: "boom" }),
      ])
    );
    expect(screen.getByRole("img", { name: "canvas.widgetHasErrors" })).toBeInTheDocument();
  });

  it("does not raise the dot for a relayed console.log", async () => {
    render(<FlowNode node={widgetNode()} />);
    const port = captureWidgetPort(screen.getByTitle("A widget") as HTMLIFrameElement);

    await act(async () => {
      port?.postMessage({ kind: WIDGET_CONSOLE_MESSAGE, level: "log", text: "hello" });
    });

    await waitFor(() =>
      expect(useCanvasStore.getState().widgetConsole.widget?.entries).toEqual([
        expect.objectContaining({ level: "log", text: "hello" }),
      ])
    );
    expect(screen.queryByRole("img", { name: "canvas.widgetHasErrors" })).toBeNull();
  });

  it("shares the console.log toggle with the Widget over the port", async () => {
    useCanvasStore.setState({ widgetConsoleLog: true });
    render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget") as HTMLIFrameElement;
    const postMessage = vi.spyOn(frame.contentWindow as Window, "postMessage");
    fireEvent.load(frame);

    type InitCall = [
      data: { kind?: string; consoleLog?: boolean },
      origin: string,
      ports: MessagePort[],
    ];
    const init = (postMessage.mock.calls as unknown as InitCall[]).find(
      ([data]) => data.kind === WIDGET_INIT_MESSAGE
    );
    expect(init?.[0].consoleLog).toBe(true);

    const received: unknown[] = [];
    const port = init?.[2][0];
    if (port) port.onmessage = (event: MessageEvent) => received.push(event.data);

    await act(async () => {
      useCanvasStore.setState({ widgetConsoleLog: false });
    });

    await waitFor(() =>
      expect(received).toContainEqual({ kind: WIDGET_CONSOLE_LOG_MESSAGE, on: false })
    );
  });
});
