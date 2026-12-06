import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Schema } from "@tiptap/pm/model";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSettingsStore } from "@/features/settings/store";
import { isBlankTextBoxHtml } from "@/features/canvas/nodes/staticRichText";

const mocks = vi.hoisted(() => ({
  useEditor: vi.fn(),
  updateTextBox: vi.fn(),
  beginNodeEdit: vi.fn(),
  endNodeEdit: vi.fn(),
  state: {} as Record<string, unknown>,
}));

vi.mock("@tiptap/react", () => ({
  EditorContent: (props: {
    onKeyDown?: (event: unknown) => void;
    onBlur?: (event: unknown) => void;
  }) => (
    <div data-testid="editor-content" onKeyDown={props.onKeyDown} onBlur={props.onBlur}>
      <div data-testid="prosemirror" />
    </div>
  ),
  useEditor: mocks.useEditor,
}));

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

vi.mock("../../../../features/canvas/store", () => {
  const useCanvasStore = (selector: (state: Record<string, unknown>) => unknown) =>
    selector(mocks.state);
  // The commit path reads the pristine marker straight from the store.
  useCanvasStore.getState = () => mocks.state;
  return { useCanvasStore };
});

vi.mock("../../../../features/canvas/nodes/NodeFormatBubble", () => ({
  NodeFormatBubble: () => null,
}));

vi.mock("../../../../components/editor/FootnoteList", () => ({
  FootnoteList: () => <div data-testid="footnote-list" />,
}));

vi.mock("../../../../components/editor/ImageContextMenu", () => ({
  ImageContextMenu: () => null,
}));

vi.mock("../../../../components/editor/EditorContextMenu", () => ({
  EditorContextMenu: () => null,
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

const { LightweightNode } = await import("@/features/canvas/nodes/LightweightNode");

function textBox(overrides: Record<string, unknown> = {}) {
  return {
    id: "node",
    kind: "text",
    html: "<p>Idea</p>",
    position: { x: 0, y: 0 },
    ...overrides,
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

function nodeElement(node: Record<string, unknown> = textBox()) {
  return (
    <LightweightNode
      {...({
        selected: false,
        data: { node, canvasId: "canvas", canvasTitle: "Map", connectedSides: connectedSides() },
      } as Parameters<typeof LightweightNode>[0])}
    />
  );
}

function renderNode(node: Record<string, unknown> = textBox()) {
  return render(nodeElement(node));
}

/**
 * A mock editor that can place a caret when it opens. The document is a real
 * ProseMirror one, because the opening effect asks Selection for the end of it.
 */
function mockOpenEditor() {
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
  const view = { dispatch: vi.fn(), focus: vi.fn() };
  mocks.useEditor.mockReturnValue({
    commands: { focus: vi.fn(), clearSearchHighlights: vi.fn() },
    getAttributes: () => ({}),
    on: vi.fn(),
    off: vi.fn(),
    state: { doc, tr: transaction },
    view,
    getHTML: vi.fn(() => "<p>Idea</p>"),
  });
  return { doc, transaction, view };
}

describe("LightweightNode editor lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state = {
      updateTextBox: mocks.updateTextBox,
      editorReadOnly: false,
      interactivityLocked: false,
      editingNodeId: null,
      beginNodeEdit: mocks.beginNodeEdit,
      endNodeEdit: mocks.endNodeEdit,
    };
  });

  it("marks its static content with the app language", () => {
    useSettingsStore.setState({ language: "es" });

    renderNode();

    const content = screen.getByText("Idea").closest(".canvas-node-content");
    expect(content?.getAttribute("lang")).toBe("es");
  });

  it("passes the app language to the editor that opens the node", async () => {
    useSettingsStore.setState({ language: "es" });
    mocks.state.editingNodeId = "node";
    mocks.useEditor.mockReturnValue({
      commands: { focus: vi.fn(), clearSearchHighlights: vi.fn() },
      getAttributes: () => ({}),
      on: vi.fn(),
      off: vi.fn(),
      getHTML: vi.fn(() => "<p>Idea</p>"),
    });
    renderNode();

    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());
    expect(mocks.useEditor.mock.calls[0][0].editorProps.attributes.lang).toBe("es");
  });

  it("does not create a Tiptap editor while the node is idle", () => {
    renderNode();

    expect(screen.getByText("Idea")).toBeInTheDocument();
    expect(mocks.useEditor).not.toHaveBeenCalled();
  });

  it("shows the placeholder in an idle Text Box with no text", () => {
    renderNode(textBox({ html: "<p></p>" }));

    // The real i18n loads here, so the placeholder shows its English copy (en.json).
    expect(screen.getByText("Type something…")).toBeInTheDocument();
    expect(mocks.useEditor).not.toHaveBeenCalled();
  });

  it("does not show the placeholder once the Text Box has text", () => {
    renderNode();

    expect(screen.queryByText("Type something…")).not.toBeInTheDocument();
  });

  it("asks the store to begin editing on double click (the pointer path)", () => {
    renderNode();

    fireEvent.doubleClick(screen.getByText("Idea"));

    expect(mocks.beginNodeEdit).toHaveBeenCalledWith("node");
  });

  it("leaves autofocus off, so TipTap's deferred focus cannot reset a selection", () => {
    mocks.state.editingNodeId = "node";
    mockOpenEditor();
    renderNode();

    expect(mocks.useEditor).toHaveBeenCalledWith(expect.objectContaining({ autofocus: false }));
  });

  it("places the caret at the end and focuses during the commit that opens the editor", () => {
    mocks.state.editingNodeId = "node";
    const { doc, transaction, view } = mockOpenEditor();

    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    // flushSync commits synchronously; a passive effect (or TipTap's
    // requestAnimationFrame) would not have run yet. The keystroke after T or
    // F2 arrives this early in WebKit, so the caret must already be placed and
    // the view already focused.
    flushSync(() => {
      root.render(nodeElement());
    });

    expect(transaction.setSelection).toHaveBeenCalledTimes(1);
    const selection = transaction.setSelection.mock.calls[0][0];
    expect(selection.from).toBe(doc.content.size - 1);
    expect(selection.to).toBe(doc.content.size - 1);
    expect(view.dispatch).toHaveBeenCalledWith(transaction);
    expect(view.focus).toHaveBeenCalled();

    flushSync(() => root.unmount());
    container.remove();
  });

  it("scopes node colors to the node and content while editing", async () => {
    mocks.state.editingNodeId = "node";
    mocks.useEditor.mockReturnValue({
      commands: { focus: vi.fn(), clearSearchHighlights: vi.fn() },
      getAttributes: () => ({}),
      on: vi.fn(),
      off: vi.fn(),
      getHTML: vi.fn(() => "<p>Idea</p>"),
    });
    renderNode(textBox({ textColor: "#ef4444", backgroundColor: "#f59e0b" }));

    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());
    // The TipTap root must not carry the content scope class (avoids nested scopes).
    expect(mocks.useEditor.mock.calls[0][0].editorProps.attributes.class).not.toContain(
      "canvas-node-content"
    );
    // The active editor is wrapped in a color-scoped content container.
    const content = screen.getByTestId("editor-content").closest(".canvas-node-content");
    expect(content).not.toBeNull();
    expect(content).toHaveStyle({ color: "#ef4444" });
    expect(screen.getByTestId("editor-content").closest(".group")).toHaveStyle({
      backgroundColor: "#f59e0b",
    });
    // The outer node group carries no inline color.
    expect(screen.getByTestId("editor-content").closest(".group")).not.toHaveStyle({
      color: "#ef4444",
    });
  });

  it("builds the editor from the shared rich-text factory with a markdown callback", async () => {
    mocks.state.editingNodeId = "node";
    mocks.useEditor.mockReturnValue({
      commands: { focus: vi.fn(), clearSearchHighlights: vi.fn() },
      getAttributes: () => ({}),
      on: vi.fn(),
      off: vi.fn(),
      getHTML: vi.fn(() => "<p>Idea</p>"),
    });
    renderNode();

    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());
    const extensions = mocks.useEditor.mock.calls[0][0].extensions as Array<{
      name: string;
      options: Record<string, unknown>;
    }>;
    const names = extensions.map((extension) => extension.name);
    expect(names).toEqual(expect.arrayContaining(["table", "image", "footnote", "pasteHandler"]));
    const pasteHandler = extensions.find((extension) => extension.name === "pasteHandler");
    expect(typeof pasteHandler?.options.onMarkdownPaste).toBe("function");
  });

  it("does not name headings on open, so leaving an unedited node writes nothing new", async () => {
    mocks.state.editingNodeId = "node";
    mocks.useEditor.mockReturnValue({
      commands: { focus: vi.fn(), clearSearchHighlights: vi.fn() },
      getAttributes: () => ({}),
      on: vi.fn(),
      off: vi.fn(),
      getHTML: vi.fn(() => "<p>Idea</p>"),
    });
    renderNode();

    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());
    const extensions = mocks.useEditor.mock.calls[0][0].extensions as Array<{
      name: string;
      options: Record<string, unknown>;
    }>;
    const headingId = extensions.find((extension) => extension.name === "headingId");
    expect(headingId?.options.nameOnOpen).toBe(false);
  });

  it("passes the enabled autoclose setting to the active editor", async () => {
    useSettingsStore.setState({ editorAutoClose: true });
    mocks.state.editingNodeId = "node";
    mocks.useEditor.mockReturnValue({
      commands: { focus: vi.fn(), clearSearchHighlights: vi.fn() },
      getAttributes: () => ({}),
      on: vi.fn(),
      off: vi.fn(),
      getHTML: vi.fn(() => "<p>Idea</p>"),
    });
    renderNode();

    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());
    const extensions = mocks.useEditor.mock.calls[0][0].extensions as Array<{ name: string }>;
    const names = extensions.map((extension) => extension.name);
    expect(names).toContain("autoClose");
  });

  it("Escape leaves text editing through the store", async () => {
    mocks.state.editingNodeId = "node";
    mocks.useEditor.mockReturnValue({
      commands: { focus: vi.fn(), clearSearchHighlights: vi.fn() },
      getAttributes: () => ({}),
      on: vi.fn(),
      off: vi.fn(),
      getHTML: vi.fn(() => "<p>Idea</p>"),
    });
    renderNode();
    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());

    fireEvent.keyDown(screen.getByTestId("editor-content"), { key: "Escape" });

    expect(mocks.endNodeEdit).toHaveBeenCalled();
  });

  it("Escape commits the typed HTML before leaving editing", async () => {
    mocks.state.editingNodeId = "node";
    mocks.useEditor.mockReturnValue({
      commands: { focus: vi.fn(), clearSearchHighlights: vi.fn() },
      getAttributes: () => ({}),
      on: vi.fn(),
      off: vi.fn(),
      getHTML: vi.fn(() => "<p>Idea edited</p>"),
    });
    renderNode();
    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());

    fireEvent.keyDown(screen.getByTestId("editor-content"), { key: "Escape" });

    // Tab indents inside the editor and a keyboard-only author cannot blur, so
    // Escape is the commit path: without it the typed text would be lost.
    expect(mocks.updateTextBox).toHaveBeenCalledWith("node", { html: "<p>Idea edited</p>" });
    expect(mocks.endNodeEdit).toHaveBeenCalled();
  });

  it("commits and leaves editing when focus leaves the text", async () => {
    mocks.state.editingNodeId = "node";
    mockOpenEditor();
    renderNode();
    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());
    const outside = document.createElement("button");
    document.body.append(outside);

    fireEvent.focusOut(screen.getByTestId("prosemirror"), { relatedTarget: outside });

    expect(mocks.updateTextBox).toHaveBeenCalledWith("node", { html: "<p>Idea</p>" });
    expect(mocks.endNodeEdit).toHaveBeenCalled();
    outside.remove();
  });

  it("keeps editing while ProseMirror's paste capture holds focus inside the editor", async () => {
    // WebKitGTK gives a copied picture only to a native paste, so ProseMirror's
    // capturePaste focuses a hidden field it appends beside the text, then
    // inserts the image 50ms later. Committing on that blur lost the image.
    mocks.state.editingNodeId = "node";
    mockOpenEditor();
    renderNode();
    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());
    const captureField = document.createElement("div");
    screen.getByTestId("editor-content").append(captureField);

    fireEvent.focusOut(screen.getByTestId("prosemirror"), { relatedTarget: captureField });

    expect(mocks.updateTextBox).not.toHaveBeenCalled();
    expect(mocks.endNodeEdit).not.toHaveBeenCalled();
  });

  it("drops a just-placed Text Box that is still blank when it is left", async () => {
    mocks.state.editingNodeId = "node";
    mocks.state.pristineTextBox = { id: "node", revision: 0 };
    mocks.useEditor.mockReturnValue({
      commands: { focus: vi.fn(), clearSearchHighlights: vi.fn() },
      getAttributes: () => ({}),
      on: vi.fn(),
      off: vi.fn(),
      getHTML: vi.fn(() => "<p></p>"),
    });
    renderNode(textBox({ html: "<p></p>" }));
    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());

    fireEvent.keyDown(screen.getByTestId("editor-content"), { key: "Escape" });

    expect(mocks.updateTextBox).not.toHaveBeenCalled();
    expect(mocks.endNodeEdit).toHaveBeenCalled();
  });

  it("writes a blank Text Box that is not just placed when it is left", async () => {
    mocks.state.editingNodeId = "node";
    mocks.state.pristineTextBox = null;
    mocks.useEditor.mockReturnValue({
      commands: { focus: vi.fn(), clearSearchHighlights: vi.fn() },
      getAttributes: () => ({}),
      on: vi.fn(),
      off: vi.fn(),
      getHTML: vi.fn(() => "<p></p>"),
    });
    renderNode(textBox({ html: "<p></p>" }));
    await waitFor(() => expect(mocks.useEditor).toHaveBeenCalled());

    fireEvent.keyDown(screen.getByTestId("editor-content"), { key: "Escape" });

    expect(mocks.updateTextBox).toHaveBeenCalledWith("node", { html: "<p></p>" });
    expect(mocks.endNodeEdit).toHaveBeenCalled();
  });
});

describe("isBlankTextBoxHtml", () => {
  it.each(["<p></p>", "<p>   </p>", "<p><br></p>", "<h1></h1>"])("treats %s as blank", (html) => {
    expect(isBlankTextBoxHtml(html)).toBe(true);
  });

  it.each([
    "<p>a</p>",
    '<p><img src="x"></p>',
    "<hr>",
    "<table></table>",
  ])("treats %s as content", (html) => {
    expect(isBlankTextBoxHtml(html)).toBe(false);
  });
});
