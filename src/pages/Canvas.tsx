import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { flushSync } from "react-dom";
import {
  ConnectionMode,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore,
  useStoreApi,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type OnSelectionChangeParams,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ArrowLeft, Network, Redo2, Trash2, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { maibukArt } from "@/assets/ascii/maibuk";
import { toast } from "@/components/ui";
import { Button } from "@/components/ui/Button";
import { CommandPaletteButton } from "@/components/command-palette/CommandPaletteButton";
import { SyncStatusButton } from "@/components/sync/SyncStatusButton";
import { DictationBar } from "@/components/dictation";
import { useNoteStore } from "@/features/notes";
import { useBookStore } from "@/features/books/store";
import { CanvasToolPanel } from "@/features/canvas/CanvasToolPanel";
import { CanvasImageDialog } from "@/features/canvas/CanvasImageDialog";
import { CanvasSnapGuides } from "@/features/canvas/CanvasSnapGuides";
import { clearSnapGuides, useCanvasSnap } from "@/features/canvas/canvasSnap";
import { CanvasReferencePicker } from "@/features/canvas/CanvasReferencePicker";
import { WidgetRiskNotice } from "@/features/canvas/WidgetRiskNotice";
import { WidgetTemplatePicker } from "@/features/canvas/WidgetTemplatePicker";
import { WidgetCodePanel } from "@/features/canvas/WidgetCodePanel";
import { isHtmlDocument, routeCanvasPaste } from "@/features/canvas/canvasPaste";
import { droppedImageNodes, imageMimeFromPath } from "@/features/canvas/canvasDrop";
import { ConnectToDialog } from "@/features/canvas/ConnectToDialog";
import { EdgeInspectorCard } from "@/features/canvas/EdgeInspectorCard";
import { LabelInspectorCard } from "@/features/canvas/LabelInspectorCard";
import { encodeCanvasImage } from "@/features/canvas/encodeCanvasImage";
import { fitCanvasImageSize } from "@/features/canvas/imageEncoding";
import { NodeColorPanel } from "@/features/canvas/NodeColorPanel";
import { NodeConnectButton } from "@/features/canvas/NodeConnectButton";
import { PenSettingsPanel } from "@/features/canvas/PenSettingsPanel";
import { CanvasDrawingLayer } from "@/features/canvas/drawing/CanvasDrawingLayer";
import { DrawingCaptureOverlay } from "@/features/canvas/drawing/DrawingCaptureOverlay";
import { PlacementCaptureOverlay, freeSpotNear } from "@/features/canvas/PlacementCaptureOverlay";
import { nodeTypes } from "@/features/canvas/nodes";
import { fromConnection, toFlowEdges, toFlowNodes } from "@/features/canvas/reactFlowAdapter";
import { WIDGET_DEFAULT_SIZE, WIDGET_NO_PERMISSIONS, widgetTitle } from "@/features/canvas/widget";
import type { WidgetTemplate } from "@/features/canvas/widgetTemplates";
import {
  logCanvasReferencePlaced,
  useResolveCanvasReferences,
  type CanvasReferenceRow,
} from "@/features/canvas/references";
import { canvasWriteQueue, useCanvasStore } from "@/features/canvas/store";
import type { CanvasDoc } from "@/features/canvas/types";
import { useEditSession } from "@/features/edit-session";
import { useSettingsStore } from "@/features/settings/store";
import { useThemeStore } from "@/features/theme";
import { CANVAS_TEXT_NODE_DEFAULT_WIDTH } from "@/constants";
import { isPlacementTool, type CanvasPosition } from "@/features/canvas/types";
import { claimPastedImage } from "@/lib/pasted-image";
import { FONT_FAMILIES } from "@/lib/fonts";
import { IS_TAURI, getFileSystem } from "@/lib/platform";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";
import { useShortcuts } from "@/lib/shortcuts";

const DEFAULT_SESSION_VIEWPORT = { x: 0, y: 0, zoom: 1 };

// The starting font size of a Canvas Label, in Canvas units.
const CANVAS_LABEL_DEFAULT_SIZE = 32;

/** The doc as the Edit Session sees it: content only, viewport neutralized. */
/** Resolved per theme by React Flow's own stylesheet. */
const THEME_MARKER_COLOR = "var(--xy-edge-stroke-default)";

function sessionDocKey(doc: CanvasDoc): string {
  const { viewport: _viewport, ...content } = doc;
  return JSON.stringify(content);
}

function sessionDocFromKey(key: string): CanvasDoc {
  return {
    ...(JSON.parse(key) as Omit<CanvasDoc, "viewport">),
    viewport: DEFAULT_SESSION_VIEWPORT,
  };
}

function hasMeaningfulViewport(doc: CanvasDoc): boolean {
  return doc.viewport.x !== 0 || doc.viewport.y !== 0 || doc.viewport.zoom !== 1;
}

// One faint MAIBUK figlet per "page", tiled in canvas coordinates so it pans
// and zooms with the surface — giving a sense of scale, like graph paper.
const FIGLET_LINES = maibukArt
  .replace(/\r\n/g, "\n")
  .split("\n")
  .filter((line) => line.trim().length > 0);
const FIGLET_COLS = Math.max(...FIGLET_LINES.map((line) => line.length));
const MONO_ASPECT = 0.6; // monospace glyph advance ÷ font size
const CANVAS_PAGE_SIZE = 1200;
/**
 * Enter places only from the surface itself: nothing focused, or a node on the
 * Canvas that is not one of its controls. Everywhere else, the focused control
 * keeps Enter, including the armed tool's button, which places through its click.
 */
function enterCanPlaceFrom(target: EventTarget | null | undefined): boolean {
  if (target === document.body) return true;
  return (
    target instanceof Element &&
    target.closest(".react-flow") !== null &&
    target.closest("button,a,[role='button']") === null
  );
}
const TILE_INSET = 0.1;
const CANVAS_BACKGROUND_TILE_ID = "maibuk-canvas-tile";

export interface CanvasTileGeometry {
  tileWidth: number;
  tileHeight: number;
  pad: number;
  fontSize: number;
}

/** The tile's geometry depends only on the zoom: a single figlet page. */
export function canvasTileGeometry(zoom: number): CanvasTileGeometry {
  const tileWidth = CANVAS_PAGE_SIZE * zoom;
  const pad = tileWidth * TILE_INSET;
  const available = tileWidth - pad * 2;
  const fontSize = available / (FIGLET_COLS * MONO_ASPECT);
  const blockHeight = FIGLET_LINES.length * fontSize;
  // Hug the figlet vertically (even padding all around) so stacked tiles don't
  // leave a tall empty gap the way a square tile would.
  const tileHeight = blockHeight + pad * 2;
  return { tileWidth, tileHeight, pad, fontSize };
}

/** Tiles needed to fill a pane `width`×`height` plus one whole tile each way. */
export function canvasTileGrid(
  width: number,
  height: number,
  tileWidth: number,
  tileHeight: number
): Array<{ x: number; y: number }> {
  const columns = Math.ceil(width / tileWidth) + 1;
  const rows = Math.ceil(height / tileHeight) + 1;
  const tiles: Array<{ x: number; y: number }> = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      tiles.push({ x: column * tileWidth, y: row * tileHeight });
    }
  }
  return tiles;
}

/**
 * Where to stamp the pre-rasterized tile layer for a viewport translation.
 *
 * The offset is the translation modulo one tile, kept in `[-tile, 0)` so a
 * negative translation stays positive (JavaScript's `%` is signed). Because
 * the tiles repeat every tile, an offset congruent to the translation modulo
 * the tile pins them to canvas space without moving the layer to the right or
 * below its origin, so a layer sized one tile larger than the pane always
 * covers it.
 */
export function canvasBackgroundOffset(translate: number, tile: number): number {
  return (((translate % tile) + tile) % tile) - tile;
}

export function CanvasBackground() {
  // React re-renders only when the zoom changes: a pan must not touch the SVG.
  // The tile geometry depends on the zoom alone, and the translation is written
  // straight to the DOM. The pane size only changes on a resize.
  const zoom = useStore((state) => state.transform[2]);
  const paneWidth = useStore((state) => state.width);
  const paneHeight = useStore((state) => state.height);
  const { tileWidth, tileHeight, pad, fontSize } = useMemo(() => canvasTileGeometry(zoom), [zoom]);
  const tiles = useMemo(
    () => canvasTileGrid(paneWidth, paneHeight, tileWidth, tileHeight),
    [paneHeight, paneWidth, tileHeight, tileWidth]
  );
  const layerRef = useRef<HTMLDivElement>(null);
  const storeApi = useStoreApi();

  // A pan writes a CSS transform to the layer so the compositor moves the
  // cached raster. Rasterizing the figlet once per zoom and moving it is what
  // keeps every pan frame inside the refresh interval on WebKit.
  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const apply = (transform: readonly [number, number, number]) => {
      layer.style.transform = `translate3d(${canvasBackgroundOffset(
        transform[0],
        tileWidth
      )}px, ${canvasBackgroundOffset(transform[1], tileHeight)}px, 0)`;
    };
    apply(storeApi.getState().transform);
    return storeApi.subscribe((state, previous) => {
      if (state.transform === previous.transform) return;
      apply(state.transform);
    });
  }, [storeApi, tileHeight, tileWidth]);

  return (
    // The wrapper (not the `<svg>`, which WebKit does not promote) is the
    // composited layer: `will-change` and `contain` keep a pane repaint from
    // re-rasterizing the figlet text inside it.
    <div
      ref={layerRef}
      aria-hidden="true"
      className="react-flow__background text-foreground"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        // One tile larger on each axis so the pan offset, which shifts the
        // layer up to a whole tile, never exposes an uncovered edge.
        width: `calc(100% + ${tileWidth}px)`,
        height: `calc(100% + ${tileHeight}px)`,
        backgroundColor: "transparent",
        opacity: 0.02,
        willChange: "transform",
        contain: "layout paint",
      }}
    >
      <svg aria-hidden="true" width="100%" height="100%" style={{ display: "block" }}>
        {/* Explicit tiles instead of an SVG `<pattern>`: WebKit re-evaluates a
            pattern fill on every paint, so a pan re-rasterized the whole
            watermark, while plain text rasterizes once into the layer. */}
        <defs>
          <text
            id={CANVAS_BACKGROUND_TILE_ID}
            x={pad}
            y={pad}
            fill="currentColor"
            xmlSpace="preserve"
            dominantBaseline="hanging"
            style={{
              fontFamily: "ui-monospace, SFMono-Regular, monospace",
              fontSize,
              whiteSpace: "pre",
            }}
          >
            {FIGLET_LINES.map((line, index) => (
              <tspan key={`figlet-line-${index}`} x={pad} dy={index === 0 ? 0 : fontSize}>
                {line}
              </tspan>
            ))}
          </text>
        </defs>
        {tiles.map((tile) => (
          <use
            key={`${tile.x}:${tile.y}`}
            href={`#${CANVAS_BACKGROUND_TILE_ID}`}
            x={tile.x}
            y={tile.y}
          />
        ))}
      </svg>
    </div>
  );
}

function CanvasEditor() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { canvasId = "" } = useParams();
  const reactFlow = useReactFlow();
  const surfaceRef = useRef<HTMLDivElement>(null);
  // The last pointer position over the surface, in screen coordinates: a paste
  // lands there, and at the viewport center when the pointer is elsewhere.
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const current = useCanvasStore((state) => state.current);
  const doc = useCanvasStore((state) => state.doc);
  const storeLoadState = useCanvasStore((state) => state.loadState);
  // Moving to another Canvas, the store holds the one being left until its
  // Flush settles and this one's load starts: it is not this Canvas's content.
  const loadState = current && current.id !== canvasId ? "loading" : storeLoadState;
  const docLoadError = useCanvasStore((state) => state.docLoadError);
  const editorReadOnly = useCanvasStore((state) => state.editorReadOnly);
  const dirty = useCanvasStore((state) => state.dirty);
  const revision = useCanvasStore((state) => state.revision);
  const externalDocNonce = useCanvasStore((state) => state.externalDocNonce);
  const past = useCanvasStore((state) => state.past);
  const future = useCanvasStore((state) => state.future);
  const selectedNodeId = useCanvasStore((state) => state.selectedNodeId);
  const selectedEdgeId = useCanvasStore((state) => state.selectedEdgeId);
  const edgeColorPreview = useCanvasStore((state) => state.edgeColorPreview);
  const previewEdgeColor = useCanvasStore((state) => state.previewEdgeColor);
  const toolMode = useCanvasStore((state) => state.toolMode);
  const setToolMode = useCanvasStore((state) => state.setToolMode);
  const openImageDialog = useCanvasStore((state) => state.openImageDialog);
  const interactivityLocked = useCanvasStore((state) => state.interactivityLocked);
  const toggleInteractivityLocked = useCanvasStore((state) => state.toggleInteractivityLocked);
  const loadCanvas = useCanvasStore((state) => state.loadCanvas);
  const closeCanvas = useCanvasStore((state) => state.closeCanvas);
  const replaceCorruptDocWithDefault = useCanvasStore(
    (state) => state.replaceCorruptDocWithDefault
  );
  const addNode = useCanvasStore((state) => state.addNode);
  const addNodes = useCanvasStore((state) => state.addNodes);
  const placeTextBox = useCanvasStore((state) => state.placeTextBox);
  const placeLabel = useCanvasStore((state) => state.placeLabel);
  const addEdge = useCanvasStore((state) => state.addEdge);
  const updateEdge = useCanvasStore((state) => state.updateEdge);
  const updateLabel = useCanvasStore((state) => state.updateLabel);
  const moveNodeLive = useCanvasStore((state) => state.moveNodeLive);
  const beginLiveChange = useCanvasStore((state) => state.beginLiveChange);
  const endLiveChange = useCanvasStore((state) => state.endLiveChange);
  const { snapMove } = useCanvasSnap();
  const selectNode = useCanvasStore((state) => state.selectNode);
  const selectEdge = useCanvasStore((state) => state.selectEdge);
  const beginNodeEdit = useCanvasStore((state) => state.beginNodeEdit);
  const clearSelection = useCanvasStore((state) => state.clearSelection);
  const deleteSelection = useCanvasStore((state) => state.deleteSelection);
  const setViewport = useCanvasStore((state) => state.setViewport);
  const undo = useCanvasStore((state) => state.undo);
  const redo = useCanvasStore((state) => state.redo);
  const renameCanvas = useCanvasStore((state) => state.renameCanvas);
  // A Text Box's Link dialog offers Notes, Canvas References or not.
  const loadNotes = useNoteStore((state) => state.loadNotes);
  const loadBooks = useBookStore((state) => state.loadBooks);
  const theme = useThemeStore((state) => state.theme);
  const widgetRiskNoticeDismissed = useSettingsStore((state) => state.widgetRiskNoticeDismissed);
  const [referencePickerOpen, setReferencePickerOpen] = useState(false);
  const [widgetPickerOpen, setWidgetPickerOpen] = useState(false);
  const [widgetRiskOpen, setWidgetRiskOpen] = useState(false);
  // Where the Canvas Reference lands once the picker opened for that spot has a choice.
  const referencePlacementRef = useRef<CanvasPosition | null>(null);
  // Same for a Widget: the chosen template lands where the tool was placed.
  const widgetPlacementRef = useRef<CanvasPosition | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [edgeLabelDraft, setEdgeLabelDraft] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [viewportMoving, setViewportMoving] = useState(false);
  // A node drag also stops Widget frames taking the pointer: a pointer that
  // runs ahead of the card (a snap hold, a slow frame) onto a Live frame would
  // stop reaching the drag, and the card would freeze until it left the frame.
  const [nodeDragging, setNodeDragging] = useState(false);

  // What each Canvas Reference shows comes from its source, asked on open and
  // again whenever the source says it changed: the answers stay in memory.
  useResolveCanvasReferences(doc.nodes);

  // The Edit Session owns doc saving: content commits flow in through the
  // revision below and are saved once the author pauses; leaving the page or a
  // sync Flushes through the pending-edits registration. Viewport moves never
  // reach the session (they share no key with content).
  //
  // The session's content prop must stay pinned per session: the hook forwards
  // every prop change as outside content, while the store doc is the editing
  // buffer and changes on each commit. So the prop is captured once per
  // session, local commits enter through update() below, and a remote Change
  // starts a fresh session already holding the pulled doc. Nothing here
  // stringifies the doc per render: canvases can be several MB.
  const sessionKey = `${canvasId}:${loadState === "ready" ? "ready" : "loading"}:${externalDocNonce}`;
  const sessionInitialRef = useRef<{ key: string; doc: CanvasDoc } | null>(null);
  if (sessionInitialRef.current?.key !== sessionKey) {
    sessionInitialRef.current = { key: sessionKey, doc: sessionDocFromKey(sessionDocKey(doc)) };
  }

  const saveSessionDoc = useCallback(
    async (content: CanvasDoc) => {
      const stored = await useCanvasStore.getState().saveDoc(content);
      // saveDoc refuses while read-only, write-blocked, recovering, or when
      // the canvas closed mid-save: keep the session content as-is instead of
      // failing the save.
      if (!stored || stored.id !== canvasId) return content;
      return content;
    },
    [canvasId]
  );

  const { sessionRef, status: saveStatus } = useEditSession({
    sessionKey,
    content: sessionInitialRef.current.doc,
    save: saveSessionDoc,
    queue: canvasWriteQueue,
  });

  // The revision the session already holds: a fresh session starts holding
  // the current revision, so the pulled or just-loaded doc is never re-saved
  // as a local edit.
  const sentRevisionRef = useRef<number | null>(null);
  useEffect(() => {
    sentRevisionRef.current = useCanvasStore.getState().revision;
  }, [sessionKey]);

  // Local content commits (only content edits bump the revision) enter the
  // session as the author's own typing.
  useEffect(() => {
    if (sentRevisionRef.current === revision) return;
    sentRevisionRef.current = revision;
    sessionRef.current?.update(sessionDocFromKey(sessionDocKey(useCanvasStore.getState().doc)));
  }, [revision, sessionRef]);

  // The Flush of the Canvas being left. The editor is not remounted between
  // Canvases, and the save writes to the store's open Canvas, so the next
  // Canvas loads only once that save has landed.
  const leavingRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let left = false;
    // A failed Flush stays registered for the next one; the load goes ahead.
    const load = () => {
      if (!left) void loadCanvas(canvasId);
    };
    void leavingRef.current.then(load, load);
    void loadNotes();
    void loadBooks();
    return () => {
      left = true;
      // Leaving always Flushes: unsaved content lands before the editor
      // closes. The session stays registered until its save settles, so a
      // close whose save failed is retried by the next Flush.
      const session = sessionRef.current;
      if (session && useCanvasStore.getState().current?.id === canvasId) {
        leavingRef.current = session.flush().finally(() => {
          if (useCanvasStore.getState().current?.id === canvasId) closeCanvas();
        });
      } else {
        closeCanvas();
      }
    };
  }, [canvasId, closeCanvas, loadBooks, loadCanvas, loadNotes, sessionRef]);

  useEffect(() => {
    setTitleDraft(current?.title ?? "");
  }, [current?.id, current?.title]);

  // A Canvas Reference that opened this Canvas hands back where to return. It
  // is read from this visit's navigation state, so it lives exactly as long as
  // the visit (Back/Forward included); the focusCardId replace below never
  // comes with a return target.
  const returnState = location.state as { returnTo?: string; returnLabel?: string } | null;
  const activeReturnTarget = returnState?.returnTo
    ? { to: returnState.returnTo, label: returnState.returnLabel ?? "" }
    : null;
  const backToGallery = useCallback(() => {
    navigate(activeReturnTarget?.to ?? "/canvas");
  }, [activeReturnTarget?.to, navigate]);
  const backLabel = activeReturnTarget
    ? t("nav.backTo", { title: activeReturnTarget.label || t("canvas.untitled") })
    : t("canvas.backToCanvasGallery");

  // A Library Search text row opened this canvas on its card: select the card
  // and center the viewport on it. The history entry is replaced, so
  // Back/Forward opens the canvas plainly; a card gone since the index row
  // still opens the canvas, with nothing selected.
  useEffect(() => {
    if (loadState !== "ready") return;
    const focusCardId = (location.state as { focusCardId?: string } | null)?.focusCardId;
    if (!focusCardId) return;
    navigate(location.pathname, { replace: true, state: null });
    const node = doc.nodes.find((candidate) => candidate.id === focusCardId);
    if (!node) return;
    selectNode(focusCardId);
    const measured = reactFlow.getNode(focusCardId)?.measured;
    const fallbackWidth = node.kind === "text" ? (node.width ?? CANVAS_TEXT_NODE_DEFAULT_WIDTH) : 0;
    const width = measured?.width ?? fallbackWidth;
    const height = measured?.height ?? 0;
    reactFlow.setCenter(node.position.x + width / 2, node.position.y + height / 2, {
      zoom: reactFlow.getZoom(),
      duration: 0,
    });
  }, [loadState, location.state, location.pathname, doc.nodes, navigate, reactFlow, selectNode]);

  const selectedEdge = doc.edges.find((edge) => edge.id === selectedEdgeId) ?? null;
  const selectedNode = doc.nodes.find((node) => node.id === selectedNodeId) ?? null;

  useEffect(() => {
    setEdgeLabelDraft(selectedEdge?.label ?? "");
  }, [selectedEdge?.id, selectedEdge?.label]);

  const flowNodes = useMemo(
    () =>
      toFlowNodes(doc.nodes, {
        selectedNodeId,
        canvasId,
        canvasTitle: current?.title ?? "",
        edges: doc.edges,
        widgetAriaLabel: (node) => {
          const name = widgetTitle(node.html) || t("canvas.widget");
          return node.live ? t("canvas.widgetLive", { name }) : name;
        },
      }),
    [canvasId, current?.title, doc.nodes, doc.edges, selectedNodeId, t]
  );
  const flowEdges = useMemo(
    () => toFlowEdges(doc.edges, { selectedEdgeId, colorPreview: edgeColorPreview }),
    [doc.edges, selectedEdgeId, edgeColorPreview]
  );

  const viewportCenter = useCallback(() => {
    const bounds = surfaceRef.current?.getBoundingClientRect();
    if (!bounds) return { x: 0, y: 0 };
    return reactFlow.screenToFlowPosition({
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
    });
  }, [reactFlow]);

  // A paste over the Canvas that brings an image places a Canvas Image at the
  // pointer, or at the viewport center; a full HTML document becomes a Widget
  // there. Everything else on the clipboard is left to its own handler, and a
  // Text Box being edited keeps its inline paste.
  useEffect(() => {
    if (loadState !== "ready" || editorReadOnly) return;
    // An encode that finishes after this Canvas closed (or turned read-only)
    // places nothing.
    let active = true;
    const handlePaste = (event: ClipboardEvent) => {
      const state = useCanvasStore.getState();
      const pointer = pointerRef.current;
      const position = routeCanvasPaste({
        target: event.target,
        focused: document.activeElement,
        surface: surfaceRef.current,
        editingNodeId: state.editingNodeId,
        readOnly: state.editorReadOnly,
        pointer: pointer ? reactFlow.screenToFlowPosition(pointer) : null,
        center: viewportCenter(),
      });
      if (!position) return;
      const text = event.clipboardData?.getData("text/plain");
      if (text && isHtmlDocument(text)) {
        event.preventDefault();
        const id = crypto.randomUUID();
        addNode({
          id,
          kind: "widget",
          position,
          html: text,
          ...WIDGET_DEFAULT_SIZE,
          live: false,
          permissions: { ...WIDGET_NO_PERMISSIONS },
          storage: {},
        });
        selectNode(id);
        if (!useSettingsStore.getState().widgetRiskNoticeDismissed) setWidgetRiskOpen(true);
        return;
      }
      const pasted = claimPastedImage(event, { capture: true });
      if (!pasted) return;
      void (async () => {
        const source = await pasted;
        if (!source) return;
        const encoded = await encodeCanvasImage(source);
        if (!active) return;
        const id = crypto.randomUUID();
        // One addNode is one history step, so a single Undo takes it back.
        addNode({
          id,
          kind: "image",
          src: encoded.src,
          ...fitCanvasImageSize(encoded.width, encoded.height),
          position,
          fileName: (source instanceof File && source.name) || undefined,
        });
        selectNode(id);
      })().catch(() => {
        // Any failure (an undecodable image, a copied file too large or gone)
        // means this device can't use the image; nothing is placed.
        if (active) toast.error(t("canvas.imageUnsupported"));
      });
    };
    // Capture phase: the decision is made before any editor sees the event. On
    // WebKitGTK ProseMirror's capturePaste moves focus while the paste is still
    // dispatching, so the Text Box blurs and stops editing before the event
    // would bubble here, and the paste would look like one onto the Canvas.
    document.addEventListener("paste", handlePaste, true);
    return () => {
      active = false;
      document.removeEventListener("paste", handlePaste, true);
    };
  }, [addNode, editorReadOnly, loadState, reactFlow, selectNode, t, viewportCenter]);

  // Files dropped onto the Canvas become Canvas Images at the drop point. On the
  // web the drop is captured before a Text Box's editor can inline the file; on
  // Tauri the webview reports the drop itself, with paths this side reads.
  useEffect(() => {
    if (loadState !== "ready" || editorReadOnly) return;
    // A drop that finishes after this Canvas closed (or turned read-only)
    // places nothing.
    let active = true;
    const place = async (files: File[], position: CanvasPosition, unreadable = 0) => {
      const { nodes, skipped } = await droppedImageNodes(files, position);
      if (!active) return;
      if (nodes.length > 0) {
        // One addNodes is one history step, so a single Undo takes the drop back.
        addNodes(nodes);
        selectNode(nodes[nodes.length - 1].id);
      }
      const refused = skipped + unreadable;
      if (refused > 0) toast.error(t("canvas.dropSkipped", { count: refused }));
    };

    if (!IS_TAURI) {
      const onSurface = (event: DragEvent) => {
        const target = event.target;
        return (
          target instanceof Node &&
          surfaceRef.current?.contains(target) === true &&
          event.dataTransfer?.types.includes("Files") === true
        );
      };
      const handleDragOver = (event: DragEvent) => {
        if (!onSurface(event)) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      };
      // Capture phase: the drop is claimed before a Text Box's editor inlines
      // the file into its own content.
      const handleDrop = (event: DragEvent) => {
        if (!onSurface(event)) return;
        event.preventDefault();
        event.stopPropagation();
        const dataTransfer = event.dataTransfer;
        if (!dataTransfer) return;
        void place(
          Array.from(dataTransfer.files),
          reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
        );
      };
      document.addEventListener("dragover", handleDragOver, true);
      document.addEventListener("drop", handleDrop, true);
      return () => {
        active = false;
        document.removeEventListener("dragover", handleDragOver, true);
        document.removeEventListener("drop", handleDrop, true);
      };
    }

    // The Tauri OS drop never reaches the DOM, so the webview reports it and the
    // paths are read into Files here. A path that fails to read counts skipped.
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      let dispose: (() => void) | undefined;
      try {
        const { getCurrentWebview } = await import("@tauri-apps/api/webview");
        dispose = await getCurrentWebview().onDragDropEvent((event) => {
          const payload = event.payload;
          if (payload.type !== "drop") return;
          const bounds = surfaceRef.current?.getBoundingClientRect();
          if (!bounds) return;
          const dpr = window.devicePixelRatio || 1;
          const point = { x: payload.position.x / dpr, y: payload.position.y / dpr };
          if (
            point.x < bounds.left ||
            point.x > bounds.right ||
            point.y < bounds.top ||
            point.y > bounds.bottom
          ) {
            return;
          }
          void (async () => {
            const files: File[] = [];
            let unreadable = 0;
            const fileSystem = await getFileSystem();
            for (const path of payload.paths) {
              // A path that names no image is skipped unread: it could be any size.
              const type = imageMimeFromPath(path);
              if (!type.startsWith("image/")) {
                unreadable += 1;
                continue;
              }
              const name = path.split(/[\\/]/).pop() ?? path;
              try {
                const bytes = await fileSystem.readFile(path);
                files.push(new File([bytes as BlobPart], name, { type }));
              } catch {
                unreadable += 1;
              }
            }
            await place(files, reactFlow.screenToFlowPosition(point), unreadable);
          })();
        });
      } catch {
        return;
      }
      if (cancelled) dispose();
      else unlisten = dispose;
    })();

    return () => {
      active = false;
      cancelled = true;
      unlisten?.();
    };
  }, [addNodes, editorReadOnly, loadState, reactFlow, selectNode, t]);

  const placeTextBoxAt = (position: CanvasPosition, width?: number) => {
    // The store lives outside React's event system (the T shortcut is a native
    // listener), so without a synchronous flush the node's editor mounts after
    // the key event returns. In WebKit the next keystroke then arrives first and
    // hits the canvas instead of the text. flushSync commits, and the editor's
    // layout effect focuses, before the shortcut handler returns.
    flushSync(() => {
      // The new node opens straight into its editor, so the letters that follow
      // the shortcut type text instead of switching tools.
      placeTextBox({
        id: crypto.randomUUID(),
        kind: "text",
        html: "<p></p>",
        position,
        ...(width === undefined ? {} : { width }),
      });
    });
  };

  const placeLabelAt = (position: CanvasPosition) => {
    // Same as a Text Box: the store is outside React's event system, so the
    // keyboard's next keystroke must reach the Label's editor, not the Canvas.
    flushSync(() => {
      placeLabel({
        id: crypto.randomUUID(),
        kind: "label",
        text: "",
        font: useCanvasStore.getState().lastLabelFont ?? FONT_FAMILIES[0],
        size: CANVAS_LABEL_DEFAULT_SIZE,
        weight: "normal",
        align: "left",
        sizing: "auto",
        width: 1,
        bend: 0,
        rotation: 0,
        position,
      });
    });
  };

  const handlePlace = (position: CanvasPosition, width?: number) => {
    if (useCanvasStore.getState().toolMode === "textBox") {
      placeTextBoxAt(position, width);
      return;
    }
    if (useCanvasStore.getState().toolMode === "label") {
      placeLabelAt(position);
      return;
    }
    if (useCanvasStore.getState().toolMode === "image") {
      setToolMode("select");
      openImageDialog({ kind: "place", position });
      return;
    }
    if (useCanvasStore.getState().toolMode === "widget") {
      widgetPlacementRef.current = position;
      setToolMode("select");
      setWidgetPickerOpen(true);
      return;
    }
    // Every way out of the picker ends in Select, so the tool can end here.
    referencePlacementRef.current = position;
    setToolMode("select");
    setReferencePickerOpen(true);
  };

  const placeAtViewportCenter = () =>
    handlePlace(freeSpotNear(viewportCenter(), useCanvasStore.getState().doc.nodes));

  const closeReferencePicker = useCallback(() => {
    referencePlacementRef.current = null;
    setReferencePickerOpen(false);
  }, []);

  const closeWidgetPicker = useCallback(() => {
    widgetPlacementRef.current = null;
    setWidgetPickerOpen(false);
  }, []);

  const handleWidgetTemplatePick = useCallback(
    (template: WidgetTemplate) => {
      const id = crypto.randomUUID();
      addNode({
        id,
        kind: "widget",
        position: widgetPlacementRef.current ?? viewportCenter(),
        html: template.html,
        width: template.width,
        height: template.height,
        live: template.live,
        permissions: { ...WIDGET_NO_PERMISSIONS },
        storage: {},
      });
      selectNode(id);
      if (!widgetRiskNoticeDismissed) setWidgetRiskOpen(true);
      closeWidgetPicker();
    },
    [addNode, closeWidgetPicker, selectNode, viewportCenter, widgetRiskNoticeDismissed]
  );

  const handleSurfaceDoubleClick = (event: ReactMouseEvent) => {
    if (toolMode !== "select" || interactivityLocked || editorReadOnly) return;
    if (!(event.target as Element).classList?.contains("react-flow__pane")) return;
    placeTextBoxAt(reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  };

  // A Canvas can turn read-only while a tool is armed (a failed write, say).
  useEffect(() => {
    if (editorReadOnly && isPlacementTool(toolMode)) setToolMode("select");
  }, [editorReadOnly, setToolMode, toolMode]);

  const handleAddReference = useCallback(
    (sourceId: string, row: CanvasReferenceRow) => {
      const id = crypto.randomUUID();
      addNode({
        id,
        kind: "reference",
        source: sourceId,
        targetId: row.id,
        label: row.title,
        position: referencePlacementRef.current ?? viewportCenter(),
      });
      selectNode(id);
      logCanvasReferencePlaced(sourceId);
      closeReferencePicker();
    },
    [addNode, closeReferencePicker, selectNode, viewportCenter]
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      const edge = fromConnection(connection);
      if (edge) addEdge(edge);
    },
    [addEdge]
  );

  const handleConnectStart = useCallback(() => setConnecting(true), []);
  const handleConnectEnd = useCallback(() => setConnecting(false), []);

  const handleNodeChanges = useCallback(
    (changes: NodeChange[]) => {
      for (const change of changes) {
        if (change.type === "select") {
          // React Flow reports keyboard selection (Space on a focused node) as
          // a select change, not a click. The store is the selection source of
          // truth, so mirror it here the way a click already does.
          if (change.selected) selectNode(change.id);
          else if (useCanvasStore.getState().selectedNodeId === change.id) clearSelection();
          continue;
        }
        if (change.type === "position" && change.position) {
          // A keyboard nudge arrives as one position change without a drag
          // around it (pointer drags open one through beginLiveChange). Record
          // it as a single history step so arrow keys move and persist, too.
          if (!useCanvasStore.getState().liveBaseDoc) {
            beginLiveChange();
            const from = useCanvasStore
              .getState()
              .doc.nodes.find((n) => n.id === change.id)?.position;
            moveNodeLive(change.id, snapMove(change.id, change.position, from));
            endLiveChange();
            continue;
          }
          moveNodeLive(change.id, snapMove(change.id, change.position));
        }
      }
    },
    [beginLiveChange, clearSelection, endLiveChange, moveNodeLive, selectNode, snapMove]
  );

  const handleNodeDragStart = useCallback(() => {
    setNodeDragging(true);
    beginLiveChange();
  }, [beginLiveChange]);

  const handleNodeDragStop = useCallback(() => {
    setNodeDragging(false);
    clearSnapGuides();
    endLiveChange();
  }, [endLiveChange]);

  const handleNodeClick = useCallback(
    (_event: ReactMouseEvent, node: Node) => {
      if (interactivityLocked) return;
      selectNode(node.id);
    },
    [interactivityLocked, selectNode]
  );

  const handleEdgeClick = useCallback(
    (event: ReactMouseEvent<Element>, edge: Edge) => {
      if (interactivityLocked) return;
      event.stopPropagation();
      selectEdge(edge.id);
    },
    [interactivityLocked, selectEdge]
  );

  const handlePaneClick = useCallback(() => {
    if (interactivityLocked) return;
    clearSelection();
  }, [interactivityLocked, clearSelection]);

  const handleSelectionChange = useCallback(
    ({ nodes }: OnSelectionChangeParams) => {
      if (interactivityLocked) return;
      if (nodes[0]) selectNode(nodes[0].id);
    },
    [interactivityLocked, selectNode]
  );

  const handleMoveStart = useCallback(() => setViewportMoving(true), []);

  const handleMoveEnd = useCallback(
    (_event: MouseEvent | TouchEvent | null, viewport: Viewport) => {
      setViewportMoving(false);
      setViewport(viewport);
    },
    [setViewport]
  );

  const handleEdgeChanges = useCallback(
    (changes: EdgeChange[]) => {
      for (const change of changes) {
        if (change.type === "select") {
          // Same as a node: keyboard selection on an edge must reach the store.
          if (change.selected) selectEdge(change.id);
          else if (useCanvasStore.getState().selectedEdgeId === change.id) clearSelection();
        }
      }
    },
    [clearSelection, selectEdge]
  );

  useShortcuts(
    [
      { id: "common.undo", onTrigger: undo },
      { id: "common.redo", onTrigger: redo },
      { id: "common.delete", onTrigger: deleteSelection },
      {
        id: "canvas.clearSelection",
        onTrigger: () => {
          // An armed tool takes Escape first: it cancels and leaves the selection.
          if (isPlacementTool(useCanvasStore.getState().toolMode)) setToolMode("select");
          else clearSelection();
        },
      },
      { id: "canvas.backToGallery", onTrigger: backToGallery },
      { id: "canvas.toolSelect", onTrigger: () => setToolMode("select") },
      { id: "canvas.toolPen", onTrigger: () => setToolMode("pen") },
      { id: "canvas.toolEraser", onTrigger: () => setToolMode("eraser") },
      { id: "canvas.addTextNode", onTrigger: () => setToolMode("textBox") },
      { id: "canvas.addLabel", onTrigger: () => setToolMode("label") },
      { id: "canvas.addReference", onTrigger: () => setToolMode("reference") },
      { id: "canvas.addImage", onTrigger: () => setToolMode("image") },
      { id: "canvas.addWidget", onTrigger: () => setToolMode("widget") },
      {
        id: "canvas.placeArmedTool",
        enabled: isPlacementTool(toolMode),
        // Enter keeps its own meaning on a focused control: the armed tool's
        // button places through its click, and any other control just activates.
        preventDefault: false,
        onTrigger: (event) => {
          if (!enterCanPlaceFrom(event?.target)) return;
          event?.preventDefault();
          placeAtViewportCenter();
        },
      },
      {
        id: "canvas.editTextNode",
        onTrigger: () => {
          const active = document.activeElement;
          const nodeElement =
            active instanceof HTMLElement
              ? active.closest<HTMLElement>(".react-flow__node-text")
              : null;
          const nodeId = nodeElement?.dataset.id;
          // Same reason as adding a node: flush so the editor mounts and takes
          // focus before this native key handler returns.
          if (nodeId) flushSync(() => beginNodeEdit(nodeId));
        },
      },
      {
        id: "common.zoomIn",
        onTrigger: () => reactFlow.zoomIn(),
      },
      { id: "common.zoomOut", onTrigger: () => reactFlow.zoomOut() },
      { id: "canvas.fitView", onTrigger: () => reactFlow.fitView() },
      { id: "canvas.lock", onTrigger: toggleInteractivityLocked },
    ],
    { enabled: loadState === "ready" && !editorReadOnly }
  );

  if (loadState === "loading" || loadState === "idle") {
    return <div className="flex h-full items-center justify-center">{t("canvas.loading")}</div>;
  }

  if (loadState === "missing") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <p>{t("canvas.missingCanvas")}</p>
        <Button onClick={backToGallery}>{backLabel}</Button>
      </div>
    );
  }

  if (docLoadError) {
    // A canvas synced from a newer Maibuk is read-only here: offering the
    // corrupt-doc replacement would overwrite another device's work and then
    // push it. It stays viewable until this device upgrades.
    const isNewerFormat = docLoadError.code === "unsupported-version";
    return (
      <div className="flex h-full items-center justify-center bg-background p-6">
        <div className="max-w-lg rounded-lg border border-border bg-card p-6 text-center shadow-sm">
          <Network className="mx-auto mb-4 size-10 text-destructive" aria-hidden="true" />
          <h1 className="text-xl font-semibold">
            {t(isNewerFormat ? "canvas.newerCanvasTitle" : "canvas.corruptDocTitle")}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t(isNewerFormat ? "canvas.newerCanvasDescription" : "canvas.corruptDocDescription")}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button variant="secondary" onClick={backToGallery}>
              {backLabel}
            </Button>
            {!isNewerFormat && (
              <Button variant="destructive" onClick={() => void replaceCorruptDocWithDefault()}>
                {t("canvas.replaceWithEmptyCanvas")}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const saveLabel =
    saveStatus === "saving"
      ? t("canvas.saving")
      : saveStatus === "error"
        ? t("canvas.saveError")
        : dirty || sessionRef.current?.hasUnsavedChanges()
          ? t("canvas.unsaved")
          : t("canvas.saved");

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <h1 data-route-heading className="sr-only">
        {current?.title || t("canvas.untitled")}
      </h1>
      <header className="z-10 flex flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2">
        <Button variant="ghost" size="sm" onClick={backToGallery}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          {backLabel}
        </Button>
        <input
          aria-label={t("canvas.renameCanvas")}
          className="min-w-32 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 font-semibold outline-none focus:border-primary"
          value={titleDraft}
          placeholder={t("canvas.untitled")}
          onChange={(event) => setTitleDraft(event.target.value)}
          onBlur={() =>
            current && titleDraft !== current.title && void renameCanvas(current.id, titleDraft)
          }
          onKeyDown={(event) => {
            if (event.key === "Enter" && !isIgnoredKeyEvent(event.nativeEvent))
              event.currentTarget.blur();
            if (event.key === "Escape") {
              setTitleDraft(current?.title ?? "");
              event.currentTarget.blur();
            }
          }}
        />
        <span className="ml-auto min-w-28 text-right text-xs text-muted-foreground" role="status">
          {saveLabel}
        </span>
        <Button
          variant="ghost"
          size="sm"
          disabled={past.length === 0}
          onClick={undo}
          aria-label={t("canvas.undo")}
        >
          <Undo2 className="size-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={future.length === 0}
          onClick={redo}
          aria-label={t("canvas.redo")}
        >
          <Redo2 className="size-4" aria-hidden="true" />
        </Button>
        <SyncStatusButton defaultScope="canvases" />
        <Button
          variant="ghost"
          size="sm"
          disabled={!selectedNodeId && !selectedEdgeId}
          onClick={deleteSelection}
          aria-label={t("canvas.deleteSelection")}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-row">
        <main
          ref={surfaceRef}
          className="relative min-h-0 flex-1 overflow-hidden"
          data-canvas-moving={viewportMoving || nodeDragging ? "" : undefined}
          data-tutorial="canvas.surface"
          onPointerMove={(event) => {
            pointerRef.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerLeave={() => {
            pointerRef.current = null;
          }}
        >
          <ReactFlow
            // Arrows move the focused node (ADR 0025: the Canvas surface owns them).
            data-owns-arrows=""
            colorMode={theme}
            // React Flow writes an unset arrowhead color inline as #b1b1b7, which
            // beats the theme CSS; a variable keeps it on the theme's line color.
            defaultMarkerColor={THEME_MARKER_COLOR}
            className={connecting ? "canvas-connecting" : undefined}
            style={{ backgroundColor: "transparent" }}
            nodes={flowNodes as Node[]}
            edges={flowEdges as Edge[]}
            nodeTypes={nodeTypes}
            connectionMode={ConnectionMode.Loose}
            onNodesChange={handleNodeChanges}
            onEdgesChange={handleEdgeChanges}
            onSelectionChange={handleSelectionChange}
            onNodeClick={handleNodeClick}
            onEdgeClick={handleEdgeClick}
            onPaneClick={handlePaneClick}
            onConnect={handleConnect}
            onConnectStart={handleConnectStart}
            onConnectEnd={handleConnectEnd}
            onNodeDragStart={handleNodeDragStart}
            onNodeDragStop={handleNodeDragStop}
            onMoveStart={handleMoveStart}
            onMoveEnd={handleMoveEnd}
            deleteKeyCode={null}
            panOnDrag={!interactivityLocked && toolMode === "select"}
            nodesDraggable={!interactivityLocked && toolMode === "select"}
            elementsSelectable={!interactivityLocked && toolMode === "select"}
            zoomOnScroll={!interactivityLocked}
            zoomOnPinch={!interactivityLocked}
            // A double click on the empty Canvas creates a Text Box instead.
            zoomOnDoubleClick={false}
            onDoubleClick={handleSurfaceDoubleClick}
            defaultViewport={doc.viewport}
            fitView={!hasMeaningfulViewport(doc) && doc.nodes.length > 0}
          >
            <CanvasBackground />
            <CanvasDrawingLayer />
            <CanvasSnapGuides />
          </ReactFlow>
          <DrawingCaptureOverlay surfaceRef={surfaceRef} />
          <PlacementCaptureOverlay surfaceRef={surfaceRef} onPlace={handlePlace} />
          {/* An editing Text Box's Find bar: at the top of the viewport, outside
              the zoom transform, and clear of the tool column on the right. */}
          <div
            data-canvas-find-slot
            className="pointer-events-none absolute top-0 right-16 left-0 z-30 *:pointer-events-auto"
          />
          {/* Right-side column bounded by the canvas edges. The Dictation Bar docks
              at its bottom, so no card sits under it. The tool stack scrolls in
              short heights, down to two tools' room; a card taller than what is
              left scrolls in its own slot, so it stays inside the window. */}
          <div className="absolute inset-y-4 right-4 z-20 flex flex-col items-end">
            <div className="min-h-24 flex-1 overflow-y-auto">
              <div className="flex flex-col items-end gap-2">
                <CanvasToolPanel
                  onPlaceAtCenter={placeAtViewportCenter}
                  onZoomIn={() => reactFlow.zoomIn()}
                  onZoomOut={() => reactFlow.zoomOut()}
                  onFitView={() => reactFlow.fitView()}
                  trailing={<CommandPaletteButton variant="toolColumn" />}
                />
                {toolMode === "pen" && <PenSettingsPanel />}
                {selectedNode && !interactivityLocked && !editorReadOnly && <NodeConnectButton />}
                {selectedNode?.kind === "text" && <NodeColorPanel />}
              </div>
            </div>
            {selectedEdge && (
              <div className="mt-2 min-h-0 overflow-y-auto">
                <EdgeInspectorCard
                  edge={selectedEdge}
                  labelDraft={edgeLabelDraft}
                  onLabelChange={setEdgeLabelDraft}
                  onLabelCommit={() => updateEdge(selectedEdge.id, { label: edgeLabelDraft })}
                  onDirectedChange={(directed) => updateEdge(selectedEdge.id, { directed })}
                  onStyleChange={(patch) => updateEdge(selectedEdge.id, patch)}
                  onColorPreview={(color) => previewEdgeColor(selectedEdge.id, color)}
                  onDelete={deleteSelection}
                  onClose={clearSelection}
                />
              </div>
            )}
            {selectedNode?.kind === "label" && !editorReadOnly && (
              <div className="mt-2 min-h-0 overflow-y-auto">
                <LabelInspectorCard
                  label={selectedNode}
                  onStyleChange={(patch) => updateLabel(selectedNode.id, patch)}
                  onDelete={deleteSelection}
                  onClose={clearSelection}
                />
              </div>
            )}
            <DictationBar className="mt-2 shrink-0" />
          </div>
        </main>
        <WidgetCodePanel />
      </div>

      <ConnectToDialog />

      <CanvasImageDialog />

      <CanvasReferencePicker
        isOpen={referencePickerOpen}
        canvasId={canvasId}
        onClose={closeReferencePicker}
        onChoose={handleAddReference}
      />

      <WidgetTemplatePicker
        isOpen={widgetPickerOpen}
        onPick={handleWidgetTemplatePick}
        onClose={closeWidgetPicker}
      />

      <WidgetRiskNotice isOpen={widgetRiskOpen} onClose={() => setWidgetRiskOpen(false)} />
    </div>
  );
}

export function Canvas() {
  return (
    <ReactFlowProvider>
      <CanvasEditor />
    </ReactFlowProvider>
  );
}
