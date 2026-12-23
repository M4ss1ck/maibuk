import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Schema } from "@tiptap/pm/model";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useEditor: vi.fn(),
  updateTextBox: vi.fn(),
  beginNodeEdit: vi.fn(),
  endNodeEdit: vi.fn(),
  state: {} as Record<string, unknown>,
}));

vi.mock("@tiptap/react", () => ({
  EditorContent: (props: {
    editor: { view?: { dom?: HTMLElement } };
    onBlur?: () => void;
    onFocus?: () => void;
    onKeyDown?: (event: unknown) => void;
  }) => {
    const attach = (node: HTMLDivElement | null) => {
      const dom = props.editor?.view?.dom;
      if (node && dom && !node.contains(dom)) node.append(dom);
    };
    return (
      <div
        data-testid="editor-content"
        ref={attach}
        onBlur={props.onBlur}
        onFocus={props.onFocus}
        onKeyDown={props.onKeyDown}
      />
    );
  },
  useEditor: mocks.useEditor,
}));

vi.mock("@xyflow/react", () => ({
  Handle: () => null,
  Position: { Top: "top", Right: "right", Bottom: "bottom", Left: "left" },
  NodeResizeControl: () => null,
  ResizeControlVariant: { Line: "line", Handle: "handle" },
  useReactFlowStoreApi: () => {
    const store = {
      getState: () => ({ transform: [0, 0, 1], width: 1000, height: 800, nodeLookup: new Map() }),
    };
    return { viewportStore: store, nodesStore: store };
  },
  useViewportStore: (selector: (state: { transform: [number, number, number] }) => unknown) =>
    selector({ transform: [0, 0, 1] }),
}));

vi.mock("../../../../features/canvas/store", () => {
  const useCanvasStore = (selector: (state: Record<string, unknown>) => unknown) =>
    selector(mocks.state);
  useCanvasStore.getState = () => mocks.state;
  return { useCanvasStore };
});

vi.mock("../../../../features/canvas/nodes/NodeFormatBubble", () => ({
  NodeFormatBubble: ({ bubbleRef }: { bubbleRef?: { current: HTMLElement | null } }) => (
    <div
      ref={(element) => {
        if (bubbleRef) bubbleRef.current = element;
      }}
    >
      <button type="button">Format selection</button>
    </div>
  ),
}));

vi.mock("../../../../components/editor/FootnoteList", () => ({
  FootnoteList: () => null,
}));

vi.mock("../../../../components/editor/ImageContextMenu", () => ({
  ImageContextMenu: () => null,
}));

vi.mock("../../../../components/editor/useClipboardProbe", () => ({
  fallbackPaste: vi.fn(),
  pasteWithoutFormatting: vi.fn(),
  probeClipboard: vi.fn().mockResolvedValue({ canPaste: false, hasFormatting: false }),
  useClipboardProbe: () => vi.fn().mockResolvedValue({ canPaste: false, hasFormatting: false }),
}));

vi.mock("../../../../lib/spellcheck", () => ({
  spellCheckService: { suggest: vi.fn().mockResolvedValue([]) },
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

const { LightweightNode } = await import("@/features/canvas/nodes/LightweightNode");

function textBox() {
  return {
    id: "node",
    kind: "text",
    html: "<p>Idea</p>",
    position: { x: 0, y: 0 },
  };
}

function connectedSides() {
  return {
    top: { connected: false, incoming: false, outgoing: false },
    right: { connected: false, incoming: false, outgoing: false },
    bottom: { connected: false, incoming: false, outgoing: false },
    left: { connected: false, incoming: false, outgoing: false },
  };
}

function renderEditingNode() {
  return render(
    <LightweightNode
      {...({
        selected: false,
        data: {
          node: textBox(),
          canvasId: "canvas",
          canvasTitle: "Map",
          connectedSides: connectedSides(),
        },
      } as Parameters<typeof LightweightNode>[0])}
    />
  );
}

function fakeEditor(misspelling: { word: string; from: number; to: number } | null = null) {
  const dom = document.createElement("div");
  dom.tabIndex = -1;
  const schema = new Schema({
    nodes: {
      doc: { content: "paragraph+" },
      paragraph: { content: "text*" },
      text: {},
    },
  });
  const doc = schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Idea")])]);
  const transaction = { setSelection: vi.fn(), scrollIntoView: vi.fn() };
  transaction.setSelection.mockReturnValue(transaction);
  transaction.scrollIntoView.mockReturnValue(transaction);
  const run = vi.fn();
  const insertContentAt = vi.fn(() => ({ run }));
  const focus = vi.fn(() => ({ insertContentAt, run }));
  const editor = {
    isFocused: false,
    deferFocusCommand: false,
    isDestroyed: false,
    isEditable: true,
    getHTML: vi.fn(() => "<p>Idea</p>"),
    getAttributes: () => ({}),
    on: vi.fn(),
    off: vi.fn(),
    view: {
      dom,
      dispatch: vi.fn(),
      posAtCoords: vi.fn(() => ({ pos: 2, inside: 0 })),
      posAtDOM: vi.fn(() => 1),
      coordsAtPos: vi.fn(() => ({ top: 10, bottom: 20, left: 10, right: 10 })),
      focus: vi.fn(() => dom.focus()),
    },
    state: {
      selection: { empty: false, from: 1, to: 3 },
      doc,
      tr: transaction,
    },
    storage: { spellCheck: misspelling ? { getMisspellingAt: () => misspelling } : {} },
    commands: {
      focus: vi.fn(() => {
        if (editor.deferFocusCommand) {
          requestAnimationFrame(() => dom.focus());
          return;
        }
        editor.isFocused = true;
      }),
      addToDictionary: vi.fn(),
      clearSearchHighlights: vi.fn(),
    },
    chain: vi.fn(() => ({
      focus,
      insertContentAt,
      run,
      setTextSelection: vi.fn(() => ({ extendMarkRange: vi.fn(() => ({ run })) })),
    })),
  };

  dom.addEventListener("focus", () => {
    editor.isFocused = true;
  });
  dom.addEventListener("blur", () => {
    editor.isFocused = false;
  });

  return { editor, dom };
}

async function nextFrame() {
  await act(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      })
  );
}

describe("Text Box context menu while editing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // deprecated-api: stubs the Copy path EditorContextMenu calls; jsdom has none.
    document.execCommand = vi.fn(() => true);
    mocks.state = {
      updateTextBox: mocks.updateTextBox,
      selectNode: vi.fn(),
      editorReadOnly: false,
      interactivityLocked: false,
      editingNodeId: "node",
      beginNodeEdit: mocks.beginNodeEdit,
      endNodeEdit: mocks.endNodeEdit,
    };
  });

  it("opens the editor menu on a right click and keeps the node while an action runs", async () => {
    const user = userEvent.setup();
    const { editor, dom } = fakeEditor();
    mocks.useEditor.mockReturnValue(editor);
    renderEditingNode();

    act(() => dom.focus());
    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 10,
      clientY: 10,
    });
    dom.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    await screen.findByRole("menu");
    expect(mocks.updateTextBox).not.toHaveBeenCalled();

    const copy = screen.getByRole("menuitem", { name: "Copy" });
    act(() => copy.focus());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await nextFrame();

    expect(mocks.updateTextBox).not.toHaveBeenCalled();
    expect(mocks.endNodeEdit).not.toHaveBeenCalled();

    editor.isFocused = false;
    fireEvent.focusOut(screen.getByTestId("editor-content"));
    expect(mocks.updateTextBox).toHaveBeenCalledWith("node", { html: "<p>Idea</p>" });
  });

  it("keeps the node editing when Escape closes the editor menu", async () => {
    const user = userEvent.setup();
    const { editor, dom } = fakeEditor();
    mocks.useEditor.mockReturnValue(editor);
    renderEditingNode();

    act(() => dom.focus());
    await nextFrame();
    editor.deferFocusCommand = true;

    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 10,
      clientY: 10,
    });
    dom.dispatchEvent(event);

    const menu = await screen.findByRole("menu");
    const copy = screen.getByRole("menuitem", { name: "Copy" });
    act(() => copy.focus());
    expect(menu.contains(document.activeElement)).toBe(true);

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await nextFrame();

    expect(editor.isFocused).toBe(true);
    expect(document.activeElement).toBe(dom);
    expect(mocks.updateTextBox).not.toHaveBeenCalled();
    expect(mocks.endNodeEdit).not.toHaveBeenCalled();
  });

  it("keeps editing after Add to Dictionary, whose action leaves focus on the menu's hidden trigger", async () => {
    const { editor, dom } = fakeEditor({ word: "Idea", from: 1, to: 5 });
    mocks.useEditor.mockReturnValue(editor);
    renderEditingNode();
    const trigger = screen.getByRole("button", { name: "Editor options" });

    act(() => dom.focus());
    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 10,
      clientY: 10,
    });
    dom.dispatchEvent(event);

    const item = await screen.findByRole("menuitem", { name: "Add to Dictionary" });
    act(() => item.focus());
    fireEvent.keyDown(item, { key: "Enter" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    act(() => trigger.focus());
    await nextFrame();

    expect(mocks.updateTextBox).not.toHaveBeenCalled();
    expect(mocks.endNodeEdit).not.toHaveBeenCalled();
  });

  it("commits the text when the menu closes and an outside control takes focus", async () => {
    const user = userEvent.setup();
    const { editor, dom } = fakeEditor();
    mocks.useEditor.mockReturnValue(editor);
    renderEditingNode();
    render(<button type="button">Elsewhere</button>);
    const elsewhere = screen.getByRole("button", { name: "Elsewhere" });

    act(() => dom.focus());
    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 10,
      clientY: 10,
    });
    dom.dispatchEvent(event);

    const copy = await screen.findByRole("menuitem", { name: "Copy" });
    act(() => copy.focus());
    await user.pointer({ target: elsewhere, keys: "[MouseLeft]" });
    act(() => elsewhere.focus());
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await nextFrame();

    expect(mocks.updateTextBox).toHaveBeenCalledWith("node", { html: "<p>Idea</p>" });
  });

  it("keeps editing when focus moves into the node's selection bubble", () => {
    const { editor, dom } = fakeEditor();
    mocks.useEditor.mockReturnValue(editor);
    renderEditingNode();

    act(() => dom.focus());
    act(() => screen.getByRole("button", { name: "Format selection" }).focus());

    expect(mocks.updateTextBox).not.toHaveBeenCalled();
    expect(mocks.endNodeEdit).not.toHaveBeenCalled();
  });

  it("prevents the browser menu on a right click on the Text Box padding", () => {
    const { editor } = fakeEditor();
    mocks.useEditor.mockReturnValue(editor);
    renderEditingNode();

    const padding = screen.getByTestId("editor-content").closest(".group");
    expect(padding).not.toBeNull();
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    padding?.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(mocks.updateTextBox).not.toHaveBeenCalled();
  });

  it("anchors a right-clicked Text Box's Item Menu at the pointer", async () => {
    const user = userEvent.setup();
    mocks.state.editingNodeId = null;
    renderEditingNode();

    fireEvent.contextMenu(screen.getByText("Idea"), { clientX: 120, clientY: 80 });

    await screen.findByRole("menu");
    const anchors = Array.from(
      document.body.querySelectorAll<HTMLSpanElement>('span[aria-hidden="true"]')
    ).filter((span) => span.style.position === "fixed");
    expect(anchors).toHaveLength(1);
    expect(anchors[0].style.left).toBe("120px");
    expect(anchors[0].style.top).toBe("80px");
    expect(anchors[0].style.width).toBe("0px");
    expect(anchors[0].style.height).toBe("0px");
    expect(anchors[0].style.pointerEvents).toBe("none");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(document.body.querySelector('span[aria-hidden="true"][style*="fixed"]')).toBeNull();
  });

  it("keeps the node anchor when Shift+F10 opens a Text Box's Item Menu", async () => {
    const user = userEvent.setup();
    mocks.state.editingNodeId = null;
    const { container } = renderEditingNode();
    const node = container.querySelector<HTMLElement>(".group");
    expect(node).not.toBeNull();
    node!.tabIndex = 0;
    act(() => node!.focus());

    await user.keyboard("{Shift>}{F10}{/Shift}");

    await screen.findByRole("menu");
    expect(document.body.querySelector('span[aria-hidden="true"][style*="fixed"]')).toBeNull();
  });
});
