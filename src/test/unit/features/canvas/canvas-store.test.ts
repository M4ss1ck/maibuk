// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import {
  createDefaultCanvasDoc,
  isPlacementTool,
  type ImageCanvasNode,
  type LabelCanvasNode,
} from "@/features/canvas/types";
import { createTestDatabase } from "@/test/support/db-test-context";

let testDb: DatabaseAdapter;
const { mockGetDatabase } = vi.hoisted(() => ({ mockGetDatabase: vi.fn() }));

vi.mock("../../../../lib/db", () => ({ getDatabase: mockGetDatabase }));

const { useCanvasStore } = await import("@/features/canvas/store");

async function insertCanvas(
  id: string,
  doc: string,
  options: { title?: string; pinned?: boolean; order?: number } = {}
) {
  await testDb.execute(
    'INSERT INTO canvases (id, title, doc, pinned, "order", created_at, updated_at, content_updated_at) VALUES (?, ?, ?, ?, ?, 1, 1, 1)',
    [id, options.title ?? id, doc, options.pinned ? 1 : 0, options.order ?? 0]
  );
}

const textBox = (id: string, x = 0) => ({
  id,
  kind: "text" as const,
  html: `<p>${id}</p>`,
  position: { x, y: 0 },
});

type SelectFn = (sql: string, params?: unknown[]) => Promise<unknown>;

function originalSelect(): SelectFn {
  return testDb.select.bind(testDb) as SelectFn;
}

function isCanvasListRead(sql: string): boolean {
  return sql.includes("FROM canvases ORDER BY");
}

function isCanvasOpenRead(sql: string): boolean {
  return sql.includes("FROM canvases WHERE id = ?");
}

function holdFirstCanvasRead(matches: (sql: string) => boolean = isCanvasListRead): {
  release: () => void;
  captured: Promise<void>;
} {
  const original = originalSelect();
  let held = false;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markCaptured = () => {};
  const captured = new Promise<void>((resolve) => {
    markCaptured = resolve;
  });

  testDb.select = async <T = unknown[]>(sql: string, params?: unknown[]): Promise<T> => {
    if (!held && matches(sql)) {
      held = true;
      const rows = (await original(sql, params)) as T;
      markCaptured();
      await gate;
      return rows;
    }
    return (await original(sql, params)) as T;
  };

  return { release, captured };
}

function countCanvasListSelects(): string[] {
  const original = originalSelect();
  const calls: string[] = [];

  testDb.select = async <T = unknown[]>(sql: string, params?: unknown[]): Promise<T> => {
    if (isCanvasListRead(sql)) calls.push(sql);
    return (await original(sql, params)) as T;
  };

  return calls;
}

describe("useCanvasStore", () => {
  beforeEach(async () => {
    testDb = await createTestDatabase();
    mockGetDatabase.mockReset();
    mockGetDatabase.mockResolvedValue(testDb);
    useCanvasStore.getState().resetEditorState();
    useCanvasStore.setState({
      canvases: [],
      galleryLoaded: false,
      galleryLoading: false,
      galleryError: null,
    });
  });

  it("creates a canvas with the default document", async () => {
    const canvas = await useCanvasStore.getState().createCanvas({ title: "Map" });
    expect(canvas.doc).toEqual(createDefaultCanvasDoc());
    const rows = await testDb.select<Record<string, unknown>[]>(
      "SELECT title, doc FROM canvases WHERE id = ?",
      [canvas.id]
    );
    expect(rows[0].title).toBe("Map");
    const { viewport: _viewport, ...storedContent } = JSON.parse(rows[0].doc as string) as Record<
      string,
      unknown
    >;
    const { viewport: _defaultViewport, ...defaultContent } = createDefaultCanvasDoc();
    expect(storedContent).toEqual(defaultContent);
  });

  it("loads and sorts pinned canvases by order", async () => {
    const raw = JSON.stringify(createDefaultCanvasDoc());
    await insertCanvas("later", raw, { order: 2 });
    await insertCanvas("pinned", raw, { pinned: true, order: 5 });
    await insertCanvas("first", raw, { order: 1 });
    await useCanvasStore.getState().loadCanvases();
    expect(useCanvasStore.getState().canvases.map((canvas) => canvas.id)).toEqual([
      "pinned",
      "first",
      "later",
    ]);
  });

  it("loads each canvas with its stored size in UTF-8 bytes", async () => {
    const doc = JSON.stringify({
      ...createDefaultCanvasDoc(),
      nodes: [{ id: "n1", html: "canción 日本" }],
    });
    await insertCanvas("sized", doc);
    await useCanvasStore.getState().loadCanvases();
    const sized = useCanvasStore.getState().canvases.find((canvas) => canvas.id === "sized");
    expect(sized?.sizeBytes).toBe(new TextEncoder().encode(doc).length);
  });

  it("loads parsed JSON and resets stale editor state", async () => {
    const doc = { ...createDefaultCanvasDoc(), nodes: [textBox("fresh")] };
    await insertCanvas("canvas", JSON.stringify(doc));
    useCanvasStore.setState({
      selectedNodeId: "stale",
      selectedEdgeId: "stale-edge",
      past: [createDefaultCanvasDoc()],
      future: [createDefaultCanvasDoc()],
      liveBaseDoc: createDefaultCanvasDoc(),
    });
    await useCanvasStore.getState().loadCanvas("canvas");
    const state = useCanvasStore.getState();
    expect(state.doc).toEqual(doc);
    expect(state.loadState).toBe("ready");
    expect([state.selectedNodeId, state.selectedEdgeId, state.liveBaseDoc]).toEqual([
      null,
      null,
      null,
    ]);
    expect(state.past).toEqual([]);
    expect(state.future).toEqual([]);
  });

  it.each([
    ["corrupt", "{"],
    ["future", JSON.stringify({ ...createDefaultCanvasDoc(), schemaVersion: 99 })],
  ])("write-blocks %s documents", async (id, raw) => {
    await insertCanvas(id, raw);
    await useCanvasStore.getState().loadCanvas(id);
    const state = useCanvasStore.getState();
    expect(state.loadState).toBe("error");
    expect(state.docLoadError).not.toBeNull();
    expect(state.docWriteBlocked).toBe(true);
    expect(state.editorReadOnly).toBe(true);
    expect(state.dirty).toBe(false);
  });

  it("refuses normal persistence while write-blocked", async () => {
    await insertCanvas("bad", "{");
    await useCanvasStore.getState().loadCanvas("bad");
    await useCanvasStore.getState().persistCurrent();
    const rows = await testDb.select<{ doc: string }[]>(
      "SELECT doc FROM canvases WHERE id = 'bad'"
    );
    expect(rows[0].doc).toBe("{");
  });

  it("replaces a corrupt document only through explicit recovery", async () => {
    await insertCanvas("bad", "{");
    await useCanvasStore.getState().loadCanvas("bad");
    await useCanvasStore.getState().replaceCorruptDocWithDefault();
    const state = useCanvasStore.getState();
    expect(state.docLoadError).toBeNull();
    expect(state.docWriteBlocked).toBe(false);
    expect(state.dirty).toBe(false);
    const rows = await testDb.select<{ doc: string }[]>(
      "SELECT doc FROM canvases WHERE id = 'bad'"
    );
    const { viewport: _viewport, ...storedContent } = JSON.parse(rows[0].doc) as Record<
      string,
      unknown
    >;
    const { viewport: _defaultViewport, ...defaultContent } = createDefaultCanvasDoc();
    expect(storedContent).toEqual(defaultContent);
  });

  it("previews a node color without a revision or undo entry", () => {
    useCanvasStore.setState({ loadState: "ready" });
    useCanvasStore.getState().addNode(textBox("a"));
    const before = useCanvasStore.getState();
    before.previewNodeColor("a", { backgroundColor: "#FF5500" });
    expect(useCanvasStore.getState().colorPreview).toEqual({
      nodeId: "a",
      backgroundColor: "#FF5500",
    });
    expect(useCanvasStore.getState().revision).toBe(before.revision);
    expect(useCanvasStore.getState().past).toHaveLength(before.past.length);
    before.updateTextBox("a", { backgroundColor: "#FF5500" });
    expect(useCanvasStore.getState().colorPreview).toBeNull();
    expect(useCanvasStore.getState().past).toHaveLength(before.past.length + 1);
  });

  it("commits node edits with one history entry and a revision", () => {
    useCanvasStore.setState({ loadState: "ready" });
    useCanvasStore.getState().addNode(textBox("a"));
    const state = useCanvasStore.getState();
    expect(state.doc.nodes).toHaveLength(1);
    expect(state.past).toHaveLength(1);
    expect(state.revision).toBe(1);
    expect(state.dirty).toBe(true);
  });

  it("kind-specific update actions ignore the wrong node kind", () => {
    useCanvasStore.setState({ loadState: "ready" });
    useCanvasStore.getState().addNode({
      id: "ref",
      kind: "reference",
      source: "note",
      targetId: "note",
      position: { x: 0, y: 0 },
    });
    const revision = useCanvasStore.getState().revision;
    useCanvasStore.getState().updateTextBox("ref", { html: "<p>wrong</p>" });
    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(useCanvasStore.getState().doc.nodes[0]).not.toHaveProperty("html");
  });

  it("adds and removes strokes through history", () => {
    const store = useCanvasStore.getState();
    store.addStroke({
      id: "s1",
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      color: "#000",
      width: 2,
    });
    expect(useCanvasStore.getState().doc.strokes.map((s) => s.id)).toEqual(["s1"]);
    store.removeStroke("s1");
    expect(useCanvasStore.getState().doc.strokes).toEqual([]);
    useCanvasStore.getState().undo();
    expect(useCanvasStore.getState().doc.strokes.map((s) => s.id)).toEqual(["s1"]);
  });

  it("tool mode and pen settings are transient (no doc revision change)", () => {
    const before = useCanvasStore.getState().revision;
    useCanvasStore.getState().setToolMode("pen");
    useCanvasStore.getState().setPenWidth(8);
    useCanvasStore.getState().setPenColor("#ff0000");
    const s = useCanvasStore.getState();
    expect(s.toolMode).toBe("pen");
    expect(s.penWidth).toBe(8);
    expect(s.penColor).toBe("#ff0000");
    expect(s.revision).toBe(before);
  });

  it("toggles canvas interactivity lock and clears it on close", () => {
    useCanvasStore.getState().toggleInteractivityLocked();
    expect(useCanvasStore.getState().interactivityLocked).toBe(true);
    useCanvasStore.getState().toggleInteractivityLocked();
    expect(useCanvasStore.getState().interactivityLocked).toBe(false);
    useCanvasStore.getState().toggleInteractivityLocked();
    useCanvasStore.getState().closeCanvas();
    expect(useCanvasStore.getState().interactivityLocked).toBe(false);
  });

  it("keeps a canvas locked after leaving and reopening it, per canvas, without a write", async () => {
    const { useReadingPositionStore } = await import("@/features/reading-position/store");
    useReadingPositionStore.setState({ canvasLocks: {} });
    const a = await useCanvasStore.getState().createCanvas({ title: "A" });
    const b = await useCanvasStore.getState().createCanvas({ title: "B" });
    await useCanvasStore.getState().loadCanvas(a.id);
    const storedBefore = await testDb.select<{ updated_at: number }[]>(
      "SELECT updated_at FROM canvases WHERE id = ?",
      [a.id]
    );

    useCanvasStore.getState().toggleInteractivityLocked();
    expect(useCanvasStore.getState()).toMatchObject({ dirty: false, revision: 0 });
    useCanvasStore.getState().closeCanvas();

    await useCanvasStore.getState().loadCanvas(b.id);
    expect(useCanvasStore.getState().interactivityLocked).toBe(false);
    useCanvasStore.getState().closeCanvas();

    await useCanvasStore.getState().loadCanvas(a.id);
    expect(useCanvasStore.getState().interactivityLocked).toBe(true);
    const storedAfter = await testDb.select<{ updated_at: number }[]>(
      "SELECT updated_at FROM canvases WHERE id = ?",
      [a.id]
    );
    expect(storedAfter[0].updated_at).toBe(storedBefore[0].updated_at);

    useCanvasStore.getState().toggleInteractivityLocked();
    useCanvasStore.getState().closeCanvas();
    await useCanvasStore.getState().loadCanvas(a.id);
    expect(useCanvasStore.getState().interactivityLocked).toBe(false);
  });

  it("updates a Text Box's html", () => {
    const store = useCanvasStore.getState();
    store.addNode({
      id: "t1",
      kind: "text",
      html: "<p>a</p>",
      position: { x: 0, y: 0 },
    });
    store.updateTextBox("t1", { html: "<p>b</p>" });
    const node = useCanvasStore.getState().doc.nodes.find((n) => n.id === "t1");
    expect(node?.kind === "text" && node.html).toBe("<p>b</p>");
  });

  it("updates and clears a Text Box's text and background colors", () => {
    const store = useCanvasStore.getState();
    store.addNode({
      id: "t1",
      kind: "text",
      html: "<p>a</p>",
      position: { x: 0, y: 0 },
    });

    store.updateTextBox("t1", { textColor: "#ef4444", backgroundColor: "#f59e0b" });
    let node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === "t1");
    expect(node).toMatchObject({ textColor: "#ef4444", backgroundColor: "#f59e0b" });

    store.updateTextBox("t1", { textColor: "" });
    node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === "t1");
    expect(node).toMatchObject({ textColor: undefined, backgroundColor: "#f59e0b" });

    store.updateTextBox("t1", { backgroundColor: "" });
    node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === "t1");
    expect(node).toMatchObject({ textColor: undefined, backgroundColor: undefined });
  });

  it("erases strokes, nodes, and edges in a single undoable step", () => {
    useCanvasStore.setState({ loadState: "ready" });
    const store = useCanvasStore.getState();
    store.addNode(textBox("a"));
    store.addNode(textBox("b"));
    store.addEdge({ id: "edge", source: "a", target: "b" });
    store.addStroke({
      id: "s1",
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      color: "#000",
      width: 2,
    });
    store.selectNode("a");
    const historyBefore = useCanvasStore.getState().past.length;
    store.eraseElements(["s1"], ["a"], ["edge"]);
    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toEqual(["b"]);
    expect(useCanvasStore.getState().doc.edges).toEqual([]);
    expect(useCanvasStore.getState().doc.strokes).toEqual([]);
    expect(useCanvasStore.getState().past).toHaveLength(historyBefore + 1);
    expect(useCanvasStore.getState().selectedNodeId).toBeNull();
    useCanvasStore.getState().undo();
    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toContain("a");
    expect(useCanvasStore.getState().doc.edges).toHaveLength(1);
    expect(useCanvasStore.getState().doc.strokes).toHaveLength(1);
  });

  it("adds several nodes in a single undoable step", () => {
    useCanvasStore.setState({ loadState: "ready" });
    const store = useCanvasStore.getState();
    const image = (id: string) => ({
      id,
      kind: "image" as const,
      src: "data:image/png;base64,iVBORw0KGgo=",
      width: 320,
      height: 200,
      position: { x: 0, y: 0 },
    });
    store.addNodes([image("a"), image("b")]);
    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toEqual(["a", "b"]);
    expect(useCanvasStore.getState().past).toHaveLength(1);
    useCanvasStore.getState().undo();
    expect(useCanvasStore.getState().doc.nodes).toEqual([]);
  });

  it("eraseElements removes edges attached to erased nodes even if not listed", () => {
    useCanvasStore.setState({ loadState: "ready" });
    const store = useCanvasStore.getState();
    store.addNode(textBox("a"));
    store.addNode(textBox("b"));
    store.addEdge({ id: "edge", source: "a", target: "b" });
    store.eraseElements([], ["a"], []);
    expect(useCanvasStore.getState().doc.edges).toEqual([]);
    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toEqual(["b"]);
  });

  it("eraseElements is a no-op when editor is read-only", () => {
    useCanvasStore.setState({ loadState: "ready" });
    const store = useCanvasStore.getState();
    store.addNode(textBox("a"));
    const revision = useCanvasStore.getState().revision;
    useCanvasStore.setState({ editorReadOnly: true });
    store.eraseElements([], ["a"], []);
    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(useCanvasStore.getState().doc.nodes).toHaveLength(1);
  });

  it("resizes a Text Box's position and width atomically with one undo", () => {
    useCanvasStore.setState({ loadState: "ready" });
    useCanvasStore.getState().addNode({
      id: "t1",
      kind: "text",
      html: "<p>a</p>",
      position: { x: 0, y: 20 },
    });
    const beforeRevision = useCanvasStore.getState().revision;
    useCanvasStore.getState().resizeTextBox("t1", {
      position: { x: 40, y: 20 },
      width: 360,
    });
    const resized = useCanvasStore.getState().doc.nodes[0];
    expect(resized).toMatchObject({ position: { x: 40, y: 20 }, width: 360 });
    expect(useCanvasStore.getState().revision).toBe(beforeRevision + 1);
    useCanvasStore.getState().undo();
    const restored = useCanvasStore.getState().doc.nodes[0];
    expect(restored).toMatchObject({ position: { x: 0, y: 20 } });
    expect(restored).not.toHaveProperty("width");
  });

  it("ignores resizeTextBox for non-Text Boxes and widths below 160", () => {
    useCanvasStore.setState({ loadState: "ready" });
    useCanvasStore.getState().addNode({
      id: "ref",
      kind: "reference",
      source: "note",
      targetId: "note",
      position: { x: 0, y: 0 },
    });
    useCanvasStore.getState().addNode({
      id: "t1",
      kind: "text",
      html: "<p>a</p>",
      position: { x: 0, y: 0 },
    });
    const revision = useCanvasStore.getState().revision;
    useCanvasStore.getState().resizeTextBox("ref", { position: { x: 5, y: 5 }, width: 360 });
    useCanvasStore.getState().resizeTextBox("t1", { position: { x: 5, y: 5 }, width: 100 });
    expect(useCanvasStore.getState().revision).toBe(revision);
  });

  it("creates exactly one undo step for a live resize", () => {
    useCanvasStore.setState({ loadState: "ready" });
    useCanvasStore.getState().addNode({
      id: "t1",
      kind: "text",
      html: "<p>a</p>",
      position: { x: 0, y: 0 },
    });
    const before = useCanvasStore.getState().past.length;
    useCanvasStore.getState().beginLiveChange();
    useCanvasStore.getState().resizeNodeLive("t1", { position: { x: 0, y: 0 }, width: 200 });
    useCanvasStore.getState().resizeNodeLive("t1", { position: { x: 0, y: 0 }, width: 240 });
    useCanvasStore.getState().endLiveChange();
    expect(useCanvasStore.getState().past).toHaveLength(before + 1);
    expect(useCanvasStore.getState().doc.nodes[0]).toMatchObject({ width: 240 });
    useCanvasStore.getState().undo();
    expect(useCanvasStore.getState().doc.nodes[0]).not.toHaveProperty("width");
  });

  it("validates edges, preserves handles, and prevents duplicate connections", () => {
    useCanvasStore.setState({ loadState: "ready" });
    useCanvasStore.getState().addNode(textBox("a"));
    useCanvasStore.getState().addNode(textBox("b"));
    useCanvasStore.getState().addEdge({
      id: "edge",
      source: "a",
      target: "b",
      sourceHandle: "out",
      targetHandle: "in",
    });
    useCanvasStore.getState().addEdge({
      id: "duplicate",
      source: "a",
      target: "b",
      sourceHandle: "out",
      targetHandle: "in",
      label: "ignored",
    });
    useCanvasStore.getState().addEdge({ id: "bad", source: "a", target: "missing" });
    expect(useCanvasStore.getState().doc.edges).toEqual([
      expect.objectContaining({ id: "edge", sourceHandle: "out", targetHandle: "in" }),
    ]);
  });

  it("connects two nodes from the picker through facing sides, once", () => {
    useCanvasStore.setState({ loadState: "ready" });
    const store = useCanvasStore.getState();
    store.addNode(textBox("a", 0));
    store.addNode(textBox("b", 400));

    useCanvasStore.getState().openConnectPicker("a");
    expect(useCanvasStore.getState()).toMatchObject({
      connectSourceNodeId: "a",
      selectedNodeId: "a",
    });
    useCanvasStore.getState().connectNodes("a", "b");
    useCanvasStore.getState().connectNodes("b", "a");
    useCanvasStore.getState().connectNodes("a", "a");
    useCanvasStore.getState().connectNodes("a", "missing");
    useCanvasStore.getState().closeConnectPicker();

    expect(useCanvasStore.getState().doc.edges).toEqual([
      expect.objectContaining({
        source: "a",
        target: "b",
        sourceHandle: "right",
        targetHandle: "left",
        directed: false,
      }),
    ]);
    expect(useCanvasStore.getState().connectSourceNodeId).toBeNull();
    useCanvasStore.getState().undo();
    expect(useCanvasStore.getState().doc.edges).toEqual([]);
  });

  it("deletes a node and connected edges in one undoable step", () => {
    useCanvasStore.setState({ loadState: "ready" });
    const store = useCanvasStore.getState();
    store.addNode(textBox("a"));
    store.addNode(textBox("b"));
    store.addEdge({ id: "edge", source: "a", target: "b" });
    const historyBefore = useCanvasStore.getState().past.length;
    useCanvasStore.getState().removeNode("a");
    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toEqual(["b"]);
    expect(useCanvasStore.getState().doc.edges).toEqual([]);
    expect(useCanvasStore.getState().past).toHaveLength(historyBefore + 1);
    useCanvasStore.getState().undo();
    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toContain("a");
    expect(useCanvasStore.getState().doc.edges).toHaveLength(1);
    useCanvasStore.getState().redo();
    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toEqual(["b"]);
  });

  it("caps history at 100 snapshots", () => {
    useCanvasStore.setState({ loadState: "ready" });
    for (let index = 0; index < 105; index++) {
      useCanvasStore.getState().addNode(textBox(String(index)));
    }
    expect(useCanvasStore.getState().past).toHaveLength(100);
  });

  it("creates exactly one undo step for a live drag", () => {
    useCanvasStore.setState({ loadState: "ready" });
    useCanvasStore.getState().addNode(textBox("a"));
    const before = useCanvasStore.getState().past.length;
    useCanvasStore.getState().beginLiveChange();
    useCanvasStore.getState().moveNodeLive("a", { x: 1, y: 0 });
    useCanvasStore.getState().moveNodeLive("a", { x: 2, y: 0 });
    useCanvasStore.getState().moveNodeLive("a", { x: 3, y: 0 });
    useCanvasStore.getState().endLiveChange();
    expect(useCanvasStore.getState().past).toHaveLength(before + 1);
  });

  it("does not create history for a live drag with no movement", () => {
    useCanvasStore.setState({ loadState: "ready" });
    useCanvasStore.getState().addNode(textBox("a"));
    const before = useCanvasStore.getState().past.length;
    useCanvasStore.getState().beginLiveChange();
    useCanvasStore.getState().endLiveChange();
    expect(useCanvasStore.getState().past).toHaveLength(before);
  });

  it("does not expose a non-drag position update action", () => {
    expect(useCanvasStore.getState()).not.toHaveProperty("updateNodePosition");
  });

  it("persists viewport device-local without history, revision, or database write", async () => {
    const { useReadingPositionStore } = await import("@/features/reading-position/store");
    useReadingPositionStore.setState({ canvasViewports: {} });
    const canvas = await useCanvasStore.getState().createCanvas({ title: "Map" });
    await useCanvasStore.getState().loadCanvas(canvas.id);
    const before = useCanvasStore.getState().past.length;
    const revisionBefore = useCanvasStore.getState().revision;
    const storedBefore = await testDb.select<{ updated_at: number }[]>(
      "SELECT updated_at FROM canvases WHERE id = ?",
      [canvas.id]
    );

    useCanvasStore.getState().setViewport({ x: 5, y: 6, zoom: 2 });

    const state = useCanvasStore.getState();
    expect(state.doc.viewport).toEqual({ x: 5, y: 6, zoom: 2 });
    expect(state.past).toHaveLength(before);
    expect(state.revision).toBe(revisionBefore);
    expect(state.dirty).toBe(false);
    expect(useReadingPositionStore.getState().getCanvasViewport(canvas.id)).toEqual({
      x: 5,
      y: 6,
      zoom: 2,
    });
    const storedAfter = await testDb.select<{ updated_at: number; doc: string }[]>(
      "SELECT updated_at, doc FROM canvases WHERE id = ?",
      [canvas.id]
    );
    expect(storedAfter[0].updated_at).toBe(storedBefore[0].updated_at);
  });

  it("keeps selection exclusive and deletes through deleteSelection", () => {
    useCanvasStore.getState().addNode(textBox("a"));
    useCanvasStore.getState().addNode(textBox("b"));
    useCanvasStore.getState().addEdge({ id: "edge", source: "a", target: "b" });
    useCanvasStore.getState().selectNode("a");
    expect(useCanvasStore.getState().selectedEdgeId).toBeNull();
    useCanvasStore.getState().selectEdge("edge");
    expect(useCanvasStore.getState().selectedNodeId).toBeNull();
    useCanvasStore.getState().deleteSelection();
    expect(useCanvasStore.getState().doc.edges).toEqual([]);
    expect(useCanvasStore.getState().doc.nodes).toHaveLength(2);
  });

  it("updates an edge label and directed flag", () => {
    useCanvasStore.getState().addNode(textBox("a"));
    useCanvasStore.getState().addNode(textBox("b"));
    useCanvasStore.getState().addEdge({ id: "edge", source: "a", target: "b" });
    useCanvasStore.getState().updateEdge("edge", { label: "Leads to", directed: true });
    expect(useCanvasStore.getState().doc.edges[0]).toMatchObject({
      label: "Leads to",
      directed: true,
    });
    useCanvasStore.getState().updateEdge("edge", { label: "   " });
    expect(useCanvasStore.getState().doc.edges[0].label).toBeUndefined();
  });

  it("updates an edge style and undoes it in one step", () => {
    useCanvasStore.getState().addNode(textBox("a"));
    useCanvasStore.getState().addNode(textBox("b"));
    useCanvasStore.getState().addEdge({ id: "edge", source: "a", target: "b" });
    useCanvasStore.getState().updateEdge("edge", {
      color: "#FF5500",
      width: 4,
      lineStyle: "dashed",
    });
    expect(useCanvasStore.getState().doc.edges[0]).toMatchObject({
      color: "#FF5500",
      width: 4,
      lineStyle: "dashed",
    });
    useCanvasStore.getState().undo();
    const edge = useCanvasStore.getState().doc.edges[0];
    expect(edge.color).toBeUndefined();
    expect(edge.width).toBeUndefined();
    expect(edge.lineStyle).toBeUndefined();
  });

  it("clears edge style fields with an empty color, the default width, and a solid line", () => {
    useCanvasStore.getState().addNode(textBox("a"));
    useCanvasStore.getState().addNode(textBox("b"));
    useCanvasStore.getState().addEdge({
      id: "edge",
      source: "a",
      target: "b",
      color: "#FF5500",
      width: 6,
      lineStyle: "dotted",
    });
    useCanvasStore.getState().updateEdge("edge", { color: "", width: 1, lineStyle: "solid" });
    const edge = useCanvasStore.getState().doc.edges[0];
    expect(edge.color).toBeUndefined();
    expect(edge.width).toBeUndefined();
    expect(edge.lineStyle).toBeUndefined();
  });

  it("commits nothing when an edge style update matches the current values", () => {
    useCanvasStore.getState().addNode(textBox("a"));
    useCanvasStore.getState().addNode(textBox("b"));
    useCanvasStore.getState().addEdge({ id: "edge", source: "a", target: "b" });
    useCanvasStore.getState().updateEdge("edge", {
      color: "#FF5500",
      width: 4,
      lineStyle: "dashed",
    });
    const revision = useCanvasStore.getState().revision;
    const pastLength = useCanvasStore.getState().past.length;
    useCanvasStore.getState().updateEdge("edge", {
      color: "#FF5500",
      width: 4,
      lineStyle: "dashed",
    });
    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(useCanvasStore.getState().past).toHaveLength(pastLength);

    useCanvasStore.getState().addEdge({ id: "other", source: "b", target: "a" });
    const revisionAfterAdd = useCanvasStore.getState().revision;
    const pastAfterAdd = useCanvasStore.getState().past.length;
    useCanvasStore.getState().updateEdge("other", { color: "   ", width: 1, lineStyle: "solid" });
    expect(useCanvasStore.getState().revision).toBe(revisionAfterAdd);
    expect(useCanvasStore.getState().past).toHaveLength(pastAfterAdd);
  });

  it("previews an edge color without a revision or undo entry", () => {
    useCanvasStore.setState({ loadState: "ready" });
    useCanvasStore.getState().addNode(textBox("a"));
    useCanvasStore.getState().addNode(textBox("b"));
    useCanvasStore.getState().addEdge({ id: "edge", source: "a", target: "b" });
    const before = useCanvasStore.getState();
    const docBefore = before.doc;
    before.previewEdgeColor("edge", "#FF5500");
    const previewing = useCanvasStore.getState();
    expect(previewing.edgeColorPreview).toEqual({ edgeId: "edge", color: "#FF5500" });
    expect(previewing.revision).toBe(before.revision);
    expect(previewing.past).toHaveLength(before.past.length);
    expect(previewing.dirty).toBe(before.dirty);
    expect(previewing.doc).toBe(docBefore);
    previewing.updateEdge("edge", { color: "#FF5500" });
    expect(useCanvasStore.getState().edgeColorPreview).toBeNull();
    expect(useCanvasStore.getState().past).toHaveLength(before.past.length + 1);
  });

  it("writes JSON and marks only the matching revision saved", async () => {
    const canvas = await useCanvasStore.getState().createCanvas();
    await useCanvasStore.getState().loadCanvas(canvas.id);
    useCanvasStore.getState().addNode(textBox("a"));
    await useCanvasStore.getState().persistCurrent();
    const state = useCanvasStore.getState();
    expect(state.dirty).toBe(false);
    expect(state.savedRevision).toBe(state.revision);
    const rows = await testDb.select<{ doc: string }[]>("SELECT doc FROM canvases WHERE id = ?", [
      canvas.id,
    ]);
    expect(JSON.parse(rows[0].doc).nodes).toHaveLength(1);
  });

  it("a saved edit updates the stored size in canvases", async () => {
    const canvas = await useCanvasStore.getState().createCanvas();
    await useCanvasStore.getState().loadCanvases();
    await useCanvasStore.getState().loadCanvas(canvas.id);
    const before = useCanvasStore.getState().canvases.find((item) => item.id === canvas.id);
    useCanvasStore.getState().addNode(textBox("a"));
    await useCanvasStore.getState().persistCurrent();
    const rows = await testDb.select<{ doc: string }[]>("SELECT doc FROM canvases WHERE id = ?", [
      canvas.id,
    ]);
    const after = useCanvasStore.getState().canvases.find((item) => item.id === canvas.id);
    expect(after?.sizeBytes).toBe(new TextEncoder().encode(rows[0].doc).length);
    expect(after?.sizeBytes).not.toBe(before?.sizeBytes);
  });

  it("cannot save a delayed snapshot for canvas A into canvas B", async () => {
    const a = await useCanvasStore.getState().createCanvas({ title: "A" });
    const b = await useCanvasStore.getState().createCanvas({ title: "B" });
    await useCanvasStore.getState().loadCanvas(b.id);
    const snapshot = { ...createDefaultCanvasDoc(), nodes: [textBox("from-a")] };
    await useCanvasStore.getState().persistCanvas(a.id, snapshot, 1);
    const rows = await testDb.select<{ id: string; doc: string }[]>(
      "SELECT id, doc FROM canvases ORDER BY title"
    );
    expect(rows.map((row) => JSON.parse(row.doc).nodes)).toEqual([[], []]);
  });

  it("leaves dirty state and exposes an error after a write failure", async () => {
    const canvas = await useCanvasStore.getState().createCanvas();
    await useCanvasStore.getState().loadCanvas(canvas.id);
    useCanvasStore.getState().addNode(textBox("a"));
    vi.spyOn(testDb, "executeAtomic").mockRejectedValueOnce(new Error("disk full"));
    await useCanvasStore.getState().persistCurrent();
    expect(useCanvasStore.getState()).toMatchObject({ dirty: true, saveState: "error" });
  });

  it("resets all editor and recovery state on close", async () => {
    await insertCanvas("bad", "{");
    await useCanvasStore.getState().loadCanvas("bad");
    useCanvasStore.getState().closeCanvas();
    expect(useCanvasStore.getState()).toMatchObject({
      current: null,
      loadState: "idle",
      docLoadError: null,
      docWriteBlocked: false,
      editorReadOnly: false,
      selectedNodeId: null,
      selectedEdgeId: null,
      past: [],
      future: [],
      liveBaseDoc: null,
    });
  });

  describe("stale reads", () => {
    it("does not let an older read finishing last replace newer rows", async () => {
      const raw = JSON.stringify(createDefaultCanvasDoc());
      await insertCanvas("canvas", raw, { title: "Old" });

      const held = holdFirstCanvasRead();
      const loading = useCanvasStore.getState().loadCanvases();
      await held.captured;

      await testDb.execute("UPDATE canvases SET title = ? WHERE id = ?", ["New", "canvas"]);
      await useCanvasStore.getState().refreshCanvases();

      held.release();
      await loading;

      expect(useCanvasStore.getState().canvases.map((canvas) => canvas.title)).toEqual(["New"]);
    });

    it("does not undo a store write made during an in-flight load", async () => {
      const raw = JSON.stringify(createDefaultCanvasDoc());
      await insertCanvas("canvas", raw, { title: "Draft" });

      const held = holdFirstCanvasRead();
      const loading = useCanvasStore.getState().loadCanvases();
      await held.captured;

      await useCanvasStore.getState().updateCanvas("canvas", { title: "Edited" });
      held.release();
      await loading;

      const stored = useCanvasStore.getState().canvases.find((canvas) => canvas.id === "canvas");
      expect(stored?.title).toBe("Edited");
    });

    it("keeps the applied canvases array when a stale read is dropped", async () => {
      const raw = JSON.stringify(createDefaultCanvasDoc());
      await insertCanvas("canvas", raw, { title: "Old" });

      const held = holdFirstCanvasRead();
      const loading = useCanvasStore.getState().loadCanvases();
      await held.captured;

      await testDb.execute("UPDATE canvases SET title = ? WHERE id = ?", ["New", "canvas"]);
      await useCanvasStore.getState().refreshCanvases();
      const applied = useCanvasStore.getState().canvases;

      held.release();
      await loading;

      expect(useCanvasStore.getState().canvases).toBe(applied);
      expect(useCanvasStore.getState().galleryLoading).toBe(false);
    });

    it("issues exactly one canvases SELECT per load", async () => {
      const calls = countCanvasListSelects();

      await useCanvasStore.getState().loadCanvases();

      expect(calls).toHaveLength(1);
    });

    it("drops an open read a later Canvas load superseded", async () => {
      const doc = (node: string) => ({ ...createDefaultCanvasDoc(), nodes: [textBox(node)] });
      await insertCanvas("a", JSON.stringify(doc("from-a")));
      await insertCanvas("b", JSON.stringify(doc("from-b")));

      const held = holdFirstCanvasRead(isCanvasOpenRead);
      const openingA = useCanvasStore.getState().loadCanvas("a");
      await held.captured;

      await useCanvasStore.getState().loadCanvas("b");
      held.release();
      await openingA;

      const state = useCanvasStore.getState();
      expect(state.current?.id).toBe("b");
      expect(state.loadState).toBe("ready");
      expect(state.doc.nodes.map((node) => node.id)).toEqual(["from-b"]);
    });

    it("drops an open read whose Canvas closed before it landed", async () => {
      await insertCanvas("a", JSON.stringify(createDefaultCanvasDoc()));

      const held = holdFirstCanvasRead(isCanvasOpenRead);
      const opening = useCanvasStore.getState().loadCanvas("a");
      await held.captured;

      useCanvasStore.getState().closeCanvas();
      held.release();
      await opening;

      expect(useCanvasStore.getState().current).toBeNull();
      expect(useCanvasStore.getState().loadState).toBe("idle");
    });
  });
});

describe("placing with armed tools (#696)", () => {
  const placed = (id = "placed", width?: number) => ({
    id,
    kind: "text" as const,
    html: "<p></p>",
    position: { x: 40, y: 80 },
    ...(width ? { width } : {}),
  });
  const ids = () => useCanvasStore.getState().doc.nodes.map((node) => node.id);

  beforeEach(() => {
    useCanvasStore.getState().closeCanvas();
    useCanvasStore.setState({
      doc: { ...createDefaultCanvasDoc(), nodes: [textBox("existing")] },
    });
  });

  it("returns to Select and opens the node after placing, from any tool", () => {
    for (const tool of ["textBox", "pen", "eraser"] as const) {
      useCanvasStore.getState().setToolMode(tool);
      useCanvasStore.getState().placeTextBox(placed(tool));
      const state = useCanvasStore.getState();
      expect(state.toolMode).toBe("select");
      expect(state.editingNodeId).toBe(tool);
      expect(state.selectedNodeId).toBe(tool);
    }
  });

  it("keeps an empty placed node out of history and the save session", () => {
    useCanvasStore.getState().placeTextBox(placed());
    const state = useCanvasStore.getState();
    expect(ids()).toEqual(["existing", "placed"]);
    expect(state.past).toEqual([]);
    expect(state.revision).toBe(0);
    expect(state.dirty).toBe(false);
  });

  it("removes an abandoned node without touching undo or redo", () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("second"));
    store.undo();
    const { past, future } = useCanvasStore.getState();
    expect(future).toHaveLength(1);

    store.placeTextBox(placed());
    store.endNodeEdit();

    const state = useCanvasStore.getState();
    expect(ids()).toEqual(["existing"]);
    expect(state.selectedNodeId).toBeNull();
    expect(state.past).toEqual(past);
    expect(state.future).toEqual(future);
    store.undo();
    expect(ids()).toEqual(["existing"]);
  });

  it("drops the node when another selection or a clear ends the edit", () => {
    const store = useCanvasStore.getState();
    store.placeTextBox(placed());
    store.selectNode("existing");
    expect(ids()).toEqual(["existing"]);
    expect(useCanvasStore.getState().selectedNodeId).toBe("existing");

    store.placeTextBox(placed());
    store.clearSelection();
    expect(ids()).toEqual(["existing"]);
  });

  it("makes the first text and the placement one undo step, and redo restores the text", () => {
    const store = useCanvasStore.getState();
    store.placeTextBox(placed());
    store.updateTextBox("placed", { html: "<p>Hello</p>" });
    store.endNodeEdit();
    expect(ids()).toEqual(["existing", "placed"]);
    expect(useCanvasStore.getState().revision).toBe(1);

    store.undo();
    expect(ids()).toEqual(["existing"]);
    store.redo();
    const node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === "placed");
    expect(node).toMatchObject({ html: "<p>Hello</p>" });
  });

  it("keeps a node whose text was typed and then cleared", () => {
    const store = useCanvasStore.getState();
    store.placeTextBox(placed());
    store.updateTextBox("placed", { html: "<p></p>" });
    store.endNodeEdit();
    expect(ids()).toEqual(["existing", "placed"]);
    expect(useCanvasStore.getState().revision).toBe(1);
  });

  it("never deletes a cleared node that already had text, and keeps its Connections", () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("other"));
    store.addEdge({ id: "edge", source: "existing", target: "other" });
    store.beginNodeEdit("existing");
    store.updateTextBox("existing", { html: "<p></p>" });
    store.endNodeEdit();
    const state = useCanvasStore.getState();
    expect(ids()).toEqual(["existing", "other"]);
    expect(state.doc.edges.map((edge) => edge.id)).toEqual(["edge"]);
  });

  it("does not let undo bring back a node abandoned after a commit made during its edit", () => {
    const store = useCanvasStore.getState();
    store.placeTextBox(placed());
    store.updateTextBox("placed", { backgroundColor: "#123456" });
    store.endNodeEdit();
    expect(ids()).toEqual(["existing"]);
    expect(useCanvasStore.getState().revision).toBe(2);
    store.undo();
    expect(ids()).toEqual(["existing"]);
  });

  it("discards the node instead of undoing past it while it is open", () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("second"));
    store.placeTextBox(placed());
    store.undo();
    expect(ids()).toEqual(["existing", "second"]);
    expect(useCanvasStore.getState().editingNodeId).toBeNull();
  });

  it("refuses to arm or place while locked or read-only, and lock disarms", () => {
    const store = useCanvasStore.getState();
    store.setToolMode("reference");
    store.toggleInteractivityLocked();
    expect(useCanvasStore.getState().toolMode).toBe("select");

    store.setToolMode("textBox");
    expect(useCanvasStore.getState().toolMode).toBe("select");
    store.placeTextBox(placed());
    expect(ids()).toEqual(["existing"]);
    store.toggleInteractivityLocked();

    useCanvasStore.setState({ editorReadOnly: true });
    store.setToolMode("reference");
    expect(useCanvasStore.getState().toolMode).toBe("select");
    store.placeTextBox(placed());
    expect(ids()).toEqual(["existing"]);
  });

  it("leaves nothing behind when the author leaves the Canvas while editing", () => {
    const store = useCanvasStore.getState();
    store.placeTextBox(placed());
    store.closeCanvas();
    const state = useCanvasStore.getState();
    expect(state.doc.nodes).toEqual([]);
    expect(state.pristineTextBox).toBeNull();
    expect(state.editingNodeId).toBeNull();
    expect(state.toolMode).toBe("select");
  });

  it("deselects an Edge on arming, so its inspector cannot take Enter or Escape", () => {
    const store = useCanvasStore.getState();
    store.selectEdge("edge");
    store.setToolMode("textBox");
    expect(useCanvasStore.getState().selectedEdgeId).toBeNull();

    store.setToolMode("select");
    store.selectEdge("edge");
    store.setToolMode("pen");
    expect(useCanvasStore.getState().selectedEdgeId).toBe("edge");
  });

  it("leaves Pen active through a lock, as today", () => {
    const store = useCanvasStore.getState();
    store.setToolMode("pen");
    store.toggleInteractivityLocked();
    expect(useCanvasStore.getState().toolMode).toBe("pen");
  });
});

describe("Canvas Label", () => {
  const label = (id: string, overrides: Partial<LabelCanvasNode> = {}): LabelCanvasNode => ({
    id,
    kind: "label",
    text: "",
    font: "Inter",
    size: 24,
    color: undefined,
    weight: "normal",
    align: "left",
    sizing: "auto",
    width: 200,
    bend: 0,
    rotation: 0,
    position: { x: 40, y: 80 },
    ...overrides,
  });
  const ids = () => useCanvasStore.getState().doc.nodes.map((node) => node.id);
  const labelNode = (id: string) => {
    const node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === id);
    return node?.kind === "label" ? node : undefined;
  };
  const storedLabelDoc = (overrides: Partial<LabelCanvasNode> = {}) => ({
    ...createDefaultCanvasDoc(),
    nodes: [textBox("existing"), label("title", { text: "Old", ...overrides })],
  });

  beforeEach(() => {
    useCanvasStore.getState().closeCanvas();
    useCanvasStore.setState({
      doc: { ...createDefaultCanvasDoc(), nodes: [textBox("existing")] },
    });
  });

  it("treats the label tool as a placement tool", () => {
    expect(isPlacementTool("label")).toBe(true);
  });

  it("places a Label, opens it, and returns to Select while leaving it pristine", () => {
    useCanvasStore.getState().setToolMode("label");
    useCanvasStore.getState().placeLabel(label("title"));
    const state = useCanvasStore.getState();
    expect(state.toolMode).toBe("select");
    expect(state.editingNodeId).toBe("title");
    expect(state.selectedNodeId).toBe("title");
    expect(state.pristineTextBox).toEqual({ id: "title", revision: 0 });
    expect(ids()).toEqual(["existing", "title"]);
    expect(state.past).toEqual([]);
    expect(state.dirty).toBe(false);
  });

  it("discards a blank pristine Label without touching history", () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("second"));
    store.undo();
    const { past, future, revision } = useCanvasStore.getState();

    store.placeLabel(label("title"));
    store.commitLabelText("title", "  ");
    const state = useCanvasStore.getState();
    expect(ids()).toEqual(["existing"]);
    expect(state.past).toEqual(past);
    expect(state.future).toEqual(future);
    expect(state.revision).toBe(revision);
    expect(state.pristineTextBox).toBeNull();
  });

  it("commits a pristine Label's first text in one undo step and redoes it", () => {
    const store = useCanvasStore.getState();
    store.placeLabel(label("title"));
    store.commitLabelText("title", "Title");
    expect(labelNode("title")?.text).toBe("Title");
    expect(useCanvasStore.getState().pristineTextBox).toBeNull();
    expect(useCanvasStore.getState().editingNodeId).toBe("title");
    expect(useCanvasStore.getState().past).toHaveLength(1);

    store.undo();
    expect(ids()).toEqual(["existing"]);
    store.redo();
    expect(labelNode("title")?.text).toBe("Title");
  });

  it("commits a stored Label's changed text in one step and removes it for blank text", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    const store = useCanvasStore.getState();

    store.commitLabelText("title", "Old");
    expect(useCanvasStore.getState().past).toEqual([]);
    store.commitLabelText("title", "New");
    expect(labelNode("title")?.text).toBe("New");
    expect(useCanvasStore.getState().past).toHaveLength(1);
    store.undo();
    expect(labelNode("title")?.text).toBe("Old");
    store.redo();
    expect(labelNode("title")?.text).toBe("New");

    store.commitLabelText("title", "   ");
    expect(ids()).toEqual(["existing"]);
    expect(useCanvasStore.getState().past).toHaveLength(2);
    store.undo();
    expect(labelNode("title")?.text).toBe("New");
  });

  it("commits a style change in one step, ignores a no-op patch, and clears color", () => {
    useCanvasStore.setState({ doc: storedLabelDoc({ color: "#123456" }) });
    const store = useCanvasStore.getState();

    store.updateLabel("title", { size: 42 });
    expect(labelNode("title")?.size).toBe(42);
    expect(useCanvasStore.getState().past).toHaveLength(1);
    store.updateLabel("title", { size: 42 });
    expect(useCanvasStore.getState().past).toHaveLength(1);

    store.updateLabel("title", { color: "" });
    expect(labelNode("title")?.color).toBeUndefined();
    expect(useCanvasStore.getState().past).toHaveLength(2);
    store.undo();
    expect(labelNode("title")?.color).toBe("#123456");
    store.undo();
    expect(labelNode("title")?.size).toBe(24);
  });

  it("bends a Label in one undo step and ignores the same bend", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    const store = useCanvasStore.getState();

    store.updateLabel("title", { bend: 12 });
    expect(labelNode("title")?.bend).toBe(12);
    expect(useCanvasStore.getState().past).toHaveLength(1);
    store.updateLabel("title", { bend: 12 });
    expect(useCanvasStore.getState().past).toHaveLength(1);

    store.updateLabel("title", { bend: -4 });
    expect(labelNode("title")?.bend).toBe(-4);
    expect(useCanvasStore.getState().past).toHaveLength(2);
    store.undo();
    expect(labelNode("title")?.bend).toBe(12);
    store.undo();
    expect(labelNode("title")?.bend).toBe(0);
  });

  it("keeps a pristine Label's style out of history until its text commits", () => {
    const store = useCanvasStore.getState();
    store.placeLabel(label("title"));
    store.updateLabel("title", { size: 42 });
    expect(labelNode("title")?.size).toBe(42);
    expect(useCanvasStore.getState().past).toEqual([]);
    expect(useCanvasStore.getState().revision).toBe(0);

    store.commitLabelText("title", "Title");
    store.undo();
    expect(ids()).toEqual(["existing"]);
  });

  it("remembers the last Label font in memory and clears it on reset", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    const store = useCanvasStore.getState();
    expect(store.lastLabelFont).toBeNull();

    store.updateLabel("title", { font: "Georgia" });
    expect(labelNode("title")?.font).toBe("Georgia");
    expect(useCanvasStore.getState().lastLabelFont).toBe("Georgia");
    store.closeCanvas();
    expect(useCanvasStore.getState().lastLabelFont).toBeNull();

    useCanvasStore.setState({ lastLabelFont: "Georgia" });
    useCanvasStore.getState().resetEditorState();
    expect(useCanvasStore.getState().lastLabelFont).toBeNull();
  });

  it("opens a Label for editing but refuses a locked Label", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    useCanvasStore.getState().addNode(label("locked", { locked: true }));
    const store = useCanvasStore.getState();

    store.beginNodeEdit("title");
    expect(useCanvasStore.getState().editingNodeId).toBe("title");
    store.endNodeEdit();
    store.beginNodeEdit("locked");
    expect(useCanvasStore.getState().editingNodeId).toBeNull();
  });

  it("refuses Label writes while read-only or on a locked Label", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    useCanvasStore.getState().addNode(label("locked", { locked: true }));
    const store = useCanvasStore.getState();

    store.commitLabelText("locked", "New");
    store.updateLabel("locked", { size: 42 });
    expect(labelNode("locked")?.text).toBe("");
    expect(labelNode("locked")?.size).toBe(24);
    expect(useCanvasStore.getState().past).toHaveLength(1);

    useCanvasStore.setState({ editorReadOnly: true });
    store.placeLabel(label("new"));
    store.commitLabelText("title", "New");
    store.updateLabel("title", { size: 42 });
    expect(ids()).toEqual(["existing", "title", "locked"]);
    expect(labelNode("title")?.text).toBe("Old");
    expect(useCanvasStore.getState().lastLabelFont).toBeNull();
  });

  it("resizes a Label live into a fixed width in one undo step", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    const store = useCanvasStore.getState();
    const before = useCanvasStore.getState().past.length;

    store.beginLiveChange();
    store.transformLabelLive("title", { width: 300 });
    store.transformLabelLive("title", { width: 320 });
    store.endLiveChange();

    expect(labelNode("title")).toMatchObject({ sizing: "fixed", width: 320 });
    expect(useCanvasStore.getState().past).toHaveLength(before + 1);
    store.undo();
    expect(labelNode("title")).toMatchObject({ sizing: "auto", width: 200 });
  });

  it("drags a Label bend live and commits it in one undo step", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    const store = useCanvasStore.getState();

    store.beginLiveChange();
    store.transformLabelLive("title", { bend: 5 });
    store.transformLabelLive("title", { bend: 12 });
    store.endLiveChange();

    expect(labelNode("title")?.bend).toBe(12);
    expect(useCanvasStore.getState().past).toHaveLength(1);
    store.undo();
    expect(labelNode("title")?.bend).toBe(0);

    store.beginLiveChange();
    store.transformLabelLive("title", { bend: Number.NaN });
    store.endLiveChange();
    expect(labelNode("title")?.bend).toBe(0);
    expect(useCanvasStore.getState().past).toHaveLength(0);
  });

  it("turns a Label in one undo step and normalizes its rotation", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    const store = useCanvasStore.getState();
    const before = useCanvasStore.getState().past.length;

    store.transformLabel("title", { rotation: 370 });
    expect(labelNode("title")?.rotation).toBe(10);
    expect(useCanvasStore.getState().past).toHaveLength(before + 1);
    store.undo();
    expect(labelNode("title")?.rotation).toBe(0);
  });

  it("clamps a Label scale to at least 1", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    const store = useCanvasStore.getState();

    store.transformLabel("title", { size: 0 });
    expect(labelNode("title")?.size).toBe(1);
    expect(useCanvasStore.getState().past).toHaveLength(1);
  });

  it("stores a dragged or stepped Label size in hundredths", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });

    useCanvasStore.getState().transformLabel("title", { size: 87.0817408646793 });
    expect(labelNode("title")?.size).toBe(87.08);
  });

  it("refuses Label transforms on a locked Label or while read-only", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    const store = useCanvasStore.getState();
    store.addNode(label("locked", { locked: true }));
    const before = useCanvasStore.getState().past.length;

    store.transformLabel("locked", { rotation: 90 });
    store.beginLiveChange();
    store.transformLabelLive("locked", { rotation: 90 });
    store.endLiveChange();
    expect(labelNode("locked")?.rotation).toBe(0);
    expect(useCanvasStore.getState().past).toHaveLength(before);

    store.beginLiveChange();
    useCanvasStore.setState({ editorReadOnly: true });
    store.transformLabel("title", { rotation: 90 });
    store.transformLabelLive("title", { rotation: 90 });
    store.endLiveChange();
    expect(labelNode("title")?.rotation).toBe(0);
    expect(useCanvasStore.getState().past).toHaveLength(before);
  });

  it("ignores non-finite Label transform input", () => {
    useCanvasStore.setState({ doc: storedLabelDoc() });
    const store = useCanvasStore.getState();
    store.beginLiveChange();

    store.transformLabel("title", { width: Number.NaN });
    store.transformLabel("title", { size: Number.POSITIVE_INFINITY });
    store.transformLabel("title", { rotation: Number.NaN });
    store.transformLabel("title", { position: { x: Number.NaN, y: 0 } });
    store.transformLabelLive("title", { width: Number.NaN, size: Number.NaN });
    store.endLiveChange();

    expect(labelNode("title")).toMatchObject({
      sizing: "auto",
      width: 200,
      size: 24,
      rotation: 0,
      position: { x: 40, y: 80 },
    });
    expect(useCanvasStore.getState().past).toEqual([]);
  });

  it("adds no history when a Label transform changes nothing", () => {
    useCanvasStore.setState({ doc: storedLabelDoc({ sizing: "fixed" }) });
    const store = useCanvasStore.getState();
    const beforeRevision = useCanvasStore.getState().revision;

    store.transformLabel("title", { width: 200, rotation: 0 });
    expect(useCanvasStore.getState().past).toEqual([]);
    expect(useCanvasStore.getState().revision).toBe(beforeRevision);
  });

  it("commits a Label sizing change in one step and ignores a no-op", () => {
    useCanvasStore.setState({ doc: storedLabelDoc({ sizing: "fixed" }) });
    const store = useCanvasStore.getState();

    store.updateLabel("title", { sizing: "auto" });
    expect(labelNode("title")?.sizing).toBe("auto");
    expect(useCanvasStore.getState().past).toHaveLength(1);
    store.updateLabel("title", { sizing: "auto" });
    expect(useCanvasStore.getState().past).toHaveLength(1);
    store.undo();
    expect(labelNode("title")?.sizing).toBe("fixed");
  });
});

describe("canvas images (#813)", () => {
  const imageNode = (id: string, overrides: Partial<ImageCanvasNode> = {}): ImageCanvasNode => ({
    id,
    kind: "image",
    src: "data:image/png;base64,iVBORw0KGgo=",
    width: 320,
    height: 200,
    position: { x: 0, y: 0 },
    ...overrides,
  });
  const imageAt = (id: string) => {
    const node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === id);
    return node?.kind === "image" ? node : undefined;
  };

  beforeEach(() => {
    useCanvasStore.getState().resetEditorState();
    useCanvasStore.setState({ loadState: "ready" });
  });

  it("places an image node and undoes the placement", () => {
    useCanvasStore.getState().addNode(imageNode("img"));
    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toEqual(["img"]);
    expect(useCanvasStore.getState().past).toHaveLength(1);
    useCanvasStore.getState().undo();
    expect(useCanvasStore.getState().doc.nodes).toEqual([]);
  });

  it("resizes an image node in one undo step", () => {
    const store = useCanvasStore.getState();
    store.addNode(imageNode("img"));
    const beforeRevision = useCanvasStore.getState().revision;
    const beforeHistory = useCanvasStore.getState().past.length;

    store.updateImageNode("img", { position: { x: 40, y: 20 }, width: 480, height: 300 });

    expect(imageAt("img")).toMatchObject({
      position: { x: 40, y: 20 },
      width: 480,
      height: 300,
    });
    expect(useCanvasStore.getState().revision).toBe(beforeRevision + 1);
    expect(useCanvasStore.getState().past).toHaveLength(beforeHistory + 1);

    useCanvasStore.getState().undo();
    expect(imageAt("img")).toMatchObject({
      position: { x: 0, y: 0 },
      width: 320,
      height: 200,
    });
  });

  it("edits alt text in one undo step, trimming it and clearing an empty one", () => {
    const store = useCanvasStore.getState();
    store.addNode(imageNode("img"));

    store.updateImageNode("img", { alt: "  A cat  " });
    expect(imageAt("img")).toMatchObject({ alt: "A cat" });

    const revision = useCanvasStore.getState().revision;
    store.updateImageNode("img", { alt: "A cat", width: 320, height: 200 });
    expect(useCanvasStore.getState().revision).toBe(revision);

    store.updateImageNode("img", { alt: "   " });
    expect(imageAt("img")).toMatchObject({ alt: undefined });

    useCanvasStore.getState().undo();
    expect(imageAt("img")).toMatchObject({ alt: "A cat" });
  });

  it("replaces the source in one undo step", () => {
    const store = useCanvasStore.getState();
    store.addNode(imageNode("img", { fileName: "cat.png" }));

    store.updateImageNode("img", { src: "data:image/jpeg;base64,BBBB", fileName: "dog.jpg" });
    expect(imageAt("img")).toMatchObject({
      src: "data:image/jpeg;base64,BBBB",
      fileName: "dog.jpg",
    });

    useCanvasStore.getState().undo();
    expect(imageAt("img")).toMatchObject({
      src: "data:image/png;base64,iVBORw0KGgo=",
      fileName: "cat.png",
    });
  });

  it("rejects a resize whose short edge falls below 48", () => {
    const store = useCanvasStore.getState();
    store.addNode(imageNode("img", { width: 48, height: 96 }));
    const revision = useCanvasStore.getState().revision;

    store.updateImageNode("img", { width: 47, height: 94 });
    store.updateImageNode("img", { width: 480, height: 20 });
    store.updateImageNode("img", { width: Number.NaN, height: 300 });
    store.updateImageNode("img", { position: { x: Number.POSITIVE_INFINITY, y: 0 } });

    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(imageAt("img")).toMatchObject({ width: 48, height: 96 });
  });

  it("edits the alt text and position of an image placed below 48 at its natural size", () => {
    const store = useCanvasStore.getState();
    store.addNode(imageNode("img", { width: 20, height: 20 }));

    store.updateImageNode("img", { alt: "An icon", position: { x: 5, y: 5 } });

    expect(imageAt("img")).toMatchObject({
      width: 20,
      height: 20,
      alt: "An icon",
      position: { x: 5, y: 5 },
    });
  });

  it("creates exactly one undo step for a live image resize", () => {
    const store = useCanvasStore.getState();
    store.addNode(imageNode("img"));
    const before = useCanvasStore.getState().past.length;

    store.beginLiveChange();
    store.resizeImageNodeLive("img", { position: { x: 0, y: 0 }, width: 400, height: 250 });
    store.resizeImageNodeLive("img", { position: { x: 0, y: 0 }, width: 480, height: 300 });
    expect(imageAt("img")).toMatchObject({ width: 480, height: 300 });
    store.endLiveChange();

    expect(useCanvasStore.getState().past).toHaveLength(before + 1);
    useCanvasStore.getState().undo();
    expect(imageAt("img")).toMatchObject({ width: 320, height: 200 });
  });

  it("erases an image node and its Connections in one undoable step", () => {
    const store = useCanvasStore.getState();
    store.addNode(imageNode("img"));
    store.addNode(textBox("text", 400));
    store.addEdge({ id: "edge", source: "img", target: "text" });
    const beforeHistory = useCanvasStore.getState().past.length;

    store.selectNode("img");
    store.eraseElements([], ["img"], []);

    const state = useCanvasStore.getState();
    expect(state.doc.nodes.map((node) => node.id)).toEqual(["text"]);
    expect(state.doc.edges).toEqual([]);
    expect(state.past).toHaveLength(beforeHistory + 1);
    expect(state.selectedNodeId).toBeNull();

    useCanvasStore.getState().undo();
    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toEqual(["img", "text"]);
    expect(useCanvasStore.getState().doc.edges.map((edge) => edge.id)).toEqual(["edge"]);
  });

  it("refuses image actions while the editor is read-only", () => {
    const store = useCanvasStore.getState();
    store.addNode(imageNode("img"));
    const revision = useCanvasStore.getState().revision;

    useCanvasStore.setState({ editorReadOnly: true });
    store.updateImageNode("img", { width: 480, height: 300 });
    store.resizeImageNodeLive("img", { position: { x: 0, y: 0 }, width: 480, height: 300 });

    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(imageAt("img")).toMatchObject({ width: 320, height: 200 });
  });

  it("kind-specific update actions ignore an image node", () => {
    const store = useCanvasStore.getState();
    store.addNode(imageNode("img"));
    const revision = useCanvasStore.getState().revision;

    store.updateTextBox("img", { html: "<p>wrong</p>" });
    store.resizeTextBox("img", { position: { x: 5, y: 5 }, width: 360 });
    store.updateReferenceNode("img", { targetId: "wrong" });

    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(imageAt("img")).toMatchObject({ width: 320, height: 200 });
  });

  it("updateReferenceNode keeps the stored label when only the target changes", () => {
    const store = useCanvasStore.getState();
    store.addNode({
      id: "ref",
      kind: "reference",
      source: "note",
      targetId: "note-1",
      label: "Chapter notes",
      position: { x: 0, y: 0 },
    });

    store.updateReferenceNode("ref", { targetId: "note-2" });

    expect(useCanvasStore.getState().doc.nodes.find((n) => n.id === "ref")).toMatchObject({
      targetId: "note-2",
      label: "Chapter notes",
    });
  });
});

describe("widget code view (#1056)", () => {
  const widgetNode = (id: string, html = "<p>original</p>") => ({
    id,
    kind: "widget" as const,
    html,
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
  });
  const widgetHtmlAt = (id: string) => {
    const node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === id);
    return node?.kind === "widget" ? node.html : undefined;
  };

  beforeEach(() => {
    useCanvasStore.getState().resetEditorState();
    useCanvasStore.setState({ loadState: "ready" });
  });

  it("opens the code view only for a widget and only when writable", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.addNode(widgetNode("w2"));
    store.addNode(textBox("t1"));

    store.openWidgetCode("t1");
    expect(useCanvasStore.getState().widgetCodeNodeId).toBeNull();
    store.openWidgetCode("missing");
    expect(useCanvasStore.getState().widgetCodeNodeId).toBeNull();

    useCanvasStore.setState({ editorReadOnly: true });
    store.openWidgetCode("w1");
    expect(useCanvasStore.getState().widgetCodeNodeId).toBeNull();

    useCanvasStore.setState({ editorReadOnly: false });
    store.previewWidgetHtml("w2", "<p>draft</p>");
    store.openWidgetCode("w1");
    expect(useCanvasStore.getState().widgetCodeNodeId).toBe("w1");
    expect(useCanvasStore.getState().widgetHtmlPreview).toBeNull();
  });

  it("previews html without touching the doc, dirty flag, or history", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    const before = useCanvasStore.getState();
    const docBefore = before.doc;

    store.previewWidgetHtml("w1", "<p>draft</p>");
    const previewing = useCanvasStore.getState();
    expect(previewing.widgetHtmlPreview).toEqual({ nodeId: "w1", html: "<p>draft</p>" });
    expect(previewing.doc).toBe(docBefore);
    expect(previewing.revision).toBe(before.revision);
    expect(previewing.past).toHaveLength(before.past.length);
    expect(previewing.dirty).toBe(before.dirty);

    store.previewWidgetHtml("w1", null);
    expect(useCanvasStore.getState().widgetHtmlPreview).toBeNull();
  });

  it("commits html in one undoable step and clears the preview", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.previewWidgetHtml("w1", "<p>draft</p>");
    const historyBefore = useCanvasStore.getState().past.length;
    const revisionBefore = useCanvasStore.getState().revision;

    store.updateWidgetNode("w1", { html: "<p>draft</p>" });

    expect(widgetHtmlAt("w1")).toBe("<p>draft</p>");
    expect(useCanvasStore.getState().past).toHaveLength(historyBefore + 1);
    expect(useCanvasStore.getState().revision).toBe(revisionBefore + 1);
    expect(useCanvasStore.getState().widgetHtmlPreview).toBeNull();

    useCanvasStore.getState().undo();
    expect(widgetHtmlAt("w1")).toBe("<p>original</p>");
  });

  it("adds no history for unchanged html, another kind, a missing node, or read-only", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.addNode(textBox("t1"));
    const revision = useCanvasStore.getState().revision;
    const history = useCanvasStore.getState().past.length;

    store.updateWidgetNode("w1", { html: "<p>original</p>" });
    store.updateWidgetNode("t1", { html: "<p>wrong</p>" });
    store.updateWidgetNode("missing", { html: "<p>wrong</p>" });
    useCanvasStore.setState({ editorReadOnly: true });
    store.updateWidgetNode("w1", { html: "<p>other</p>" });

    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(useCanvasStore.getState().past).toHaveLength(history);
    expect(widgetHtmlAt("w1")).toBe("<p>original</p>");
  });

  it("clears both the open code view and its preview on close", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.openWidgetCode("w1");
    store.previewWidgetHtml("w1", "<p>draft</p>");
    expect(useCanvasStore.getState().widgetCodeNodeId).toBe("w1");
    expect(useCanvasStore.getState().widgetHtmlPreview).not.toBeNull();

    store.closeWidgetCode();
    expect(useCanvasStore.getState().widgetCodeNodeId).toBeNull();
    expect(useCanvasStore.getState().widgetHtmlPreview).toBeNull();
  });

  it("remembers the Settings tab on open and clears it on close", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));

    store.openWidgetCode("w1", "settings");
    expect(useCanvasStore.getState().widgetCodeTab).toBe("settings");

    store.closeWidgetCode();
    expect(useCanvasStore.getState().widgetCodeTab).toBeNull();
  });

  it("opens full screen only for a widget, closes the code view, and clears on remove or close", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.addNode(textBox("t1"));
    store.openWidgetCode("w1");
    store.previewWidgetHtml("w1", "<p>draft</p>");

    store.openWidgetFullscreen("missing");
    store.openWidgetFullscreen("t1");
    expect(useCanvasStore.getState().widgetFullscreenNodeId).toBeNull();

    store.openWidgetFullscreen("w1");
    expect(useCanvasStore.getState().widgetFullscreenNodeId).toBe("w1");
    expect(useCanvasStore.getState().widgetCodeNodeId).toBeNull();
    expect(useCanvasStore.getState().widgetHtmlPreview).toBeNull();

    store.closeWidgetFullscreen();
    expect(useCanvasStore.getState().widgetFullscreenNodeId).toBeNull();

    store.openWidgetFullscreen("w1");
    store.removeNode("w1");
    expect(useCanvasStore.getState().widgetFullscreenNodeId).toBeNull();

    store.addNode(widgetNode("w2"));
    store.openWidgetFullscreen("w2");
    store.closeCanvas();
    expect(useCanvasStore.getState().widgetFullscreenNodeId).toBeNull();
  });
});

describe("widget console state", () => {
  const widgetNode = (id: string) => ({
    id,
    kind: "widget" as const,
    html: "<p>original</p>",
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
  });

  beforeEach(() => {
    useCanvasStore.getState().resetEditorState();
    useCanvasStore.setState({ loadState: "ready" });
  });

  it("appends a node error while closed and clears unseen when the code view opens", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));

    store.logWidgetConsole("w1", "node", { level: "error", text: "boom" });

    expect(useCanvasStore.getState().widgetConsole.w1).toMatchObject({
      entries: [{ level: "error", text: "boom" }],
      unseen: true,
    });

    store.openWidgetCode("w1");

    expect(useCanvasStore.getState().widgetConsole.w1).toMatchObject({
      entries: [{ level: "error", text: "boom" }],
      unseen: false,
    });
  });

  it("feeds a Widget from exactly one frame while its code view is open", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.addNode(widgetNode("w2"));
    store.openWidgetCode("w1");

    store.logWidgetConsole("w1", "node", { level: "error", text: "dropped node" });
    store.logWidgetConsole("w2", "preview", { level: "error", text: "dropped other" });
    store.logWidgetConsole("w1", "preview", { level: "error", text: "kept preview" });

    expect(useCanvasStore.getState().widgetConsole.w1).toEqual({
      entries: [{ id: expect.any(Number), level: "error", text: "kept preview" }],
      unseen: false,
    });
    expect(useCanvasStore.getState().widgetConsole.w2).toBeUndefined();
  });

  it("never marks console output unseen for warn and log", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));

    store.logWidgetConsole("w1", "node", { level: "warn", text: "careful" });
    store.logWidgetConsole("w1", "node", { level: "log", text: "hello" });

    expect(useCanvasStore.getState().widgetConsole.w1).toEqual({
      entries: [
        { id: expect.any(Number), level: "warn", text: "careful" },
        { id: expect.any(Number), level: "log", text: "hello" },
      ],
      unseen: false,
    });
    expect(useCanvasStore.getState().widgetConsole.w1.entries[1].id).toBe(
      useCanvasStore.getState().widgetConsole.w1.entries[0].id + 1
    );
  });

  it("keeps only the last 200 entries in order", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));

    for (let i = 0; i < 205; i += 1) {
      store.logWidgetConsole("w1", "node", { level: "log", text: `entry ${i}` });
    }

    const entries = useCanvasStore.getState().widgetConsole.w1.entries;
    expect(entries).toHaveLength(200);
    expect(entries[0].text).toBe("entry 5");
    expect(entries[199].text).toBe("entry 204");
    for (let i = 1; i < entries.length; i += 1) {
      expect(entries[i].id).toBe(entries[i - 1].id + 1);
    }
  });

  it("clears a node's console and toggles console.log forwarding", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.logWidgetConsole("w1", "node", { level: "error", text: "boom" });
    expect(useCanvasStore.getState().widgetConsoleLog).toBe(false);

    store.setWidgetConsoleLog(true);
    expect(useCanvasStore.getState().widgetConsoleLog).toBe(true);
    store.setWidgetConsoleLog(false);
    expect(useCanvasStore.getState().widgetConsoleLog).toBe(false);

    store.clearWidgetConsole("w1");
    expect(useCanvasStore.getState().widgetConsole.w1).toBeUndefined();
  });

  it("resets console state with the rest of the editor state", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.logWidgetConsole("w1", "node", { level: "error", text: "boom" });
    store.setWidgetConsoleLog(true);

    store.resetEditorState();

    expect(useCanvasStore.getState().widgetConsole).toEqual({});
    expect(useCanvasStore.getState().widgetConsoleLog).toBe(false);
  });
});

describe("widget settings (#1058)", () => {
  const widgetNode = (id: string) => ({
    id,
    kind: "widget" as const,
    html: "<p>original</p>",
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
  });
  const widgetAt = (id: string) =>
    useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === id);

  beforeEach(() => {
    useCanvasStore.getState().resetEditorState();
    useCanvasStore.setState({ loadState: "ready" });
  });

  it("applies a settings patch in one undoable step", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    const past = useCanvasStore.getState().past.length;
    const revision = useCanvasStore.getState().revision;

    store.updateWidgetSettings("w1", {
      width: 400,
      height: 300,
      live: true,
      permissions: {
        network: true,
        forms: false,
        modals: true,
        popups: false,
        downloads: false,
      },
      fitLimits: { minWidth: 200, maxWidth: 800, minHeight: 150, maxHeight: 600 },
    });

    expect(widgetAt("w1")).toMatchObject({
      width: 400,
      height: 300,
      live: true,
      permissions: {
        network: true,
        forms: false,
        modals: true,
        popups: false,
        downloads: false,
      },
      fitLimits: { minWidth: 200, maxWidth: 800, minHeight: 150, maxHeight: 600 },
    });
    expect(useCanvasStore.getState().past).toHaveLength(past + 1);
    expect(useCanvasStore.getState().revision).toBe(revision + 1);

    useCanvasStore.getState().undo();
    expect(widgetAt("w1")).toMatchObject({ width: 320, height: 240, live: false });
  });

  it("clamps patched sizes into the default fit limits", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));

    store.updateWidgetSettings("w1", { width: 1200, height: 50 });

    expect(widgetAt("w1")).toMatchObject({ width: 960, height: 120 });
  });

  it("ignores a missing node, a non-widget node, and read-only", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.addNode(textBox("t1"));
    const revision = useCanvasStore.getState().revision;
    const past = useCanvasStore.getState().past.length;

    store.updateWidgetSettings("missing", { width: 500 });
    store.updateWidgetSettings("t1", { width: 500 });
    useCanvasStore.setState({ editorReadOnly: true });
    store.updateWidgetSettings("w1", { width: 500 });

    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(useCanvasStore.getState().past).toHaveLength(past);
    expect(widgetAt("w1")).toMatchObject({ width: 320, height: 240 });
  });

  it("does not commit when the patch changes nothing", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    const revision = useCanvasStore.getState().revision;
    const past = useCanvasStore.getState().past.length;

    store.updateWidgetSettings("w1", {
      width: 320,
      height: 240,
      live: false,
      permissions: { network: false, forms: false, modals: false, popups: false, downloads: false },
    });

    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(useCanvasStore.getState().past).toHaveLength(past);
  });
});

describe("widget storage (#1060)", () => {
  const widgetNode = (id: string) => ({
    id,
    kind: "widget" as const,
    html: "<p>original</p>",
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
  });
  const widgetAt = (id: string) =>
    useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === id);

  beforeEach(() => {
    useCanvasStore.getState().resetEditorState();
    useCanvasStore.setState({ loadState: "ready" });
  });

  it("saves the bag, marks dirty, and bumps revision", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    useCanvasStore.setState({ dirty: false });
    const revision = useCanvasStore.getState().revision;

    store.saveWidgetStorage("w1", { theme: "dark", last: "42" });

    expect(widgetAt("w1")).toMatchObject({ storage: { theme: "dark", last: "42" } });
    expect(useCanvasStore.getState().dirty).toBe(true);
    expect(useCanvasStore.getState().revision).toBe(revision + 1);
  });

  it("leaves past and future untouched", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.updateWidgetNode("w1", { html: "<p>changed</p>" });
    store.undo();
    const past = [...useCanvasStore.getState().past];
    const future = [...useCanvasStore.getState().future];

    store.saveWidgetStorage("w1", { theme: "dark" });

    expect(useCanvasStore.getState().past).toEqual(past);
    expect(useCanvasStore.getState().future).toEqual(future);
  });

  it("does nothing when the bag has the same entries", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.saveWidgetStorage("w1", { theme: "dark", last: "42" });
    const revision = useCanvasStore.getState().revision;
    const past = useCanvasStore.getState().past.length;

    store.saveWidgetStorage("w1", { last: "42", theme: "dark" });

    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(useCanvasStore.getState().past).toHaveLength(past);
  });

  it("ignores a read-only editor, a missing id, and a non-widget node", () => {
    const store = useCanvasStore.getState();
    store.addNode(widgetNode("w1"));
    store.addNode(textBox("t1"));
    const revision = useCanvasStore.getState().revision;
    const past = useCanvasStore.getState().past.length;

    store.saveWidgetStorage("missing", { theme: "dark" });
    store.saveWidgetStorage("t1", { theme: "dark" });
    useCanvasStore.setState({ editorReadOnly: true });
    store.saveWidgetStorage("w1", { theme: "dark" });

    expect(useCanvasStore.getState().revision).toBe(revision);
    expect(useCanvasStore.getState().past).toHaveLength(past);
    expect(widgetAt("w1")).toMatchObject({ storage: {} });
  });
});

describe("item lock", () => {
  const nodeById = (id: string) =>
    useCanvasStore.getState().doc.nodes.find((node) => node.id === id);

  const imageNode = (id: string) => ({
    id,
    kind: "image" as const,
    src: "data:image/png;base64,AA",
    width: 320,
    height: 240,
    position: { x: 0, y: 0 },
  });

  const widgetNode = (id: string) => ({
    id,
    kind: "widget" as const,
    html: "<p>original</p>",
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
  });

  beforeEach(() => {
    useCanvasStore.getState().resetEditorState();
    useCanvasStore.setState({ loadState: "ready" });
  });

  it("toggleNodeLock locks, unlocks without storing false, and undoes both", () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("t1"));

    store.toggleNodeLock("t1");
    expect(nodeById("t1")).toMatchObject({ locked: true });
    expect(useCanvasStore.getState().interactivityLocked).toBe(false);

    store.toggleNodeLock("t1");
    expect(nodeById("t1")).not.toHaveProperty("locked");

    store.undo();
    expect(nodeById("t1")).toMatchObject({ locked: true });
    store.undo();
    expect(nodeById("t1")).not.toHaveProperty("locked");
  });

  it("toggleNodeLock refuses a read-only editor, an interactivity lock, and an unknown id", () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("t1"));
    const past = useCanvasStore.getState().past.length;

    useCanvasStore.setState({ editorReadOnly: true });
    store.toggleNodeLock("t1");
    expect(nodeById("t1")).not.toHaveProperty("locked");

    useCanvasStore.setState({ editorReadOnly: false, interactivityLocked: true });
    store.toggleNodeLock("t1");
    store.toggleNodeLock("missing");
    expect(nodeById("t1")).not.toHaveProperty("locked");
    expect(useCanvasStore.getState().interactivityLocked).toBe(true);
    expect(useCanvasStore.getState().past).toHaveLength(past);
  });

  it("toggleInteractivityLocked leaves node locks alone", () => {
    const store = useCanvasStore.getState();
    store.addNode({ ...textBox("held"), locked: true });
    store.addNode(textBox("free"));

    store.toggleInteractivityLocked();
    expect(useCanvasStore.getState().interactivityLocked).toBe(true);
    store.toggleInteractivityLocked();
    expect(useCanvasStore.getState().interactivityLocked).toBe(false);
    expect(nodeById("held")).toMatchObject({ locked: true });
    expect(nodeById("free")).not.toHaveProperty("locked");
  });

  it("refuses writes, deletion, and editing of a locked node while keeping it selectable", () => {
    const store = useCanvasStore.getState();
    store.addNode({ ...textBox("locked"), locked: true });
    store.addNode({ ...imageNode("img"), locked: true });
    store.addNode({ ...widgetNode("w"), locked: true });
    const doc = useCanvasStore.getState().doc;
    const revision = useCanvasStore.getState().revision;
    const past = useCanvasStore.getState().past.length;

    store.beginLiveChange();
    store.moveNodeLive("locked", { x: 99, y: 99 });
    store.resizeNodeLive("locked", { position: { x: 99, y: 99 }, width: 360 });
    store.resizeTextBox("locked", { position: { x: 99, y: 99 }, width: 360 });
    store.resizeImageNodeLive("img", { position: { x: 99, y: 99 }, width: 640, height: 480 });
    store.openWidgetCode("w");
    store.beginNodeEdit("locked");
    store.eraseElements([], ["locked", "img", "w"], []);
    store.removeNode("locked");
    store.selectNode("locked");
    store.deleteSelection();
    store.endLiveChange();

    const after = useCanvasStore.getState();
    expect(after.doc).toEqual(doc);
    expect(after.revision).toBe(revision);
    expect(after.past).toHaveLength(past);
    expect(after.selectedNodeId).toBe("locked");
    expect(after.editingNodeId).toBeNull();
    expect(after.widgetCodeNodeId).toBeNull();
  });

  it("eraseElements keeps a locked node but still erases listed edges and strokes", () => {
    const store = useCanvasStore.getState();
    store.addNode({ ...textBox("locked"), locked: true });
    store.addNode(textBox("free"));
    store.addEdge({ id: "edge", source: "locked", target: "free" });
    store.addStroke({ id: "stroke", points: [{ x: 0, y: 0 }], color: "#000", width: 2 });

    store.eraseElements(["stroke"], ["locked"], ["edge"]);

    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toEqual(["locked", "free"]);
    expect(useCanvasStore.getState().doc.edges).toEqual([]);
    expect(useCanvasStore.getState().doc.strokes).toEqual([]);
  });
});

describe("duplicate item (#1090)", () => {
  const nodeById = (id: string) =>
    useCanvasStore.getState().doc.nodes.find((node) => node.id === id);
  const lastNode = () => useCanvasStore.getState().doc.nodes.at(-1)!;

  const referenceNode = (id: string) => ({
    id,
    kind: "reference" as const,
    source: "note",
    targetId: "note-1",
    label: "Ref",
    position: { x: 0, y: 0 },
  });

  const widgetNode = (id: string) => ({
    id,
    kind: "widget" as const,
    html: "<p>original</p>",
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
    storage: { theme: "dark" },
  });

  const labelNode = (id: string): LabelCanvasNode => ({
    id,
    kind: "label",
    text: "Title",
    font: "Inter",
    size: 24,
    color: "#123456",
    weight: "bold",
    align: "center",
    sizing: "fixed",
    width: 200,
    bend: 5,
    rotation: 45,
    position: { x: 10, y: 20 },
  });

  beforeEach(() => {
    useCanvasStore.getState().resetEditorState();
    useCanvasStore.setState({ loadState: "ready" });
  });

  it("copies with a new id, a +20/+20 position, selects the copy, and leaves the original alone", () => {
    const original = { ...textBox("t1", 100), position: { x: 100, y: 50 } };
    const store = useCanvasStore.getState();
    store.addNode(original);

    store.duplicateNode("t1");

    const state = useCanvasStore.getState();
    const copy = lastNode();
    expect(state.doc.nodes).toHaveLength(2);
    expect(copy.id).not.toBe("t1");
    expect(copy.position).toEqual({ x: 120, y: 70 });
    expect(nodeById("t1")).toEqual(original);
    expect(state.selectedNodeId).toBe(copy.id);
    expect(state.selectedEdgeId).toBeNull();
    expect(state.editingNodeId).toBeNull();
  });

  it("adds one undo step that removes the copy and keeps the original", () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("t1", 100));
    const original = nodeById("t1");
    const past = useCanvasStore.getState().past.length;

    store.duplicateNode("t1");
    expect(useCanvasStore.getState().past).toHaveLength(past + 1);

    store.undo();
    expect(useCanvasStore.getState().doc.nodes.map((node) => node.id)).toEqual(["t1"]);
    expect(nodeById("t1")).toEqual(original);
  });

  it("does not copy the original's connections", () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("t1"));
    store.addNode(textBox("t2"));
    store.addEdge({ id: "e", source: "t1", target: "t2" });
    const edges = useCanvasStore.getState().doc.edges;

    store.duplicateNode("t1");

    expect(useCanvasStore.getState().doc.edges).toEqual(edges);
    expect(useCanvasStore.getState().doc.edges).toHaveLength(1);
  });

  it("carries a Reference target, Widget html/permissions/storage, and Label style/rotation", () => {
    const store = useCanvasStore.getState();
    store.addNode(referenceNode("r"));
    store.addNode(widgetNode("w"));
    store.addNode(labelNode("l"));
    const widget = nodeById("w");

    store.duplicateNode("r");
    expect(lastNode()).toMatchObject({
      kind: "reference",
      source: "note",
      targetId: "note-1",
      label: "Ref",
    });

    store.duplicateNode("w");
    const widgetCopy = lastNode();
    expect(widgetCopy).toMatchObject({
      kind: "widget",
      html: "<p>original</p>",
      permissions: { network: false, forms: false, modals: false, popups: false, downloads: false },
      storage: { theme: "dark" },
    });
    expect(widgetCopy).not.toBe(widget);
    expect(
      widgetCopy.kind === "widget" &&
        widget?.kind === "widget" &&
        widgetCopy.storage !== widget.storage
    ).toBe(true);

    store.duplicateNode("l");
    expect(lastNode()).toMatchObject({
      kind: "label",
      font: "Inter",
      size: 24,
      color: "#123456",
      weight: "bold",
      align: "center",
      sizing: "fixed",
      width: 200,
      bend: 5,
      rotation: 45,
    });
  });

  it("drops the lock from the copy and keeps the original locked", () => {
    const store = useCanvasStore.getState();
    store.addNode({ ...textBox("held"), locked: true });

    store.duplicateNode("held");

    expect(lastNode()).not.toHaveProperty("locked");
    expect(nodeById("held")).toMatchObject({ locked: true });
  });

  it("refuses read-only, interactivity-locked, pristine, and unknown ids without a history entry", () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("t1", 100));
    const doc = useCanvasStore.getState().doc;
    const past = useCanvasStore.getState().past.length;
    const revision = useCanvasStore.getState().revision;

    useCanvasStore.setState({ editorReadOnly: true });
    store.duplicateNode("t1");
    useCanvasStore.setState({ editorReadOnly: false, interactivityLocked: true });
    store.duplicateNode("t1");
    useCanvasStore.setState({
      interactivityLocked: false,
      pristineTextBox: { id: "t1", revision: 0 },
    });
    store.duplicateNode("t1");
    useCanvasStore.setState({ pristineTextBox: null });
    store.duplicateNode("missing");

    expect(useCanvasStore.getState().doc).toEqual(doc);
    expect(useCanvasStore.getState().past).toHaveLength(past);
    expect(useCanvasStore.getState().revision).toBe(revision);
  });
});

describe("stacking order (#1091)", () => {
  const ids = () => useCanvasStore.getState().doc.nodes.map((node) => node.id);

  const threeNodes = () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("a"));
    store.addNode(textBox("b"));
    store.addNode(textBox("c"));
    expect(ids()).toEqual(["a", "b", "c"]);
    return store;
  };

  beforeEach(() => {
    useCanvasStore.getState().resetEditorState();
    useCanvasStore.setState({ loadState: "ready" });
  });

  it("'forward' swaps a middle node with the next one", () => {
    threeNodes().reorderNode("b", "forward");
    expect(ids()).toEqual(["a", "c", "b"]);
  });

  it("'backward' swaps a middle node with the previous one", () => {
    threeNodes().reorderNode("b", "backward");
    expect(ids()).toEqual(["b", "a", "c"]);
  });

  it("'front' moves a middle node to the end", () => {
    threeNodes().reorderNode("b", "front");
    expect(ids()).toEqual(["a", "c", "b"]);
  });

  it("'back' moves a middle node to index 0", () => {
    threeNodes().reorderNode("b", "back");
    expect(ids()).toEqual(["b", "a", "c"]);
  });

  it("'forward' and 'front' do nothing at the end, without a history entry", () => {
    const store = threeNodes();
    const doc = useCanvasStore.getState().doc;
    const past = useCanvasStore.getState().past;
    const revision = useCanvasStore.getState().revision;

    store.reorderNode("c", "forward");
    store.reorderNode("c", "front");

    expect(useCanvasStore.getState().doc).toEqual(doc);
    expect(useCanvasStore.getState().past).toEqual(past);
    expect(useCanvasStore.getState().revision).toBe(revision);
  });

  it("'backward' and 'back' do nothing at the start, without a history entry", () => {
    const store = threeNodes();
    const doc = useCanvasStore.getState().doc;
    const past = useCanvasStore.getState().past;
    const revision = useCanvasStore.getState().revision;

    store.reorderNode("a", "backward");
    store.reorderNode("a", "back");

    expect(useCanvasStore.getState().doc).toEqual(doc);
    expect(useCanvasStore.getState().past).toEqual(past);
    expect(useCanvasStore.getState().revision).toBe(revision);
  });

  it("is one undo step: undo restores the previous order and redo re-applies it", () => {
    const store = threeNodes();
    const past = useCanvasStore.getState().past.length;
    const revision = useCanvasStore.getState().revision;

    store.reorderNode("b", "forward");
    expect(ids()).toEqual(["a", "c", "b"]);
    expect(useCanvasStore.getState().past).toHaveLength(past + 1);
    expect(useCanvasStore.getState().revision).toBe(revision + 1);

    store.undo();
    expect(ids()).toEqual(["a", "b", "c"]);

    store.redo();
    expect(ids()).toEqual(["a", "c", "b"]);
  });

  it("leaves edges and strokes untouched", () => {
    const store = threeNodes();
    store.addEdge({ id: "edge", source: "a", target: "c" });
    store.addStroke({ id: "stroke", points: [{ x: 0, y: 0 }], color: "#000", width: 2 });
    const { edges, strokes } = useCanvasStore.getState().doc;

    store.reorderNode("b", "forward");

    expect(useCanvasStore.getState().doc.edges).toEqual(edges);
    expect(useCanvasStore.getState().doc.strokes).toEqual(strokes);
  });

  it("refuses read-only, interactivity-locked, pristine, and unknown ids without a history entry", () => {
    const store = threeNodes();
    const doc = useCanvasStore.getState().doc;
    const past = useCanvasStore.getState().past.length;
    const revision = useCanvasStore.getState().revision;

    useCanvasStore.setState({ editorReadOnly: true });
    store.reorderNode("b", "forward");
    useCanvasStore.setState({ editorReadOnly: false, interactivityLocked: true });
    store.reorderNode("b", "forward");
    useCanvasStore.setState({
      interactivityLocked: false,
      pristineTextBox: { id: "b", revision: 0 },
    });
    store.reorderNode("b", "forward");
    useCanvasStore.setState({ pristineTextBox: null });
    store.reorderNode("missing", "forward");

    expect(useCanvasStore.getState().doc).toEqual(doc);
    expect(useCanvasStore.getState().past).toHaveLength(past);
    expect(useCanvasStore.getState().revision).toBe(revision);
  });

  it("reorders a locked item", () => {
    const store = useCanvasStore.getState();
    store.addNode(textBox("a"));
    store.addNode({ ...textBox("b"), locked: true });
    store.addNode(textBox("c"));

    store.reorderNode("b", "forward");

    expect(ids()).toEqual(["a", "c", "b"]);
    expect(useCanvasStore.getState().doc.nodes.find((node) => node.id === "b")).toMatchObject({
      locked: true,
    });
  });
});
