import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCanvasStore } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type WidgetCanvasNode } from "@/features/canvas/types";
import { buildWidgetSandbox } from "@/features/canvas/widgetSandbox";
import {
  WIDGET_BLUR_MESSAGE,
  WIDGET_CONSOLE_LOG_MESSAGE,
  WIDGET_CONSOLE_MESSAGE,
  WIDGET_INIT_MESSAGE,
  WIDGET_STORAGE_MESSAGE,
} from "@/features/canvas/widgetShim";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import { installMicrotaskMessageChannel } from "@/test/support/plugin-fixtures";

type FlowState = { transform: [number, number, number]; width: number; height: number };

const flowState: FlowState = { transform: [0, 0, 1], width: 1000, height: 800 };

vi.mock("@xyflow/react", () => ({
  Handle: () => null,
  Position: { Top: "top", Right: "right", Bottom: "bottom", Left: "left" },
  useStore: (selector: (state: FlowState) => unknown) => selector(flowState),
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

const realSaveWidgetStorage = useCanvasStore.getState().saveWidgetStorage;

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
  flowState.transform = [0, 0, 1];
  flowState.width = 1000;
  flowState.height = 800;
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
    widgetHtmlPreview: null,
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

  it("shows its drag strip on an unlocked Canvas and hides it on a locked one", () => {
    const { container, unmount } = render(<FlowNode node={widgetNode()} />);
    expect(container.querySelector("[data-widget-drag-strip]")).not.toBeNull();
    unmount();

    useCanvasStore.setState({ interactivityLocked: true });
    const locked = render(<FlowNode node={widgetNode()} />);
    expect(locked.container.querySelector("[data-widget-drag-strip]")).toBeNull();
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

describe("a Canvas Widget's buffered storage", () => {
  let restoreChannel: () => void;

  // jsdom's real MessagePort delivers on a task that `await act` does not flush.
  // The microtask channel makes a posted bag observable before the next act.
  beforeEach(() => {
    restoreChannel = installMicrotaskMessageChannel();
  });
  afterEach(() => {
    restoreChannel();
  });

  // A zustand setState copies the action into a new state object, so vi.spyOn
  // here would leak into later tests. Replace the action with a fresh mock.
  function spySave() {
    const save = vi.fn(realSaveWidgetStorage);
    useCanvasStore.setState({ saveWidgetStorage: save });
    return save;
  }

  function postStorage(port: MessagePort | undefined, storage: Record<string, string>) {
    return act(async () => {
      port?.postMessage({ kind: WIDGET_STORAGE_MESSAGE, storage });
    });
  }

  function postBlur(port: MessagePort | undefined) {
    return act(async () => {
      port?.postMessage({ kind: WIDGET_BLUR_MESSAGE });
    });
  }

  /** The frame's root; double-clicking it is how this harness enters interact mode. */
  function activate(frame: HTMLIFrameElement) {
    fireEvent.dblClick(frame.parentElement as HTMLElement);
  }

  function storedBag(): Record<string, string> {
    return (useCanvasStore.getState().doc.nodes[0] as WidgetCanvasNode).storage;
  }

  it("buffers storage messages without writing the doc while the frame is active", async () => {
    render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget") as HTMLIFrameElement;
    const port = captureWidgetPort(frame);
    const save = spySave();
    activate(frame);
    await waitFor(() => expect(frame).toHaveFocus());

    await postStorage(port, { first: "1" });
    await postStorage(port, { second: "2", theme: "dark" });

    expect(save).not.toHaveBeenCalled();
    expect(storedBag()).toEqual({});

    // A code edit rebuilds the frame with the pending bag: both messages arrived.
    await act(async () => {
      useCanvasStore.getState().previewWidgetHtml("widget", "<p>Edited</p>");
    });
    await waitFor(() => expect(frame.getAttribute("srcdoc")).toContain('"second":"2"'));
    expect(save).not.toHaveBeenCalled();

    fireEvent.blur(frame);
    await waitFor(() =>
      expect(save).toHaveBeenCalledExactlyOnceWith("widget", { second: "2", theme: "dark" })
    );
    expect(storedBag()).toEqual({ second: "2", theme: "dark" });
  });

  it("writes the last bag once when Escape leaves interact mode", async () => {
    const user = userEvent.setup();
    render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget") as HTMLIFrameElement;
    const port = captureWidgetPort(frame);
    const save = spySave();
    activate(frame);
    await waitFor(() => expect(frame).toHaveFocus());

    await postStorage(port, { first: "1" });
    await postStorage(port, { last: "42" });
    await act(async () => {
      useCanvasStore.getState().previewWidgetHtml("widget", "<p>Edited</p>");
    });
    await waitFor(() => expect(frame.getAttribute("srcdoc")).toContain('"last":"42"'));

    await user.keyboard("{Escape}");

    await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith("widget", { last: "42" }));
    expect(storedBag()).toEqual({ last: "42" });
  });

  it("writes the buffered bag when the frame blurs", async () => {
    render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget") as HTMLIFrameElement;
    const port = captureWidgetPort(frame);
    const save = spySave();

    await postStorage(port, { theme: "dark" });
    expect(save).not.toHaveBeenCalled();

    fireEvent.blur(frame);
    await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith("widget", { theme: "dark" }));
    expect(storedBag()).toEqual({ theme: "dark" });
  });

  it("writes the buffered bag when the frame reports its own blur over the port", async () => {
    render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget") as HTMLIFrameElement;
    const port = captureWidgetPort(frame);
    const save = spySave();

    await postStorage(port, { theme: "dark" });
    expect(save).not.toHaveBeenCalled();

    await postBlur(port);
    await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith("widget", { theme: "dark" }));
    expect(storedBag()).toEqual({ theme: "dark" });
  });

  it("does not write on a blur port message without a pending bag", async () => {
    render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget") as HTMLIFrameElement;
    const port = captureWidgetPort(frame);
    const save = spySave();

    await postBlur(port);
    await act(async () => {});
    expect(save).not.toHaveBeenCalled();
    expect(storedBag()).toEqual({});
  });

  it("writes the buffered bag when the frame unmounts", async () => {
    const save = spySave();
    const { unmount } = render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget") as HTMLIFrameElement;
    const port = captureWidgetPort(frame);

    await postStorage(port, { theme: "dark" });
    // A code edit shows the still-pending bag in srcdoc, proving the message
    // arrived before unmount's layout cleanup flushes it.
    await act(async () => {
      useCanvasStore.getState().previewWidgetHtml("widget", "<p>Edited</p>");
    });
    await waitFor(() => expect(frame.getAttribute("srcdoc")).toContain('"theme":"dark"'));

    unmount();
    expect(save).toHaveBeenCalledExactlyOnceWith("widget", { theme: "dark" });
    expect(storedBag()).toEqual({ theme: "dark" });
  });

  it("ignores a storage message whose values are not strings", async () => {
    render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget") as HTMLIFrameElement;
    const port = captureWidgetPort(frame);
    const save = spySave();

    await postStorage(port, { good: "1" });
    await postStorage(port, { bad: 3 } as unknown as Record<string, string>);
    await act(async () => {
      useCanvasStore.getState().previewWidgetHtml("widget", "<p>Edited</p>");
    });
    // The invalid bag never replaced the pending one.
    await waitFor(() => expect(frame.getAttribute("srcdoc")).toContain('"good":"1"'));
    expect(frame.getAttribute("srcdoc")).not.toContain('"bad"');

    fireEvent.blur(frame);
    await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith("widget", { good: "1" }));
  });

  it("does not write on blur without a pending bag", async () => {
    render(<FlowNode node={widgetNode()} />);
    const frame = screen.getByTitle("A widget") as HTMLIFrameElement;
    captureWidgetPort(frame);
    const save = spySave();

    fireEvent.blur(frame);
    await act(async () => {});
    expect(save).not.toHaveBeenCalled();
    expect(storedBag()).toEqual({});
  });
});

describe("culling", () => {
  let restoreChannel: () => void;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    restoreChannel = installMicrotaskMessageChannel();
  });

  afterEach(() => {
    vi.useRealTimers();
    restoreChannel();
  });

  it("holds the frame until the Widget has been out of view for 500 ms", () => {
    const { rerender } = render(<FlowNode node={widgetNode()} />);
    expect(screen.getByTitle("A widget")).toBeInTheDocument();

    flowState.transform = [-100000, 0, 1];
    act(() => {
      rerender(<FlowNode node={widgetNode()} />);
    });
    expect(screen.getByTitle("A widget")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByTitle("A widget")).toBeNull();
    expect(screen.getByRole("img", { name: "A widget" })).toBeInTheDocument();
  });

  it("starts with a placeholder below the live zoom", () => {
    flowState.transform = [0, 0, 0.3];
    render(<FlowNode node={widgetNode()} />);

    expect(screen.queryByTitle("A widget")).toBeNull();
    expect(screen.getByRole("img", { name: "A widget" })).toBeInTheDocument();
  });

  it("flushes storage on cull and restores it when the frame remounts", async () => {
    const { rerender } = render(<FlowNode node={widgetNode()} />);
    const port = captureWidgetPort(screen.getByTitle("A widget") as HTMLIFrameElement);

    await act(async () => {
      port?.postMessage({ kind: WIDGET_STORAGE_MESSAGE, storage: { count: "3" } });
    });

    flowState.transform = [-100000, 0, 1];
    act(() => {
      rerender(<FlowNode node={widgetNode()} />);
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(screen.getByRole("img", { name: "A widget" })).toBeInTheDocument();
    expect((useCanvasStore.getState().doc.nodes[0] as WidgetCanvasNode).storage).toEqual({
      count: "3",
    });

    flowState.transform = [0, 0, 1];
    act(() => {
      rerender(<FlowNode node={useCanvasStore.getState().doc.nodes[0] as WidgetCanvasNode} />);
    });

    const srcDoc = screen.getByTitle("A widget").getAttribute("srcdoc") ?? "";
    expect(srcDoc).toContain("count");
    expect(srcDoc).toContain("3");
  });
});
