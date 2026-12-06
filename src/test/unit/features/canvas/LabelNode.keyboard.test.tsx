import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCanvasStore } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type LabelCanvasNode } from "@/features/canvas/types";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";

vi.mock("@xyflow/react", () => ({
  Handle: () => null,
  Position: { Top: "top", Right: "right", Bottom: "bottom", Left: "left" },
  NodeResizeControl: () => null,
  ResizeControlVariant: { Line: "line", Handle: "handle" },
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/lib/platform/detect", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/detect")>()),
  isMac: () => false,
}));

const { LabelNode } = await import("@/features/canvas/nodes/LabelNode");

function connectedSides() {
  return {
    top: { connected: false, incoming: false, outgoing: false },
    right: { connected: false, incoming: false, outgoing: false },
    bottom: { connected: false, incoming: false, outgoing: false },
    left: { connected: false, incoming: false, outgoing: false },
  };
}

function labelNode(patch: Partial<LabelCanvasNode> = {}): LabelCanvasNode {
  return {
    id: "label",
    kind: "label",
    text: "",
    font: "Inter",
    size: 24,
    weight: "normal",
    align: "left",
    sizing: "auto",
    width: 200,
    bend: 0,
    rotation: 0,
    position: { x: 0, y: 0 },
    ...patch,
  };
}

function nodeProps(node: LabelCanvasNode) {
  return {
    selected: false,
    data: {
      node,
      canvasId: "canvas",
      canvasTitle: "Map",
      connectedSides: connectedSides(),
    },
  } as Parameters<typeof LabelNode>[0];
}

/** The wrapper React Flow focuses, an ancestor of the div the node draws. */
function FlowNode({ node }: { node: LabelCanvasNode }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a Canvas node wrapper is a div, as React Flow renders it.
    // biome-ignore lint/a11y/noNoninteractiveTabindex: React Flow makes that wrapper focusable so the keyboard drives the node.
    <div className="react-flow__node" role="group" tabIndex={0} aria-label={`flow node ${node.id}`}>
      <LabelNode {...nodeProps(node)} />
    </div>
  );
}

function storedLabel(): LabelCanvasNode | undefined {
  const node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === "label");
  return node?.kind === "label" ? node : undefined;
}

async function focusNode(user: ReturnType<typeof userEvent.setup>) {
  await user.tab();
  expect(screen.getByLabelText("flow node label")).toHaveFocus();
}

beforeEach(() => {
  useShortcutSettingsStore.setState({
    shortcuts: { version: 2, custom: {}, voice: {}, singleKeyEnabled: true },
  });
  useCanvasStore.setState({
    doc: { ...createDefaultCanvasDoc(), nodes: [] },
    current: null,
    editorReadOnly: false,
    interactivityLocked: false,
    selectedNodeId: null,
    selectedEdgeId: null,
    editingNodeId: null,
    pristineTextBox: null,
    colorPreview: null,
  });
});

describe("a Canvas Label on the surface", () => {
  it("opens a placed Label with a focused textarea, then Escape stores the text and returns focus", async () => {
    const user = userEvent.setup();
    const node = labelNode();
    useCanvasStore.getState().placeLabel(node);
    render(<FlowNode node={node} />);

    const textbox = screen.getByRole("textbox", { name: "canvas.labelText" });
    expect(textbox).toHaveFocus();

    await user.keyboard("Title");
    expect(textbox).toHaveValue("Title");

    await user.keyboard("{Escape}");

    expect(storedLabel()?.text).toBe("Title");
    expect(useCanvasStore.getState().editingNodeId).toBeNull();
    expect(screen.getByLabelText("flow node label")).toHaveFocus();
  });

  it("keeps Enter in the textarea as a new line and draws one block per line", async () => {
    const user = userEvent.setup();
    const node = labelNode();
    useCanvasStore.getState().placeLabel(node);
    const { rerender } = render(<FlowNode node={node} />);
    const textbox = screen.getByRole("textbox", { name: "canvas.labelText" });

    await user.keyboard("Line one{Enter}Line two");
    expect(textbox).toHaveValue("Line one\nLine two");

    await user.keyboard("{Escape}");

    expect(storedLabel()?.text).toBe("Line one\nLine two");
    rerender(<FlowNode node={storedLabel()!} />);
    expect(screen.getByText("Line one")).toBeInTheDocument();
    expect(screen.getByText("Line two")).toBeInTheDocument();
  });

  it("leaves no node in the document when Escape commits a blank pristine Label", async () => {
    const user = userEvent.setup();
    const node = labelNode();
    useCanvasStore.getState().placeLabel(node);
    render(<FlowNode node={node} />);
    expect(screen.getByRole("textbox", { name: "canvas.labelText" })).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(useCanvasStore.getState().doc.nodes).toHaveLength(0);
    expect(useCanvasStore.getState().editingNodeId).toBeNull();
    expect(screen.queryByRole("textbox", { name: "canvas.labelText" })).not.toBeInTheDocument();
  });

  it("reopens a focused Label with its stored text from F2 and from Enter", async () => {
    const user = userEvent.setup();
    const node = labelNode({ text: "Saved title" });
    useCanvasStore.setState({ doc: { ...createDefaultCanvasDoc(), nodes: [node] } });
    render(<FlowNode node={node} />);
    await focusNode(user);

    await user.keyboard("{F2}");
    let textbox = screen.getByRole("textbox", { name: "canvas.labelText" });
    expect(textbox).toHaveFocus();
    expect(textbox).toHaveValue("Saved title");

    await user.keyboard("{Escape}");
    expect(screen.getByLabelText("flow node label")).toHaveFocus();

    await user.keyboard("{Enter}");
    textbox = screen.getByRole("textbox", { name: "canvas.labelText" });
    expect(textbox).toHaveFocus();
    expect(textbox).toHaveValue("Saved title");
  });

  it("shows the placeholder for an empty draft without ever storing it", async () => {
    const user = userEvent.setup();
    const node = labelNode();
    useCanvasStore.getState().placeLabel(node);
    render(<FlowNode node={node} />);
    const textbox = screen.getByRole("textbox", { name: "canvas.labelText" });

    expect(textbox).toHaveAttribute("placeholder", "canvas.labelPlaceholder");
    expect(screen.getByText("canvas.labelPlaceholder")).toBeInTheDocument();
    expect(storedLabel()?.text).toBe("");

    await user.keyboard("Typed");

    expect(screen.queryByText("canvas.labelPlaceholder")).not.toBeInTheDocument();
    expect(storedLabel()?.text).toBe("");
  });

  it("commits the draft on blur while the node is still editing", async () => {
    const user = userEvent.setup();
    const node = labelNode();
    useCanvasStore.getState().placeLabel(node);
    render(<FlowNode node={node} />);
    const textbox = screen.getByRole("textbox", { name: "canvas.labelText" });
    expect(textbox).toHaveFocus();

    await user.keyboard("Blurred text");
    await user.click(screen.getByLabelText("flow node label"));

    expect(storedLabel()?.text).toBe("Blurred text");
    expect(useCanvasStore.getState().editingNodeId).toBe("label");
  });
});
