import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCanvasStore } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type LabelCanvasNode } from "@/features/canvas/types";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import { LABEL_LINE_HEIGHT, labelBendPath } from "@/lib/label-layout";

const { mockUpdateNodeInternals } = vi.hoisted(() => ({ mockUpdateNodeInternals: vi.fn() }));

vi.mock("@xyflow/react", () => ({
  Handle: () => null,
  Position: { Top: "top", Right: "right", Bottom: "bottom", Left: "left" },
  NodeResizeControl: () => null,
  ResizeControlVariant: { Line: "line", Handle: "handle" },
  useUpdateNodeInternals: () => mockUpdateNodeInternals,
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
    past: [],
    future: [],
  });
  mockUpdateNodeInternals.mockClear();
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

  it("draws a bent one-line Label along its arc", () => {
    const node = labelNode({ text: "North", bend: 10 });
    useCanvasStore.setState({ doc: { ...createDefaultCanvasDoc(), nodes: [node] } });
    const { container } = render(<FlowNode node={node} />);

    const textPath = container.querySelector("textPath");
    expect(textPath?.textContent).toBe("North");
    const href = textPath?.getAttribute("href");
    expect(href).toMatch(/^#/);
    const path = container.querySelector("path");
    expect(path?.id).toBe(href?.slice(1));

    const d = path?.getAttribute("d") ?? "";
    expect(d).toContain(" Q ");
    const [, baseline, controlY, width] = d.match(/^M \S+ (\S+) Q \S+ (\S+) (\S+) \S+$/) ?? [];
    expect(Number(baseline)).toBeCloseTo((node.size * LABEL_LINE_HEIGHT) / 2, 2);
    expect(Number(controlY)).toBeCloseTo(Number(baseline) - 2 * 10, 2);
    expect(d).toBe(labelBendPath(Number(width), 10, (node.size * LABEL_LINE_HEIGHT) / 2));
  });

  it("arches a Fixed width Label over its own text, placed by alignment", () => {
    const node = labelNode({
      text: "North",
      bend: 10,
      sizing: "fixed",
      width: 400,
      align: "right",
    });
    const { container } = render(<FlowNode node={node} />);

    const width = Number(container.querySelector("svg")?.getAttribute("width"));
    expect(width).toBeLessThan(400);

    const d = container.querySelector("path")?.getAttribute("d") ?? "";
    const [, , , , , endX] = d.match(/^M (\S+) (\S+) Q (\S+) (\S+) (\S+) (\S+)$/) ?? [];
    expect(Number(endX)).toBeCloseTo(width, 2);

    expect(container.querySelector("textPath")?.textContent).toBe("North");
    expect(container.querySelector("textPath")?.getAttribute("startOffset")).toBe("50%");
    expect(container.querySelector("text")?.getAttribute("text-anchor")).toBe("middle");
  });

  it("draws a Label of several lines straight and keeps its bend", () => {
    const node = labelNode({ text: "North\nSea", bend: 10 });
    useCanvasStore.setState({ doc: { ...createDefaultCanvasDoc(), nodes: [node] } });
    const { container, rerender } = render(<FlowNode node={node} />);

    expect(container.querySelector("textPath")).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
    expect(screen.getByText("North")).toBeInTheDocument();
    expect(screen.getByText("Sea")).toBeInTheDocument();

    rerender(<FlowNode node={labelNode({ text: "North", bend: 10 })} />);
    expect(container.querySelector("textPath")?.textContent).toBe("North");
  });

  it("draws a bendless one-line Label without an svg", () => {
    const node = labelNode({ text: "North", bend: 0 });
    const { container } = render(<FlowNode node={node} />);

    expect(container.querySelector("svg")).toBeNull();
    expect(screen.getByText("North")).toBeInTheDocument();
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

describe("a focused Canvas Label's turn and scale Commands", () => {
  function renderFocused(node: LabelCanvasNode) {
    useCanvasStore.setState({ doc: { ...createDefaultCanvasDoc(), nodes: [node] } });
    const user = userEvent.setup();
    const view = render(<FlowNode node={node} />);
    return { user, rerender: view.rerender };
  }

  function nodeIds(): string[] {
    return useCanvasStore.getState().doc.nodes.map((node) => node.id);
  }

  /** Three nodes, Label in the middle, so stacking has somewhere to move it. */
  function renderThreeNodes() {
    const nodes = [
      labelNode({ id: "first" }),
      labelNode({ id: "label" }),
      labelNode({ id: "last" }),
    ];
    useCanvasStore.setState({ doc: { ...createDefaultCanvasDoc(), nodes } });
    const user = userEvent.setup();
    render(
      <>
        <FlowNode node={nodes[0]} />
        <FlowNode node={nodes[1]} />
        <FlowNode node={nodes[2]} />
      </>
    );
    return user;
  }

  async function focusMiddle(user: ReturnType<typeof userEvent.setup>) {
    await user.tab();
    await user.tab();
    expect(screen.getByLabelText("flow node label")).toHaveFocus();
  }

  it("turns 15° with . and draws the turn with its handles inside the rotated Label", async () => {
    const { user, rerender } = renderFocused(labelNode());
    await focusNode(user);
    expect(
      (screen.getByLabelText("flow node label").firstElementChild as HTMLElement).style.transform
    ).toBe("");

    mockUpdateNodeInternals.mockClear();
    await user.keyboard(".");

    expect(storedLabel()?.rotation).toBe(15);
    expect(useCanvasStore.getState().past).toHaveLength(1);
    // React Flow feeds the committed node back as data on the next render.
    rerender(<FlowNode node={storedLabel()!} />);
    const drawn = screen.getByLabelText("flow node label").firstElementChild as HTMLElement;
    expect(drawn.style.transform).toBe("rotate(15deg)");
    expect(drawn.style.transformOrigin).toBe("center");
    expect(mockUpdateNodeInternals).toHaveBeenCalledWith("label");
  });

  it("turns from 0 to 345 with ,", async () => {
    const { user } = renderFocused(labelNode());
    await focusNode(user);

    await user.keyboard(",");

    expect(storedLabel()?.rotation).toBe(345);
  });

  it("turns 1° with Shift+.", async () => {
    const { user } = renderFocused(labelNode());
    await focusNode(user);

    await user.keyboard("{Shift>}.{/Shift}");

    expect(storedLabel()?.rotation).toBe(1);
  });

  it("turns from 0 to 359 with Shift+,", async () => {
    const { user } = renderFocused(labelNode());
    await focusNode(user);

    await user.keyboard("{Shift>},{/Shift}");

    expect(storedLabel()?.rotation).toBe(359);
  });

  it("grows font size 10% with ] and leaves an Auto width Label's width alone", async () => {
    const { user } = renderFocused(labelNode());
    await focusNode(user);

    await user.keyboard("]");

    expect(storedLabel()?.size).toBeCloseTo(26.4);
    expect(storedLabel()?.width).toBe(200);
    expect(storedLabel()?.sizing).toBe("auto");
  });

  it("shrinks font size and fixed width 10% with [", async () => {
    const { user } = renderFocused(labelNode({ sizing: "fixed" }));
    await focusNode(user);

    // user-event escapes a literal [ by doubling it.
    await user.keyboard("[[");

    expect(storedLabel()?.size).toBeCloseTo(24 / 1.1);
    expect(storedLabel()?.width).toBeCloseTo(200 / 1.1);
    expect(storedLabel()?.sizing).toBe("fixed");
  });

  it("grows a middle Label with ] without changing the node order", async () => {
    const user = renderThreeNodes();
    await focusMiddle(user);

    await user.keyboard("]");

    expect(storedLabel()?.size).toBeCloseTo(26.4);
    expect(nodeIds()).toEqual(["first", "label", "last"]);
  });

  it("brings a middle Label to the front with Control+]", async () => {
    const user = renderThreeNodes();
    await focusMiddle(user);

    await user.keyboard("{Control>}]{/Control}");

    expect(nodeIds()).toEqual(["first", "last", "label"]);
  });

  it("sends a middle Label to the back with Control+[", async () => {
    const user = renderThreeNodes();
    await focusMiddle(user);

    // user-event escapes a literal [ by doubling it.
    await user.keyboard("{Control>}[[{/Control}");

    expect(nodeIds()).toEqual(["label", "first", "last"]);
  });

  it("does not turn a locked Label with .", async () => {
    const { user } = renderFocused(labelNode({ locked: true }));
    await focusNode(user);

    await user.keyboard(".");

    expect(storedLabel()?.rotation).toBe(0);
    expect(useCanvasStore.getState().past).toHaveLength(0);
  });

  it("restores the turn with one undo", async () => {
    const { user } = renderFocused(labelNode());
    await focusNode(user);

    await user.keyboard(".");
    expect(storedLabel()?.rotation).toBe(15);
    expect(useCanvasStore.getState().past).toHaveLength(1);

    act(() => useCanvasStore.getState().undo());

    expect(storedLabel()?.rotation).toBe(0);
    expect(useCanvasStore.getState().past).toHaveLength(0);
  });

  it("lists the four turns under one Turn entry in the keyboard-opened Item Menu", async () => {
    const { user } = renderFocused(labelNode());
    await focusNode(user);

    await user.keyboard("{Shift>}{F10}{/Shift}");

    await screen.findByRole("menuitem", { name: "canvas.turn" });
  });
});
