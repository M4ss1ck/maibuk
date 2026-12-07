import { create } from "zustand";
import { getDatabase } from "@/lib/db";
import { createAsyncQueue } from "@/lib/async-queue";
import { useReadingPositionStore } from "@/features/reading-position/store";
import {
  createCanvasRow,
  deleteCanvasRow,
  reorderCanvasRows,
  updateCanvasDocRow,
  updateCanvasRow,
} from "@/features/canvas/write";
import { STORE_VIEW } from "@/features/sync/change-feed";
import { connectionBetween, fromConnection } from "@/features/canvas/reactFlowAdapter";
import {
  isFinitePosition,
  parseCanvasDoc,
  type CanvasDocLoadError,
} from "@/features/canvas/serialization";
import {
  clampWidgetEdge,
  samePermissions,
  WIDGET_DEFAULT_FIT_LIMITS,
} from "@/features/canvas/widget";
import { CANVAS_TEXT_NODE_MIN_WIDTH } from "@/constants";
import { CANVAS_IMAGE_MIN_EDGE } from "@/features/canvas/imageEncoding";
import { MIN_LABEL_WIDTH } from "@/lib/label-layout";
import { normalizeDegrees } from "@/lib/label-transform";
import {
  createDefaultCanvasDoc,
  DEFAULT_CONNECTION_WIDTH,
  isPlacementTool,
  type Canvas,
  type CanvasDoc,
  type CanvasEdge,
  type CanvasImageDialogTarget,
  type CanvasNode,
  type CanvasPosition,
  type CanvasStroke,
  type CanvasToolMode,
  type CanvasViewport,
  type CreateCanvasInput,
  type EdgeColorPreview,
  type LabelCanvasNode,
  type LabelStylePatch,
  type LabelTransformPatch,
  type LightweightCanvasNode,
  type PristineTextBox,
  type ReorderCanvasItem,
  type UpdateCanvasInput,
  type UpdateEdgePatch,
  type ResizeTextBoxInput,
  type UpdateImageNodePatch,
  type UpdateReferenceNodePatch,
  type UpdateTextBoxPatch,
  type WidgetCanvasNode,
  type WidgetConsoleEntry,
} from "@/features/canvas/types";
import type { WidgetConsoleLevel } from "@/features/canvas/widgetShim";

const HISTORY_LIMIT = 100;
const WIDGET_CONSOLE_LIMIT = 200;
let widgetConsoleEntryId = 0;

export type CanvasLoadState = "idle" | "loading" | "ready" | "missing" | "error";
export type CanvasSaveState = "idle" | "saving" | "error";
export type CanvasStackMove = "forward" | "backward" | "front" | "back";

function generateId(): string {
  return crypto.randomUUID();
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

// Doc saves and metadata saves rewrite the same row, so they share one queue:
// two writes to one canvas must never overlap. The Canvas page hands this
// queue to its Edit Session so session saves join the same ordering.
export const canvasWriteQueue = createAsyncQueue();

function cloneDoc(doc: CanvasDoc): CanvasDoc {
  return structuredClone(doc);
}

/** The Label a transform patch asks for, or null when it is invalid or changes nothing. */
function transformedLabel(
  node: LabelCanvasNode,
  patch: LabelTransformPatch
): LabelCanvasNode | null {
  if (
    (patch.width !== undefined && !Number.isFinite(patch.width)) ||
    (patch.size !== undefined && !Number.isFinite(patch.size)) ||
    (patch.bend !== undefined && !Number.isFinite(patch.bend)) ||
    (patch.rotation !== undefined && !Number.isFinite(patch.rotation)) ||
    (patch.position !== undefined && !isFinitePosition(patch.position))
  ) {
    return null;
  }
  const width = patch.width === undefined ? node.width : Math.max(MIN_LABEL_WIDTH, patch.width);
  // A drag or a scale step lands on hundredths, so the card shows a readable size.
  const size =
    patch.size === undefined ? node.size : Math.max(1, Math.round(patch.size * 100) / 100);
  const bend = patch.bend === undefined ? node.bend : patch.bend;
  const rotation = patch.rotation === undefined ? node.rotation : normalizeDegrees(patch.rotation);
  const position = patch.position === undefined ? node.position : patch.position;
  const sizing = patch.width === undefined ? node.sizing : "fixed";
  if (
    width === node.width &&
    size === node.size &&
    bend === node.bend &&
    rotation === node.rotation &&
    position.x === node.position.x &&
    position.y === node.position.y &&
    sizing === node.sizing
  ) {
    return null;
  }
  return { ...node, width, size, bend, rotation, position: { ...position }, sizing };
}

/**
 * The viewport to show for a canvas: the device-local view when one was
 * saved, otherwise the legacy viewport still carried by the doc (seeded into
 * Reading Position on first read so no view is lost), otherwise the default.
 * Viewport is never synced and never touches updated_at.
 */
function viewportForCanvas(canvasId: string, legacyViewport: CanvasViewport): CanvasViewport {
  const readingPosition = useReadingPositionStore.getState();
  const stored = readingPosition.getCanvasViewport(canvasId);
  if (stored) return stored;
  const fallback = createDefaultCanvasDoc().viewport;
  if (
    legacyViewport.x !== fallback.x ||
    legacyViewport.y !== fallback.y ||
    legacyViewport.zoom !== fallback.zoom
  ) {
    readingPosition.saveCanvasViewport(canvasId, legacyViewport);
    return legacyViewport;
  }
  return fallback;
}

function sortCanvases(canvases: Canvas[]): Canvas[] {
  return [...canvases].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.order !== b.order) return a.order - b.order;
    return b.updatedAt - a.updatedAt;
  });
}

// An older read can resolve after a newer one, or after a local write; without
// a ticket its rows would replace fresher state and the gallery would show a
// canvas out of order until it remounts.
let readTicket = 0;
// Ticket of the newest read whose rows reached the store.
let appliedReadTicket = 0;
// Bumped by every store write that sets `canvases`, so a read issued earlier
// knows its rows predate that write.
let writeEpoch = 0;
// Bumped by every open or close of a Canvas, so a slower read of a Canvas
// left since never replaces the one open now.
let openTicket = 0;

const CANVASES_SELECT = 'SELECT * FROM canvases ORDER BY pinned DESC, "order" ASC, updated_at DESC';

async function readCanvases(): Promise<Canvas[]> {
  const db = await getDatabase();
  const rows = await db.select<Record<string, unknown>[]>(CANVASES_SELECT);
  return sortCanvases(
    rows.map((row) => {
      const parsed = parseCanvasDoc(row.doc as string);
      const doc = parsed.ok
        ? { ...parsed.doc, viewport: viewportForCanvas(row.id as string, parsed.doc.viewport) }
        : parsed.doc;
      return toModel(row, doc);
    })
  );
}

type ReadOutcome = "applied" | "stale-read" | "stale-write";

function applyRead(ticket: number, epochAtIssue: number): ReadOutcome {
  // A newer read already applied, so these rows lose.
  if (ticket < appliedReadTicket) return "stale-read";
  // A store write landed after this read was issued; the rows are outdated.
  if (writeEpoch !== epochAtIssue) return "stale-write";
  appliedReadTicket = ticket;
  return "applied";
}

/**
 * Read every canvas, or null when a newer read already reached the store. A
 * store write that lands mid-read triggers one fresh read; a second one is
 * applied anyway so the store never sits without data.
 */
async function readFreshCanvases(): Promise<Canvas[] | null> {
  let ticket = ++readTicket;
  let epoch = writeEpoch;
  let canvases = await readCanvases();
  let outcome = applyRead(ticket, epoch);
  if (outcome === "stale-write") {
    // The write is committed, so one fresh read sees it.
    ticket = ++readTicket;
    epoch = writeEpoch;
    canvases = await readCanvases();
    outcome = applyRead(ticket, epoch);
    if (outcome === "stale-write") appliedReadTicket = ticket;
  }
  if (outcome === "stale-read") {
    if (import.meta.env.DEV)
      console.debug("[canvas] dropped stale read", { ticket, latest: appliedReadTicket });
    return null;
  }
  return canvases;
}

function toModel(row: Record<string, unknown>, doc: CanvasDoc): Canvas {
  return {
    id: row.id as string,
    title: row.title as string,
    doc,
    pinned: Boolean(row.pinned),
    order: row.order as number,
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
    contentUpdatedAt: (row.content_updated_at as number | null) ?? (row.updated_at as number),
  };
}

function hasNode(doc: CanvasDoc, id: string | null): boolean {
  return id !== null && doc.nodes.some((node) => node.id === id);
}

function hasEdge(doc: CanvasDoc, id: string | null): boolean {
  return id !== null && doc.edges.some((edge) => edge.id === id);
}

function capHistory(history: CanvasDoc[]): CanvasDoc[] {
  return history.length > HISTORY_LIMIT ? history.slice(history.length - HISTORY_LIMIT) : history;
}

/**
 * A Canvas Image's size is usable when both edges are finite and the short edge
 * stays at or above the minimum: the picture is never cropped, so a smaller
 * edge would only stretch or squash it.
 */
function isUsableImageSize(width: number, height: number): boolean {
  return (
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0 &&
    Math.min(width, height) >= CANVAS_IMAGE_MIN_EDGE
  );
}

/** The doc without a node or the Connections that touch it. */
function docWithoutNode(doc: CanvasDoc, id: string): CanvasDoc {
  return {
    ...doc,
    nodes: doc.nodes.filter((node) => node.id !== id),
    edges: doc.edges.filter((edge) => edge.source !== id && edge.target !== id),
  };
}

/**
 * The patch that drops a Text Box that has never had text. Placing it never
 * entered history or the save session, so it leaves nothing behind unless a
 * commit carried it to the session meanwhile; then its removal must follow.
 */
function discardPristineTextBox(state: {
  doc: CanvasDoc;
  revision: number;
  pristineTextBox: PristineTextBox | null;
}) {
  const pristine = state.pristineTextBox;
  if (!pristine) return {};
  return {
    doc: docWithoutNode(state.doc, pristine.id),
    pristineTextBox: null,
    ...(state.revision === pristine.revision ? {} : { dirty: true, revision: state.revision + 1 }),
  };
}

/** Place a Text Box or Label without entering history until its first text. */
function placePristineNode(
  node: LightweightCanvasNode | LabelCanvasNode,
  state: CanvasStoreState,
  set: (partial: Partial<CanvasStoreState>) => void
) {
  if (state.editorReadOnly || state.interactivityLocked) return;
  const doc = state.pristineTextBox
    ? docWithoutNode(state.doc, state.pristineTextBox.id)
    : state.doc;
  set({
    doc: { ...doc, nodes: [...doc.nodes, node] },
    pristineTextBox: { id: node.id, revision: state.revision },
    toolMode: "select",
    selectedNodeId: node.id,
    selectedEdgeId: null,
    editingNodeId: node.id,
  });
}

function editorResetState() {
  return {
    current: null,
    doc: createDefaultCanvasDoc(),
    selectedNodeId: null,
    colorPreview: null,
    widgetCodeNodeId: null as string | null,
    widgetCodeTab: null as "settings" | null,
    widgetHtmlPreview: null as { nodeId: string; html: string } | null,
    widgetConsole: {} as Record<string, { entries: WidgetConsoleEntry[]; unseen: boolean }>,
    widgetConsoleLog: false,
    selectedEdgeId: null,
    edgeColorPreview: null,
    editingNodeId: null,
    pristineTextBox: null as PristineTextBox | null,
    lastLabelFont: null as string | null,
    loadState: "idle" as CanvasLoadState,
    saveState: "idle" as CanvasSaveState,
    editorError: null,
    docLoadError: null,
    docWriteBlocked: false,
    corruptDocReplacementAllowed: false,
    editorReadOnly: false,
    dirty: false,
    revision: 0,
    savedRevision: 0,
    past: [],
    future: [],
    liveBaseDoc: null,
    externalDocNonce: 0,
    interactivityLocked: false,
    connectSourceNodeId: null as string | null,
    imageDialog: null as CanvasImageDialogTarget | null,
  };
}

export interface CanvasStoreState {
  canvases: Canvas[];
  galleryLoaded: boolean;
  galleryLoading: boolean;
  galleryError: string | null;
  current: Canvas | null;
  doc: CanvasDoc;
  selectedNodeId: string | null;
  colorPreview:
    | ({ nodeId: string } & Pick<UpdateTextBoxPatch, "textColor" | "backgroundColor">)
    | null;
  /** The Widget whose code view is open, if any. */
  widgetCodeNodeId: string | null;
  /** The tab the Widget code view opens on, if any. */
  widgetCodeTab: "settings" | null;
  /** The html draft a Widget frame previews, if any. */
  widgetHtmlPreview: { nodeId: string; html: string } | null;
  /** Console output per Widget node id; session-only, never written to the Canvas doc. */
  widgetConsole: Record<string, { entries: WidgetConsoleEntry[]; unseen: boolean }>;
  /** Whether console.log is forwarded from Widgets. */
  widgetConsoleLog: boolean;
  previewNodeColor: (
    nodeId: string,
    patch: Pick<UpdateTextBoxPatch, "textColor" | "backgroundColor"> | null
  ) => void;
  openWidgetCode: (id: string, tab?: "settings") => void;
  closeWidgetCode: () => void;
  previewWidgetHtml: (nodeId: string, html: string | null) => void;
  logWidgetConsole: (
    nodeId: string,
    source: "node" | "preview",
    entry: { level: WidgetConsoleLevel; text: string }
  ) => void;
  clearWidgetConsole: (nodeId: string) => void;
  setWidgetConsoleLog: (on: boolean) => void;
  selectedEdgeId: string | null;
  edgeColorPreview: EdgeColorPreview | null;
  previewEdgeColor: (edgeId: string, color: string | null) => void;
  /** The Text Box whose rich-text editor is open, if any (keyboard F2 or a double click). */
  editingNodeId: string | null;
  /** The just-placed Text Box or Label, while it is open and has never had text. */
  pristineTextBox: PristineTextBox | null;
  /** The font last used for a Label; session-only, never written to the Canvas doc. */
  lastLabelFont: string | null;
  loadState: CanvasLoadState;
  saveState: CanvasSaveState;
  editorError: string | null;
  docLoadError: CanvasDocLoadError | null;
  docWriteBlocked: boolean;
  corruptDocReplacementAllowed: boolean;
  editorReadOnly: boolean;
  dirty: boolean;
  revision: number;
  savedRevision: number;
  past: CanvasDoc[];
  future: CanvasDoc[];
  liveBaseDoc: CanvasDoc | null;
  /** Bumped when a remote Change replaces the open doc; the Edit Session adopts it as outside content. */
  externalDocNonce: number;
  toolMode: CanvasToolMode;
  penWidth: number;
  penColor: string;
  interactivityLocked: boolean;
  /** The node the Connect to… picker is choosing a partner for, if it is open. */
  connectSourceNodeId: string | null;
  openConnectPicker: (nodeId: string) => void;
  closeConnectPicker: () => void;
  /** What the Canvas Image dialog is open for, if it is open. */
  imageDialog: CanvasImageDialogTarget | null;
  openImageDialog: (target: CanvasImageDialogTarget) => void;
  closeImageDialog: () => void;
  /** Adds a Connection between two nodes unless they are already connected. */
  connectNodes: (sourceId: string, targetId: string) => void;
  addStroke: (stroke: CanvasStroke) => void;
  removeStroke: (id: string) => void;
  eraseElements: (strokeIds: string[], nodeIds: string[], edgeIds: string[]) => void;
  setToolMode: (mode: CanvasToolMode) => void;
  setPenWidth: (width: number) => void;
  setPenColor: (color: string) => void;
  toggleInteractivityLocked: () => void;
  loadCanvases: () => Promise<void>;
  refreshCanvases: () => Promise<void>;
  refreshOpenCanvas: () => Promise<void>;
  createCanvas: (input?: CreateCanvasInput) => Promise<Canvas>;
  deleteCanvas: (id: string) => Promise<void>;
  renameCanvas: (id: string, title: string) => Promise<void>;
  updateCanvas: (id: string, input: UpdateCanvasInput) => Promise<void>;
  reorderCanvases: (items: ReorderCanvasItem[]) => Promise<void>;
  loadCanvas: (id: string) => Promise<void>;
  closeCanvas: () => void;
  resetEditorState: () => void;
  commit: (next: CanvasDoc) => void;
  undo: () => void;
  redo: () => void;
  beginLiveChange: () => void;
  moveNodeLive: (id: string, position: CanvasPosition) => void;
  resizeNodeLive: (id: string, input: ResizeTextBoxInput) => void;
  endLiveChange: () => void;
  addNode: (node: CanvasNode) => void;
  /** Add several nodes in one history step, so a single undo removes them all. */
  addNodes: (nodes: CanvasNode[]) => void;
  /** Add an empty Text Box, open it, and return to Select. It enters history with its first text. */
  placeTextBox: (node: LightweightCanvasNode) => void;
  /** Add a Label, open it, and return to Select. It enters history with its first text. */
  placeLabel: (node: LabelCanvasNode) => void;
  /** End a Label's edit with its text; blank text removes the Label. */
  commitLabelText: (id: string, text: string) => void;
  updateLabel: (id: string, patch: LabelStylePatch) => void;
  /** Write a Label transform during a live gesture, without committing history. */
  transformLabelLive: (id: string, patch: LabelTransformPatch) => void;
  /** Commit a Label transform in one history step. */
  transformLabel: (id: string, patch: LabelTransformPatch) => void;
  updateTextBox: (id: string, patch: UpdateTextBoxPatch) => void;
  resizeTextBox: (id: string, input: ResizeTextBoxInput) => void;
  updateImageNode: (id: string, patch: UpdateImageNodePatch) => void;
  resizeImageNodeLive: (
    id: string,
    input: { position: CanvasPosition; width: number; height: number }
  ) => void;
  updateReferenceNode: (id: string, patch: UpdateReferenceNodePatch) => void;
  updateWidgetNode: (id: string, patch: { html: string }) => void;
  updateWidgetSettings: (
    id: string,
    patch: Partial<
      Pick<WidgetCanvasNode, "width" | "height" | "live" | "permissions" | "fitLimits">
    >
  ) => void;
  /** Save a Widget's localStorage bag. Not an undo step. */
  saveWidgetStorage: (id: string, storage: Record<string, string>) => void;
  removeNode: (id: string) => void;
  /** Copy one item into history as a single undo step; connections are not copied. */
  duplicateNode: (id: string) => void;
  /** Move one item in the stacking order as a single undo step; strokes and edges are untouched. */
  reorderNode: (id: string, move: CanvasStackMove) => void;
  /** Flip one item's lock; the flag is stored only while true. */
  toggleNodeLock: (id: string) => void;
  addEdge: (edge: CanvasEdge) => void;
  updateEdge: (id: string, patch: UpdateEdgePatch) => void;
  removeEdge: (id: string) => void;
  selectNode: (id: string | null) => void;
  selectEdge: (id: string | null) => void;
  /** Open the Text Box's editor (the keyboard path to the double-click action). */
  beginNodeEdit: (id: string) => void;
  endNodeEdit: () => void;
  clearSelection: () => void;
  deleteSelection: () => void;
  setViewport: (viewport: CanvasViewport) => void;
  replaceCorruptDocWithDefault: () => Promise<void>;
  persistCorruptDocReplacement: (canvasId: string, doc: CanvasDoc) => Promise<void>;
  /**
   * Save the open doc through the canvas write path. Resolves with the stored
   * canvas, or null when the save was refused (read-only, write-blocked, or
   * another canvas is open). The Canvas page's Edit Session is the only
   * caller; persistCanvas/persistCurrent stay for the pre-session save path.
   */
  saveDoc: (doc: CanvasDoc) => Promise<Canvas | null>;
  persistCanvas: (canvasId: string, doc: CanvasDoc, revision: number) => Promise<void>;
  persistCurrent: () => Promise<void>;
  markSaved: (revision: number) => void;
}

export const useCanvasStore = create<CanvasStoreState>((set, get) => ({
  canvases: [],
  galleryLoaded: false,
  galleryLoading: false,
  galleryError: null,
  ...editorResetState(),
  toolMode: "select",
  penWidth: 3,
  penColor: "#ef4444",
  previewNodeColor: (nodeId, patch) => set({ colorPreview: patch ? { nodeId, ...patch } : null }),
  previewEdgeColor: (edgeId, color) =>
    set({ edgeColorPreview: color === null ? null : { edgeId, color } }),
  openWidgetCode: (id, tab) =>
    set((state) => {
      const node = state.doc.nodes.find((candidate) => candidate.id === id);
      if (state.editorReadOnly || !node || node.kind !== "widget" || node.locked) return {};
      const existing = state.widgetConsole[id];
      return {
        widgetCodeNodeId: id,
        widgetCodeTab: tab ?? null,
        widgetHtmlPreview: null,
        ...(existing && existing.unseen
          ? {
              widgetConsole: {
                ...state.widgetConsole,
                [id]: { ...existing, unseen: false },
              },
            }
          : {}),
      };
    }),
  closeWidgetCode: () =>
    set({ widgetCodeNodeId: null, widgetCodeTab: null, widgetHtmlPreview: null }),
  previewWidgetHtml: (nodeId, html) =>
    set({ widgetHtmlPreview: html === null ? null : { nodeId, html } }),
  logWidgetConsole: (nodeId, source, entry) =>
    set((state) => {
      // The node frame and the code view preview frame run the same code while
      // the code view is open; only the preview frame feeds the Widget then.
      if (source === "node" && state.widgetCodeNodeId === nodeId) return {};
      if (source === "preview" && state.widgetCodeNodeId !== nodeId) return {};

      const previous = state.widgetConsole[nodeId] ?? { entries: [], unseen: false };
      const entries = [
        ...previous.entries,
        { id: ++widgetConsoleEntryId, level: entry.level, text: entry.text },
      ].slice(-WIDGET_CONSOLE_LIMIT);
      const unseen =
        entry.level === "error" && state.widgetCodeNodeId !== nodeId ? true : previous.unseen;
      return {
        widgetConsole: { ...state.widgetConsole, [nodeId]: { entries, unseen } },
      };
    }),
  clearWidgetConsole: (nodeId) =>
    set((state) => {
      if (!state.widgetConsole[nodeId]) return {};
      const widgetConsole = { ...state.widgetConsole };
      delete widgetConsole[nodeId];
      return { widgetConsole };
    }),
  setWidgetConsoleLog: (on) => set({ widgetConsoleLog: on }),
  interactivityLocked: false,

  loadCanvases: async () => {
    set({ galleryLoading: true, galleryError: null });
    try {
      const canvases = await readFreshCanvases();
      if (!canvases) {
        if (get().galleryLoading) set({ galleryLoading: false });
        return;
      }
      set({ canvases, galleryLoaded: true, galleryLoading: false });
    } catch (error) {
      set({ galleryError: String(error), galleryLoading: false });
    }
  },

  refreshCanvases: async () => {
    // Re-read the list after something outside the UI changed it (a sync
    // pull); never flips the gallery loading flags.
    const canvases = await readFreshCanvases();
    if (!canvases) return;
    set((state) => ({
      canvases,
      current: state.current
        ? (canvases.find((canvas) => canvas.id === state.current?.id) ?? state.current)
        : null,
    }));
  },

  refreshOpenCanvas: async () => {
    // Re-read the open canvas after a remote Change replaced it: adopt the
    // stored doc with this device's viewport and bump the nonce so the Edit
    // Session takes it as outside content instead of a local edit.
    const state = get();
    if (!state.current) return;
    const db = await getDatabase();
    const rows = await db.select<Record<string, unknown>[]>("SELECT * FROM canvases WHERE id = ?", [
      state.current.id,
    ]);
    if (!rows[0]) return;
    const parsed = parseCanvasDoc(rows[0].doc as string);
    const stored = toModel(rows[0], parsed.ok ? parsed.doc : createDefaultCanvasDoc());
    const doc = parsed.ok
      ? { ...parsed.doc, viewport: viewportForCanvas(stored.id, parsed.doc.viewport) }
      : stored.doc;
    set((currentState) => ({
      doc,
      current: currentState.current ? { ...currentState.current, ...stored, doc } : null,
      externalDocNonce: currentState.externalDocNonce + 1,
      pristineTextBox: null,
    }));
  },

  createCanvas: async (input = {}) => {
    // The write path persists, returns the stored canvas, and emits the Change.
    const canvas = await createCanvasRow(input, "local", STORE_VIEW);
    writeEpoch++;
    set((state) => ({ canvases: sortCanvases([...state.canvases, canvas]) }));
    return canvas;
  },

  deleteCanvas: async (id) => {
    // The write path records the tombstone, deletes, and emits the Change.
    await deleteCanvasRow(id, "local", STORE_VIEW);
    writeEpoch++;
    set((state) => ({
      canvases: state.canvases.filter((canvas) => canvas.id !== id),
      ...(state.current?.id === id ? editorResetState() : {}),
    }));
  },

  renameCanvas: async (id, title) => get().updateCanvas(id, { title }),

  updateCanvas: async (id, input) => {
    // The write path persists, returns the stored canvas, and emits the
    // Change (content for a title change, metadata for pin/order).
    const stored = await canvasWriteQueue.enqueue(() =>
      updateCanvasRow(id, input, "local", STORE_VIEW)
    );
    if (!stored) return;
    writeEpoch++;
    set((state) => ({
      canvases: sortCanvases(
        state.canvases.map((canvas) =>
          canvas.id === id
            ? {
                ...canvas,
                title: stored.title,
                pinned: stored.pinned,
                order: stored.order,
                updatedAt: stored.updatedAt,
                contentUpdatedAt: stored.contentUpdatedAt,
              }
            : canvas
        )
      ),
      current:
        state.current?.id === id
          ? {
              ...state.current,
              title: stored.title,
              pinned: stored.pinned,
              order: stored.order,
              updatedAt: stored.updatedAt,
              contentUpdatedAt: stored.contentUpdatedAt,
              doc: state.doc,
            }
          : state.current,
    }));
  },

  reorderCanvases: async (items) => {
    // The write path persists the order and emits one metadata Change per row.
    await canvasWriteQueue.enqueue(() => reorderCanvasRows(items, "local", STORE_VIEW));
    writeEpoch++;
    const now = nowSeconds();
    const orderById = new Map(items.map((item) => [item.id, item.order]));
    set((state) => ({
      canvases: sortCanvases(
        state.canvases.map((canvas) => {
          const order = orderById.get(canvas.id);
          return order === undefined ? canvas : { ...canvas, order, updatedAt: now };
        })
      ),
    }));
  },

  loadCanvas: async (id) => {
    const ticket = ++openTicket;
    set({
      ...editorResetState(),
      loadState: "loading",
    });
    try {
      const db = await getDatabase();
      const rows = await db.select<Record<string, unknown>[]>(
        "SELECT * FROM canvases WHERE id = ?",
        [id]
      );
      if (ticket !== openTicket) return;
      if (!rows[0]) {
        set({ loadState: "missing" });
        return;
      }
      const result = parseCanvasDoc(rows[0].doc as string);
      const current = toModel(rows[0], result.ok ? result.doc : createDefaultCanvasDoc());
      if (!result.ok) {
        set({
          current,
          doc: result.doc,
          loadState: "error",
          docLoadError: result.error,
          docWriteBlocked: true,
          editorReadOnly: true,
        });
        return;
      }
      const doc = { ...result.doc, viewport: viewportForCanvas(current.id, result.doc.viewport) };
      const interactivityLocked = useReadingPositionStore.getState().isCanvasLocked(current.id);
      set({ current: { ...current, doc }, doc, loadState: "ready", interactivityLocked });
    } catch (error) {
      if (ticket !== openTicket) return;
      set({ loadState: "error", editorError: String(error), editorReadOnly: true });
    }
  },

  closeCanvas: () => {
    openTicket++;
    set({ ...editorResetState(), toolMode: "select" });
  },
  resetEditorState: () => set(editorResetState()),

  commit: (next) => {
    const state = get();
    if (state.editorReadOnly || next === state.doc) return;
    // A pristine node is not history yet: undoing to it would bring back a node
    // the author never wrote in.
    const base = state.pristineTextBox
      ? docWithoutNode(state.doc, state.pristineTextBox.id)
      : state.doc;
    const past = capHistory([...state.past, cloneDoc(base)]);
    set({
      doc: next,
      colorPreview: null,
      edgeColorPreview: null,
      past,
      future: [],
      dirty: true,
      revision: state.revision + 1,
      ...(!state.docWriteBlocked ? { docLoadError: null } : {}),
    });
  },

  undo: () => {
    const state = get();
    // With a pristine node open, undo takes back the placement and nothing more.
    if (state.pristineTextBox) {
      get().endNodeEdit();
      return;
    }
    if (state.editorReadOnly || state.past.length === 0) return;
    const previous = cloneDoc(state.past[state.past.length - 1]);
    set({
      doc: previous,
      past: state.past.slice(0, -1),
      future: [cloneDoc(state.doc), ...state.future],
      dirty: true,
      revision: state.revision + 1,
      liveBaseDoc: null,
      selectedNodeId: hasNode(previous, state.selectedNodeId) ? state.selectedNodeId : null,
      selectedEdgeId: hasEdge(previous, state.selectedEdgeId) ? state.selectedEdgeId : null,
    });
  },

  redo: () => {
    if (get().pristineTextBox) get().endNodeEdit();
    const state = get();
    if (state.editorReadOnly || state.future.length === 0) return;
    const next = cloneDoc(state.future[0]);
    set({
      doc: next,
      future: state.future.slice(1),
      past: capHistory([...state.past, cloneDoc(state.doc)]),
      dirty: true,
      revision: state.revision + 1,
      liveBaseDoc: null,
      selectedNodeId: hasNode(next, state.selectedNodeId) ? state.selectedNodeId : null,
      selectedEdgeId: hasEdge(next, state.selectedEdgeId) ? state.selectedEdgeId : null,
    });
  },

  beginLiveChange: () => {
    const state = get();
    if (state.editorReadOnly || state.liveBaseDoc) return;
    set({ liveBaseDoc: cloneDoc(state.doc) });
  },

  moveNodeLive: (id, position) => {
    const state = get();
    if (state.editorReadOnly || !state.liveBaseDoc) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (
      !node ||
      node.locked ||
      (node.position.x === position.x && node.position.y === position.y)
    ) {
      return;
    }
    set({
      doc: {
        ...state.doc,
        nodes: state.doc.nodes.map((candidate) =>
          candidate.id === id ? { ...candidate, position: { ...position } } : candidate
        ),
      },
      dirty: true,
      revision: state.revision + 1,
    });
  },

  resizeNodeLive: (id, input) => {
    const state = get();
    if (state.editorReadOnly || !state.liveBaseDoc) return;
    if (!isFinitePosition(input.position)) return;
    if (
      typeof input.width !== "number" ||
      !Number.isFinite(input.width) ||
      input.width < CANVAS_TEXT_NODE_MIN_WIDTH
    ) {
      return;
    }
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "text" || node.locked) return;
    if (
      node.width === input.width &&
      node.position.x === input.position.x &&
      node.position.y === input.position.y
    ) {
      return;
    }
    set({
      doc: {
        ...state.doc,
        nodes: state.doc.nodes.map((candidate) =>
          candidate.id === id
            ? { ...candidate, position: { ...input.position }, width: input.width }
            : candidate
        ),
      },
      dirty: true,
      revision: state.revision + 1,
    });
  },

  transformLabelLive: (id, patch) => {
    const state = get();
    if (state.editorReadOnly || !state.liveBaseDoc) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "label" || node.locked) return;
    const transformed = transformedLabel(node, patch);
    if (!transformed) return;
    set({
      doc: {
        ...state.doc,
        nodes: state.doc.nodes.map((candidate) => (candidate.id === id ? transformed : candidate)),
      },
      dirty: true,
      revision: state.revision + 1,
    });
  },

  endLiveChange: () => {
    const state = get();
    if (!state.liveBaseDoc) return;
    const changed = state.doc.nodes.some((node) => {
      const baseNode = state.liveBaseDoc?.nodes.find((candidate) => candidate.id === node.id);
      if (baseNode === undefined) return false;
      if (baseNode.position.x !== node.position.x || baseNode.position.y !== node.position.y) {
        return true;
      }
      if (node.kind === "image") {
        return (
          baseNode.kind === "image" &&
          (baseNode.width !== node.width || baseNode.height !== node.height)
        );
      }
      if (node.kind === "label") {
        return (
          baseNode.kind === "label" &&
          (baseNode.width !== node.width ||
            baseNode.sizing !== node.sizing ||
            baseNode.size !== node.size ||
            baseNode.bend !== node.bend ||
            baseNode.rotation !== node.rotation)
        );
      }
      if (node.kind !== "text") return false;
      const baseWidth = baseNode.kind === "text" ? baseNode.width : undefined;
      return baseWidth !== node.width;
    });
    set({
      liveBaseDoc: null,
      ...(changed ? { past: capHistory([...state.past, state.liveBaseDoc]), future: [] } : {}),
    });
  },

  addNode: (node) => {
    const state = get();
    if (state.editorReadOnly) return;
    const id = node.id || generateId();
    if (state.doc.nodes.some((candidate) => candidate.id === id)) return;
    get().commit({ ...state.doc, nodes: [...state.doc.nodes, { ...node, id }] });
  },

  addNodes: (nodes) => {
    const state = get();
    if (state.editorReadOnly) return;
    const added = nodes.filter(
      (node) => !state.doc.nodes.some((candidate) => candidate.id === node.id)
    );
    if (added.length === 0) return;
    get().commit({ ...state.doc, nodes: [...state.doc.nodes, ...added] });
  },

  placeTextBox: (node) => placePristineNode(node, get(), set),

  placeLabel: (node) => placePristineNode(node, get(), set),

  commitLabelText: (id, text) => {
    const state = get();
    if (state.editorReadOnly) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "label" || node.locked) return;
    if (!text.trim()) {
      // A pristine Label is discarded; a stored one is removed in one undo step.
      get().removeNode(id);
      return;
    }
    const nodes = state.doc.nodes.map((candidate) =>
      candidate.id === id ? { ...node, text } : candidate
    );
    if (state.pristineTextBox?.id === id) {
      get().commit({ ...state.doc, nodes });
      set({ pristineTextBox: null });
      return;
    }
    if (node.text === text) return;
    get().commit({ ...state.doc, nodes });
  },

  updateLabel: (id, patch) => {
    const state = get();
    if (state.editorReadOnly) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "label" || node.locked) return;
    // An empty color clears it, so it compares against the node's own value.
    const color = patch.color === undefined ? node.color : patch.color || undefined;
    const changed =
      (patch.font !== undefined && patch.font !== node.font) ||
      (patch.size !== undefined && patch.size !== node.size) ||
      color !== node.color ||
      (patch.weight !== undefined && patch.weight !== node.weight) ||
      (patch.align !== undefined && patch.align !== node.align) ||
      (patch.sizing !== undefined && patch.sizing !== node.sizing) ||
      (patch.bend !== undefined && patch.bend !== node.bend);
    if (!changed) {
      if (patch.font !== undefined) set({ lastLabelFont: patch.font });
      return;
    }
    const nodes = state.doc.nodes.map((candidate) =>
      candidate.id === id ? { ...node, ...patch, color } : candidate
    );
    if (state.pristineTextBox?.id === id) {
      set({
        doc: { ...state.doc, nodes },
        ...(patch.font === undefined ? {} : { lastLabelFont: patch.font }),
      });
      return;
    }
    get().commit({ ...state.doc, nodes });
    if (patch.font !== undefined) set({ lastLabelFont: patch.font });
  },

  transformLabel: (id, patch) => {
    const state = get();
    if (state.editorReadOnly) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "label" || node.locked) return;
    const transformed = transformedLabel(node, patch);
    if (!transformed) return;
    get().commit({
      ...state.doc,
      nodes: state.doc.nodes.map((candidate) => (candidate.id === id ? transformed : candidate)),
    });
  },

  updateTextBox: (id, patch) => {
    const state = get();
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "text") return;
    // The editor saw text, so the node is real now, even if it is blank again:
    // this commit is what enters it into history and the save session.
    if (state.pristineTextBox?.id === id && patch.html !== undefined) {
      get().commit({
        ...state.doc,
        nodes: state.doc.nodes.map((candidate) =>
          candidate.id === id ? { ...node, ...patch } : candidate
        ),
      });
      set({ pristineTextBox: null });
      return;
    }
    const textColor = patch.textColor === undefined ? node.textColor : patch.textColor || undefined;
    const backgroundColor =
      patch.backgroundColor === undefined
        ? node.backgroundColor
        : patch.backgroundColor || undefined;
    if (
      (patch.html === undefined || patch.html === node.html) &&
      (patch.textColor === undefined || textColor === node.textColor) &&
      (patch.backgroundColor === undefined || backgroundColor === node.backgroundColor) &&
      (patch.width === undefined || patch.width === node.width)
    ) {
      return;
    }
    get().commit({
      ...state.doc,
      nodes: state.doc.nodes.map((candidate) =>
        candidate.id === id ? { ...node, ...patch, textColor, backgroundColor } : candidate
      ),
    });
  },

  resizeTextBox: (id, input) => {
    const state = get();
    if (state.editorReadOnly) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "text" || node.locked) return;
    if (!isFinitePosition(input.position)) return;
    if (typeof input.width !== "number" || !Number.isFinite(input.width) || input.width < 160) {
      return;
    }
    get().commit({
      ...state.doc,
      nodes: state.doc.nodes.map((candidate) =>
        candidate.id === id
          ? { ...node, position: { ...input.position }, width: input.width }
          : candidate
      ),
    });
  },

  updateImageNode: (id, patch) => {
    const state = get();
    if (state.editorReadOnly) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "image") return;
    const position = patch.position ?? node.position;
    if (!isFinitePosition(position)) return;
    const width = patch.width ?? node.width;
    const height = patch.height ?? node.height;
    // Only a new size is held to the floor: a small image placed at its natural
    // size below it must still take alt text or a replacement.
    const resized = patch.width !== undefined || patch.height !== undefined;
    if (resized && !isUsableImageSize(width, height)) return;
    // Alt text is what a screen reader announces; blank means the author cleared it.
    const alt = patch.alt === undefined ? node.alt : patch.alt.trim() || undefined;
    const src = patch.src ?? node.src;
    const fileName = patch.fileName ?? node.fileName;
    if (
      src === node.src &&
      width === node.width &&
      height === node.height &&
      alt === node.alt &&
      fileName === node.fileName &&
      position.x === node.position.x &&
      position.y === node.position.y
    ) {
      return;
    }
    const next = { ...node, src, width, height, alt, fileName, position: { ...position } };
    get().commit({
      ...state.doc,
      nodes: state.doc.nodes.map((candidate) => (candidate.id === id ? next : candidate)),
    });
  },

  resizeImageNodeLive: (id, input) => {
    const state = get();
    if (state.editorReadOnly || !state.liveBaseDoc) return;
    if (!isFinitePosition(input.position)) return;
    if (!isUsableImageSize(input.width, input.height)) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "image" || node.locked) return;
    if (
      node.width === input.width &&
      node.height === input.height &&
      node.position.x === input.position.x &&
      node.position.y === input.position.y
    ) {
      return;
    }
    const next = {
      ...node,
      position: { ...input.position },
      width: input.width,
      height: input.height,
    };
    set({
      doc: {
        ...state.doc,
        nodes: state.doc.nodes.map((candidate) => (candidate.id === id ? next : candidate)),
      },
      dirty: true,
      revision: state.revision + 1,
    });
  },

  updateReferenceNode: (id, patch) => {
    const state = get();
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "reference") return;
    const label = patch.label?.trim() || undefined;
    if (
      (patch.targetId === undefined || patch.targetId === node.targetId) &&
      (patch.label === undefined || label === node.label)
    ) {
      return;
    }
    get().commit({
      ...state.doc,
      nodes: state.doc.nodes.map((candidate) =>
        candidate.id === id
          ? { ...node, ...patch, ...(patch.label === undefined ? {} : { label }) }
          : candidate
      ),
    });
  },

  updateWidgetNode: (id, patch) => {
    const state = get();
    if (state.editorReadOnly) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "widget" || node.html === patch.html) return;
    get().commit({
      ...state.doc,
      nodes: state.doc.nodes.map((candidate) =>
        candidate.id === id ? { ...node, html: patch.html } : candidate
      ),
    });
    set({ widgetHtmlPreview: null });
  },

  updateWidgetSettings: (id, patch) => {
    const state = get();
    if (state.editorReadOnly) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "widget") return;
    const limits = WIDGET_DEFAULT_FIT_LIMITS;
    const width = clampWidgetEdge(patch.width ?? node.width, limits.minWidth, limits.maxWidth);
    const height = clampWidgetEdge(patch.height ?? node.height, limits.minHeight, limits.maxHeight);
    const live = patch.live ?? node.live;
    const permissions = patch.permissions ?? node.permissions;
    const fitLimits = patch.fitLimits ?? node.fitLimits;
    if (
      width === node.width &&
      height === node.height &&
      live === node.live &&
      samePermissions(permissions, node.permissions) &&
      fitLimits?.minWidth === node.fitLimits?.minWidth &&
      fitLimits?.maxWidth === node.fitLimits?.maxWidth &&
      fitLimits?.minHeight === node.fitLimits?.minHeight &&
      fitLimits?.maxHeight === node.fitLimits?.maxHeight
    ) {
      return;
    }
    get().commit({
      ...state.doc,
      nodes: state.doc.nodes.map((candidate) =>
        candidate.id === id
          ? {
              ...node,
              width,
              height,
              live,
              permissions,
              ...(fitLimits ? { fitLimits } : {}),
            }
          : candidate
      ),
    });
  },

  saveWidgetStorage: (id, storage) => {
    const state = get();
    if (state.editorReadOnly) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.kind !== "widget") return;
    const keys = Object.keys(storage);
    if (
      keys.length === Object.keys(node.storage).length &&
      keys.every((key) => node.storage[key] === storage[key])
    ) {
      return;
    }
    set({
      doc: {
        ...state.doc,
        nodes: state.doc.nodes.map((candidate) =>
          candidate.id === id ? { ...node, storage } : candidate
        ),
      },
      dirty: true,
      revision: state.revision + 1,
    });
  },

  removeNode: (id) => {
    const state = get();
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node || node.locked) return;
    if (state.pristineTextBox?.id === id) {
      get().endNodeEdit();
      return;
    }
    const removedEdgeIds = new Set(
      state.doc.edges
        .filter((edge) => edge.source === id || edge.target === id)
        .map((edge) => edge.id)
    );
    get().commit({
      ...state.doc,
      nodes: state.doc.nodes.filter((node) => node.id !== id),
      edges: state.doc.edges.filter((edge) => !removedEdgeIds.has(edge.id)),
    });
    set({
      selectedNodeId: state.selectedNodeId === id ? null : state.selectedNodeId,
      editingNodeId: state.editingNodeId === id ? null : state.editingNodeId,
      selectedEdgeId:
        state.selectedEdgeId && removedEdgeIds.has(state.selectedEdgeId)
          ? null
          : state.selectedEdgeId,
    });
  },

  toggleNodeLock: (id) => {
    const state = get();
    if (state.editorReadOnly || state.interactivityLocked) return;
    const node = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!node) return;
    const next = { ...node };
    if (node.locked) delete next.locked;
    else next.locked = true;
    get().commit({
      ...state.doc,
      nodes: state.doc.nodes.map((candidate) => (candidate.id === id ? next : candidate)),
    });
  },

  duplicateNode: (id) => {
    const state = get();
    if (state.editorReadOnly || state.interactivityLocked || state.pristineTextBox?.id === id) {
      return;
    }
    const original = state.doc.nodes.find((candidate) => candidate.id === id);
    if (!original) return;
    const copy = structuredClone(original);
    copy.id = generateId();
    copy.position = { x: original.position.x + 20, y: original.position.y + 20 };
    delete copy.locked;
    get().commit({ ...state.doc, nodes: [...state.doc.nodes, copy] });
    get().selectNode(copy.id);
  },

  reorderNode: (id, move) => {
    const state = get();
    if (state.editorReadOnly || state.interactivityLocked || state.pristineTextBox?.id === id) {
      return;
    }
    const nodes = state.doc.nodes;
    const index = nodes.findIndex((candidate) => candidate.id === id);
    if (index < 0) return;
    const last = nodes.length - 1;
    let target: number;
    switch (move) {
      case "forward":
        target = index + 1;
        break;
      case "backward":
        target = index - 1;
        break;
      case "front":
        target = last;
        break;
      case "back":
        target = 0;
        break;
    }
    if (target < 0 || target > last || target === index) return;
    const reordered = [...nodes];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    get().commit({ ...state.doc, nodes: reordered });
  },

  addEdge: (edge) => {
    const state = get();
    if (
      state.editorReadOnly ||
      !hasNode(state.doc, edge.source) ||
      !hasNode(state.doc, edge.target)
    ) {
      return;
    }
    const duplicate = state.doc.edges.some(
      (candidate) =>
        candidate.source === edge.source &&
        candidate.target === edge.target &&
        (candidate.sourceHandle ?? null) === (edge.sourceHandle ?? null) &&
        (candidate.targetHandle ?? null) === (edge.targetHandle ?? null)
    );
    if (duplicate) return;
    const id = edge.id || generateId();
    if (state.doc.edges.some((candidate) => candidate.id === id)) return;
    get().commit({ ...state.doc, edges: [...state.doc.edges, { ...edge, id }] });
  },

  addStroke: (stroke) => {
    const state = get();
    if (state.editorReadOnly) return;
    const id = stroke.id || generateId();
    if (state.doc.strokes.some((candidate) => candidate.id === id)) return;
    get().commit({ ...state.doc, strokes: [...state.doc.strokes, { ...stroke, id }] });
  },

  removeStroke: (id) => {
    const state = get();
    if (!state.doc.strokes.some((stroke) => stroke.id === id)) return;
    get().commit({
      ...state.doc,
      strokes: state.doc.strokes.filter((stroke) => stroke.id !== id),
    });
  },

  eraseElements: (strokeIds, nodeIds, edgeIds) => {
    const state = get();
    if (state.editorReadOnly) return;
    const strokeIdSet = new Set(strokeIds);
    const lockedNodeIds = new Set(
      state.doc.nodes.filter((node) => node.locked).map((node) => node.id)
    );
    const nodeIdSet = new Set(nodeIds.filter((id) => !lockedNodeIds.has(id)));
    const edgeIdSet = new Set(edgeIds);
    if (strokeIdSet.size === 0 && nodeIdSet.size === 0 && edgeIdSet.size === 0) return;

    const nextNodes = state.doc.nodes.filter((node) => !nodeIdSet.has(node.id));
    const keptNodeIds = new Set(nextNodes.map((node) => node.id));
    const nextEdges = state.doc.edges.filter(
      (edge) =>
        !edgeIdSet.has(edge.id) && keptNodeIds.has(edge.source) && keptNodeIds.has(edge.target)
    );
    const nextStrokes = state.doc.strokes.filter((stroke) => !strokeIdSet.has(stroke.id));

    get().commit({ ...state.doc, nodes: nextNodes, edges: nextEdges, strokes: nextStrokes });
    set({
      selectedNodeId:
        state.selectedNodeId && nodeIdSet.has(state.selectedNodeId) ? null : state.selectedNodeId,
      editingNodeId:
        state.editingNodeId && nodeIdSet.has(state.editingNodeId) ? null : state.editingNodeId,
      selectedEdgeId:
        state.selectedEdgeId &&
        (edgeIdSet.has(state.selectedEdgeId) ||
          !keptNodeIds.has(
            state.doc.edges.find((edge) => edge.id === state.selectedEdgeId)?.source ?? ""
          ) ||
          !keptNodeIds.has(
            state.doc.edges.find((edge) => edge.id === state.selectedEdgeId)?.target ?? ""
          ))
          ? null
          : state.selectedEdgeId,
    });
  },

  setToolMode: (toolMode) =>
    set((state) => {
      if (!isPlacementTool(toolMode)) return { toolMode };
      if (state.interactivityLocked || state.editorReadOnly) return {};
      // The Edge inspector holds focus and handles its own Escape, and an armed
      // tool answers Enter and Escape first.
      return { toolMode, selectedEdgeId: null };
    }),
  setPenWidth: (penWidth) => set({ penWidth }),
  setPenColor: (penColor) => set({ penColor }),
  toggleInteractivityLocked: () => {
    const state = get();
    const interactivityLocked = !state.interactivityLocked;
    // Like the viewport, the lock is this device's view of the canvas (ADR 0004).
    if (state.current) {
      useReadingPositionStore.getState().saveCanvasLock(state.current.id, interactivityLocked);
    }
    set({
      interactivityLocked,
      toolMode: isPlacementTool(state.toolMode) ? "select" : state.toolMode,
    });
  },

  openConnectPicker: (nodeId) =>
    set({ connectSourceNodeId: nodeId, selectedNodeId: nodeId, selectedEdgeId: null }),
  closeConnectPicker: () => set({ connectSourceNodeId: null }),
  openImageDialog: (target) => set({ imageDialog: target }),
  closeImageDialog: () => set({ imageDialog: null }),
  connectNodes: (sourceId, targetId) => {
    const { doc } = get();
    const source = doc.nodes.find((node) => node.id === sourceId);
    const target = doc.nodes.find((node) => node.id === targetId);
    if (!source || !target || source.id === target.id) return;
    const alreadyConnected = doc.edges.some(
      (edge) =>
        (edge.source === sourceId && edge.target === targetId) ||
        (edge.source === targetId && edge.target === sourceId)
    );
    if (alreadyConnected) return;
    const edge = fromConnection(connectionBetween(source, target));
    if (edge) get().addEdge(edge);
  },

  updateEdge: (id, patch) => {
    const state = get();
    const edge = state.doc.edges.find((candidate) => candidate.id === id);
    if (!edge) return;
    // Unset is the stored form of "the theme default": an empty string, the
    // default width, and a solid line all clear the field.
    const normalized = {
      ...patch,
      ...(patch.label !== undefined ? { label: patch.label.trim() || undefined } : {}),
      ...(patch.color !== undefined ? { color: patch.color.trim() || undefined } : {}),
      ...(patch.width !== undefined
        ? { width: patch.width === DEFAULT_CONNECTION_WIDTH ? undefined : patch.width }
        : {}),
      ...(patch.lineStyle !== undefined
        ? { lineStyle: patch.lineStyle === "solid" ? undefined : patch.lineStyle }
        : {}),
    };
    const changed =
      ("label" in patch && normalized.label !== edge.label) ||
      ("directed" in patch && normalized.directed !== edge.directed) ||
      ("sourceHandle" in patch && normalized.sourceHandle !== edge.sourceHandle) ||
      ("targetHandle" in patch && normalized.targetHandle !== edge.targetHandle) ||
      ("color" in patch && normalized.color !== edge.color) ||
      ("width" in patch && normalized.width !== edge.width) ||
      ("lineStyle" in patch && normalized.lineStyle !== edge.lineStyle);
    if (!changed) return;
    get().commit({
      ...state.doc,
      edges: state.doc.edges.map((candidate) =>
        candidate.id === id ? { ...candidate, ...normalized } : candidate
      ),
    });
  },

  removeEdge: (id) => {
    const state = get();
    if (!state.doc.edges.some((edge) => edge.id === id)) return;
    get().commit({ ...state.doc, edges: state.doc.edges.filter((edge) => edge.id !== id) });
    if (state.selectedEdgeId === id) set({ selectedEdgeId: null });
  },

  selectNode: (id) =>
    set((state) => ({
      ...(state.pristineTextBox?.id === id ? {} : discardPristineTextBox(state)),
      selectedNodeId: id,
      selectedEdgeId: null,
      // Editing follows selection: choosing another node (or nothing) closes the editor.
      editingNodeId: state.editingNodeId === id ? state.editingNodeId : null,
    })),
  selectEdge: (id) =>
    set((state) => ({
      ...discardPristineTextBox(state),
      selectedEdgeId: id,
      selectedNodeId: null,
      editingNodeId: null,
    })),
  beginNodeEdit: (id) =>
    set((state) => {
      const node = state.doc.nodes.find((candidate) => candidate.id === id);
      if (
        !node ||
        (node.kind !== "text" && node.kind !== "label") ||
        node.locked ||
        state.editorReadOnly ||
        state.interactivityLocked
      ) {
        return {};
      }
      return { editingNodeId: id, selectedNodeId: id, selectedEdgeId: null };
    }),
  endNodeEdit: () =>
    set((state) => ({
      ...discardPristineTextBox(state),
      selectedNodeId: state.pristineTextBox ? null : state.selectedNodeId,
      editingNodeId: null,
    })),
  clearSelection: () =>
    set((state) => ({
      ...discardPristineTextBox(state),
      selectedNodeId: null,
      selectedEdgeId: null,
      editingNodeId: null,
    })),
  deleteSelection: () => {
    const { selectedNodeId, selectedEdgeId } = get();
    if (selectedNodeId) get().removeNode(selectedNodeId);
    else if (selectedEdgeId) get().removeEdge(selectedEdgeId);
  },

  setViewport: (viewport) => {
    const state = get();
    if (
      state.doc.viewport.x === viewport.x &&
      state.doc.viewport.y === viewport.y &&
      state.doc.viewport.zoom === viewport.zoom
    ) {
      return;
    }
    // Device-local view state (ADR 0004): persisted to Reading Position, never
    // to the synced row. No revision, no dirty flag, no updated_at bump, no
    // Change, no Auto Sync — moving the view is not an edit.
    if (state.current) {
      useReadingPositionStore.getState().saveCanvasViewport(state.current.id, viewport);
    }
    set({ doc: { ...state.doc, viewport: { ...viewport } } });
  },

  replaceCorruptDocWithDefault: async () => {
    const state = get();
    if (!state.current || !state.docLoadError) return;
    // A newer-schema canvas is read-only here: replacing it with the default
    // would overwrite another device's work and then push it. Recovery is
    // only for corrupt or invalid local docs.
    if (state.docLoadError.code === "unsupported-version") return;
    const replacementDoc = createDefaultCanvasDoc();
    const replacementRevision = state.revision + 1;
    set({
      doc: replacementDoc,
      corruptDocReplacementAllowed: true,
      docWriteBlocked: false,
      editorReadOnly: false,
      loadState: "ready",
      dirty: true,
      revision: replacementRevision,
      past: [],
      future: [],
      liveBaseDoc: null,
      selectedNodeId: null,
      selectedEdgeId: null,
      edgeColorPreview: null,
      saveState: "saving",
    });
    try {
      await get().persistCorruptDocReplacement(state.current.id, replacementDoc);
      set({
        docLoadError: null,
        corruptDocReplacementAllowed: false,
        dirty: false,
        savedRevision: replacementRevision,
        saveState: "idle",
      });
    } catch (error) {
      set({
        docWriteBlocked: true,
        editorReadOnly: true,
        corruptDocReplacementAllowed: false,
        saveState: "error",
        editorError: String(error),
      });
    }
  },

  persistCorruptDocReplacement: async (canvasId, doc) => {
    const state = get();
    if (!state.corruptDocReplacementAllowed || state.current?.id !== canvasId) {
      throw new Error("Canvas document replacement is not allowed");
    }
    // Recovery is a content edit like any other: it goes through the write
    // path so it emits a Change and syncs.
    const stored = await canvasWriteQueue.enqueue(() =>
      updateCanvasDocRow(canvasId, doc, "local", STORE_VIEW)
    );
    if (!stored) {
      throw new Error("Canvas document replacement is not allowed");
    }
    writeEpoch++;
    set((currentState) => ({
      canvases: currentState.canvases.map((canvas) =>
        canvas.id === canvasId
          ? {
              ...canvas,
              updatedAt: stored.updatedAt,
              contentUpdatedAt: stored.contentUpdatedAt,
            }
          : canvas
      ),
      current:
        currentState.current?.id === canvasId
          ? {
              ...currentState.current,
              updatedAt: stored.updatedAt,
              contentUpdatedAt: stored.contentUpdatedAt,
            }
          : currentState.current,
    }));
  },

  saveDoc: async (doc) => {
    const state = get();
    if (
      !state.current ||
      state.docWriteBlocked ||
      state.editorReadOnly ||
      state.docLoadError ||
      state.corruptDocReplacementAllowed
    ) {
      return null;
    }
    const canvasId = state.current.id;
    const revision = state.revision;
    set({ saveState: "saving", editorError: null });
    try {
      // The write path persists, returns the stored canvas, and emits the
      // Change. The open doc keeps its device-local viewport; only the clocks
      // move. This runs inside the Edit Session's own queue, so it must not
      // re-enter the shared write queue (that self-deadlocks); metadata saves
      // below stay on the shared queue, where the session save never runs.
      const stored = await updateCanvasDocRow(canvasId, doc, "local", STORE_VIEW);
      if (!stored) return null;
      writeEpoch++;
      if (get().current?.id !== canvasId) return stored;
      set((currentState) => ({
        canvases: currentState.canvases.map((canvas) =>
          canvas.id === canvasId
            ? {
                ...canvas,
                updatedAt: stored.updatedAt,
                contentUpdatedAt: stored.contentUpdatedAt,
              }
            : canvas
        ),
        current:
          currentState.current?.id === canvasId
            ? {
                ...currentState.current,
                updatedAt: stored.updatedAt,
                contentUpdatedAt: stored.contentUpdatedAt,
              }
            : currentState.current,
      }));
      get().markSaved(revision);
      return stored;
    } catch (error) {
      if (get().current?.id === canvasId) {
        set({ saveState: "error", editorError: String(error), dirty: true });
      }
      throw error;
    }
  },

  persistCanvas: async (canvasId, doc, revision) => {
    const state = get();
    if (
      state.current?.id !== canvasId ||
      state.docWriteBlocked ||
      state.editorReadOnly ||
      state.docLoadError ||
      state.corruptDocReplacementAllowed
    ) {
      return;
    }
    set({ saveState: "saving", editorError: null });
    try {
      // The write path persists, returns the stored canvas, and emits the
      // Change. A delayed snapshot for another canvas is dropped on arrival.
      const stored = await canvasWriteQueue.enqueue(() =>
        updateCanvasDocRow(canvasId, doc, "local", STORE_VIEW)
      );
      if (!stored) return;
      writeEpoch++;
      if (get().current?.id !== canvasId) return;
      set((currentState) => ({
        canvases: currentState.canvases.map((canvas) =>
          canvas.id === canvasId
            ? {
                ...canvas,
                updatedAt: stored.updatedAt,
                contentUpdatedAt: stored.contentUpdatedAt,
              }
            : canvas
        ),
        current:
          currentState.current?.id === canvasId
            ? {
                ...currentState.current,
                updatedAt: stored.updatedAt,
                contentUpdatedAt: stored.contentUpdatedAt,
              }
            : currentState.current,
      }));
      get().markSaved(revision);
    } catch (error) {
      if (get().current?.id === canvasId) {
        set({ saveState: "error", editorError: String(error), dirty: true });
      }
    }
  },

  persistCurrent: async () => {
    const state = get();
    if (
      !state.current ||
      state.docWriteBlocked ||
      state.editorReadOnly ||
      state.docLoadError ||
      state.corruptDocReplacementAllowed
    ) {
      return;
    }
    await get().persistCanvas(state.current.id, cloneDoc(state.doc), state.revision);
  },

  markSaved: (revision) => {
    const state = get();
    if (state.revision === revision) {
      set({ dirty: false, savedRevision: revision, saveState: "idle" });
    } else {
      set({ savedRevision: Math.max(state.savedRevision, revision), saveState: "idle" });
    }
  },
}));
