import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultCanvasDoc, type LightweightCanvasNode } from "@/features/canvas/types";
import { useCanvasStore } from "@/features/canvas/store";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";

vi.mock("@xyflow/react", () => ({
  Handle: () => null,
  Position: { Top: "top", Right: "right", Bottom: "bottom", Left: "left" },
  NodeResizeControl: () => null,
  ResizeControlVariant: { Line: "line", Handle: "handle" },
  useStoreApi: () => ({
    getState: () => ({ transform: [0, 0, 1], width: 1000, height: 800, nodeLookup: new Map() }),
  }),
  useStore: (selector: (state: { transform: [number, number, number] }) => unknown) =>
    selector({ transform: [0, 0, 1] }),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/lib/platform/detect", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/detect")>()),
  isMac: () => false,
}));

const { LightweightNode } = await import("@/features/canvas/nodes/LightweightNode");

function connectedSides() {
  return {
    top: { connected: false, incoming: false, outgoing: false },
    right: { connected: false, incoming: false, outgoing: false },
    bottom: { connected: false, incoming: false, outgoing: false },
    left: { connected: false, incoming: false, outgoing: false },
  };
}

function nodeProps(node: LightweightCanvasNode) {
  return {
    selected: false,
    data: {
      node,
      canvasId: "canvas",
      canvasTitle: "Map",
      connectedSides: connectedSides(),
    },
  } as Parameters<typeof LightweightNode>[0];
}

function textBox(id: string): LightweightCanvasNode {
  return { id, kind: "text", html: `<p>${id}</p>`, position: { x: 0, y: 0 } };
}

/**
 * A Text Box inside the wrapper React Flow gives every node: `.react-flow__node`
 * is the element React Flow focuses for keyboard selection, and it is an
 * ancestor of the div the node's Item Menu is anchored to.
 */
function FlowNode({ id }: { id: string }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a Canvas node wrapper is a div, as React Flow renders it.
    // biome-ignore lint/a11y/noNoninteractiveTabindex: React Flow makes that wrapper focusable so the keyboard drives the node.
    <div className="react-flow__node" role="group" tabIndex={0} aria-label={`flow node ${id}`}>
      <LightweightNode {...nodeProps(textBox(id))} />
    </div>
  );
}

function nodeIds(): string[] {
  return useCanvasStore.getState().doc.nodes.map((node) => node.id);
}

function nodeLocked(id: string): true | undefined {
  return useCanvasStore.getState().doc.nodes.find((node) => node.id === id)?.locked;
}

beforeEach(() => {
  // `canvasNode.delete` and `canvasNode.connect` ship no default key
  // (src/lib/shortcut-registry.ts), so the author assigns one: the Custom
  // Shortcut is its only keyboard route, and the one these tests drive.
  useShortcutSettingsStore.setState({
    shortcuts: {
      version: 2,
      custom: {
        "canvasNode.delete": [["Mod+Shift+x"]],
        "canvasNode.connect": [["Mod+Shift+c"]],
        "canvasNode.toggleLock": [["Mod+Shift+l"]],
      },
      voice: {},
      singleKeyEnabled: true,
    },
  });
  useCanvasStore.setState({
    doc: { ...createDefaultCanvasDoc(), nodes: [textBox("first"), textBox("second")] },
    current: null,
    editorReadOnly: false,
    interactivityLocked: false,
    editingNodeId: null,
    selectedNodeId: null,
    selectedEdgeId: null,
    pristineTextBox: null,
    colorPreview: null,
  });
});

describe("a Canvas node's Commands from the keyboard", () => {
  it("deletes the focused node when the React Flow wrapper holds focus", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <FlowNode id="first" />
      </MemoryRouter>
    );

    await user.tab();
    expect(screen.getByLabelText("flow node first")).toHaveFocus();

    await user.keyboard("{Control>}{Shift>}X{/Shift}{/Control}");

    expect(nodeIds()).toEqual(["second"]);
  });

  it("toggles the focused node's lock with Mod+Shift+l", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <FlowNode id="first" />
      </MemoryRouter>
    );

    await user.tab();
    expect(screen.getByLabelText("flow node first")).toHaveFocus();

    await user.keyboard("{Control>}{Shift>}L{/Shift}{/Control}");
    expect(nodeLocked("first")).toBe(true);

    await user.keyboard("{Control>}{Shift>}L{/Shift}{/Control}");
    expect(nodeLocked("first")).toBeUndefined();
  });

  it("duplicates the focused node with the default Mod+d", async () => {
    const user = userEvent.setup();
    useCanvasStore.setState({
      doc: { ...createDefaultCanvasDoc(), nodes: [textBox("first")] },
    });
    render(
      <MemoryRouter>
        <FlowNode id="first" />
      </MemoryRouter>
    );

    await user.tab();
    expect(screen.getByLabelText("flow node first")).toHaveFocus();

    await user.keyboard("{Control>}d{/Control}");

    const ids = nodeIds();
    expect(ids).toHaveLength(2);
    const copyId = ids.find((id) => id !== "first");
    expect(copyId).toBeDefined();
    expect(useCanvasStore.getState().selectedNodeId).toBe(copyId);
    expect(useCanvasStore.getState().selectedNodeId).not.toBe("first");
  });

  /** Three Text Boxes, with the middle one focused for the stacking keys. */
  function renderThreeTextBoxes() {
    useCanvasStore.setState({
      doc: {
        ...createDefaultCanvasDoc(),
        nodes: [textBox("first"), textBox("middle"), textBox("last")],
      },
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <FlowNode id="first" />
        <FlowNode id="middle" />
        <FlowNode id="last" />
      </MemoryRouter>
    );
    return user;
  }

  async function focusMiddle(user: ReturnType<typeof userEvent.setup>) {
    await user.tab();
    await user.tab();
    expect(screen.getByLabelText("flow node middle")).toHaveFocus();
  }

  it("moves the focused middle node forward with ]", async () => {
    const user = renderThreeTextBoxes();
    await focusMiddle(user);

    await user.keyboard("]");

    expect(nodeIds()).toEqual(["first", "last", "middle"]);
  });

  it("moves the focused middle node backward with [", async () => {
    const user = renderThreeTextBoxes();
    await focusMiddle(user);

    // user-event escapes a literal [ by doubling it.
    await user.keyboard("[[");

    expect(nodeIds()).toEqual(["middle", "first", "last"]);
  });

  it("brings the focused middle node to the front with Control+]", async () => {
    const user = renderThreeTextBoxes();
    await focusMiddle(user);

    await user.keyboard("{Control>}]{/Control}");

    expect(nodeIds()).toEqual(["first", "last", "middle"]);
  });

  it("sends the focused middle node to the back with Control+[", async () => {
    const user = renderThreeTextBoxes();
    await focusMiddle(user);

    // user-event escapes a literal [ by doubling it.
    await user.keyboard("{Control>}[[{/Control}");

    expect(nodeIds()).toEqual(["middle", "first", "last"]);
  });

  it("sends the focused node to back from the keyboard-opened Item Menu", async () => {
    const user = renderThreeTextBoxes();
    await focusMiddle(user);

    await user.keyboard("{Shift>}{F10}{/Shift}");
    const menu = await screen.findByRole("menu", { name: "canvas.nodeActions" });
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));

    // A menu entry with a Shortcut appends its hint to the accessible name, so
    // match the label as a literal substring rather than requiring an exact name.
    const item = screen.getByRole("menuitem", { name: /canvas\.sendToBack/ });
    for (let step = 0; step < 8 && document.activeElement !== item; step += 1) {
      await user.keyboard("{ArrowDown}");
    }
    expect(item).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(nodeIds()).toEqual(["middle", "first", "last"]);
  });

  it("starts the Connect picker for the focused node when the wrapper holds focus", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <FlowNode id="first" />
      </MemoryRouter>
    );

    await user.tab();
    expect(screen.getByLabelText("flow node first")).toHaveFocus();

    await user.keyboard("{Control>}{Shift>}C{/Shift}{/Control}");

    // The Connect action (CanvasNodeMenu.tsx) arms the connection picker for
    // that node and selects it.
    expect(useCanvasStore.getState().connectSourceNodeId).toBe("first");
    expect(useCanvasStore.getState().selectedNodeId).toBe("first");
  });

  it("leaves other nodes' Commands disabled", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <FlowNode id="first" />
        <FlowNode id="second" />
      </MemoryRouter>
    );

    await user.tab();
    expect(screen.getByLabelText("flow node first")).toHaveFocus();

    await user.keyboard("{Control>}{Shift>}X{/Shift}{/Control}");

    expect(nodeIds()).toEqual(["second"]);
  });

  it("does nothing while focus is outside the node", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <button type="button">outside</button>
        <FlowNode id="first" />
      </MemoryRouter>
    );

    await user.tab();
    expect(screen.getByRole("button", { name: "outside" })).toHaveFocus();

    await user.keyboard("{Control>}{Shift>}X{/Shift}{/Control}");

    expect(nodeIds()).toEqual(["first", "second"]);
  });
});
