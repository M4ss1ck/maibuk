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
  useReactFlowStoreApi,
  useViewportStore,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type OnSelectionChangeParams,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ArrowLeft, FileDown, Network, Redo2, Trash2, Undo2 } from "lucide-react";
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
import { exportCanvasFile } from "@/features/canvas/canvasFileTransfer";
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
import { CANVAS_TEXT_NODE_DEFAULT_WIDTH } from "@/constants";
import { isPlacementTool, type CanvasPosition } from "@/features/canvas/types";
import { claimPastedImage } from "@/lib/pasted-image";
import { FONT_FAMILIES } from "@/lib/fonts";
import { IS_TAURI, getFileSystem } from "@/lib/platform";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";
import { useShortcuts } from "@/lib/shortcuts";

const DEFAULT_SESSION_VIEWPORT = { x: 0, y: 0, zoom: 1 };

const CANVAS_LABEL_DEFAULT_SIZE = 32;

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

const FIGLET_LINES = maibukArt
  .replace(/\r\n/g, "\n")
  .split("\n")
  .filter((line) => line.trim().length > 0);
const FIGLET_COLS = Math.max(...FIGLET_LINES.map((line) => line.length));
const MONO_ASPECT = 0.6;
const CANVAS_PAGE_SIZE = 1200;
function enterCanPlaceFrom(target: EventTarget | null | undefined): boolean {
  if (target === document.body) return true;
  return (
    target instanceof Element &&
    target.closest(".react-flow") !== null &&
    target.closest("button,a,[role='button']") === null
  );
}

function commitTextEditByMovingFocusToItsNode(): void {
  document.activeElement?.closest<HTMLElement>(".react-flow__node")?.focus();
}

const TILE_INSET = 0.1;
const CANVAS_BACKGROUND_TILE_ID = "maibuk-canvas-tile";

export interface CanvasTileGeometry {
  tileWidth: number;
  tileHeight: number;
  pad: number;
  fontSize: number;
}

export function canvasTileGeometry(zoom: number): CanvasTileGeometry {
  const tileWidth = CANVAS_PAGE_SIZE * zoom;
  const pad = tileWidth * TILE_INSET;
  const available = tileWidth - pad * 2;
  const fontSize = available / (FIGLET_COLS * MONO_ASPECT);
  const blockHeight = FIGLET_LINES.length * fontSize;
  const tileHeight = blockHeight + pad * 2;
  return { tileWidth, tileHeight, pad, fontSize };
}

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

export function canvasBackgroundOffset(translate: number, tile: number): number {
  return (((translate % tile) + tile) % tile) - tile;
}

export function CanvasBackground() {
  const zoom = useViewportStore((state) => state.transform[2]);
  const paneWidth = useViewportStore((state) => state.width);
  const paneHeight = useViewportStore((state) => state.height);
  const { tileWidth, tileHeight, pad, fontSize } = useMemo(() => canvasTileGeometry(zoom), [zoom]);
  const tiles = useMemo(
    () => canvasTileGrid(paneWidth, paneHeight, tileWidth, tileHeight),
    [paneHeight, paneWidth, tileHeight, tileWidth]
  );
  const layerRef = useRef<HTMLDivElement>(null);
  const { viewportStore } = useReactFlowStoreApi();

  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const apply = (transform: readonly [number, number, number]) => {
      layer.style.transform = `translate3d(${canvasBackgroundOffset(
        transform[0],
        tileWidth
      )}px, ${canvasBackgroundOffset(transform[1], tileHeight)}px, 0)`;
    };
    apply(viewportStore.getState().transform);
    return viewportStore.subscribe((state, previous) => {
      if (state.transform === previous.transform) return;
      apply(state.transform);
    });
  }, [viewportStore, tileHeight, tileWidth]);

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className="react-flow__background text-foreground"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: `calc(100% + ${tileWidth}px)`,
        height: `calc(100% + ${tileHeight}px)`,
        backgroundColor: "transparent",
        opacity: 0.02,
        willChange: "transform",
        contain: "layout paint",
      }}
    >
      <svg aria-hidden="true" width="100%" height="100%" style={{ display: "block" }}>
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
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const current = useCanvasStore((state) => state.current);
  const doc = useCanvasStore((state) => state.doc);
  const storeLoadState = useCanvasStore((state) => state.loadState);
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
  const widgetFullscreenNodeId = useCanvasStore((state) => state.widgetFullscreenNodeId);
  const closeWidgetFullscreen = useCanvasStore((state) => state.closeWidgetFullscreen);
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
  const loadNotes = useNoteStore((state) => state.loadNotes);
  const loadBooks = useBookStore((state) => state.loadBooks);
  const widgetRiskNoticeDismissed = useSettingsStore((state) => state.widgetRiskNoticeDismissed);
  const [referencePickerOpen, setReferencePickerOpen] = useState(false);
  const [widgetPickerOpen, setWidgetPickerOpen] = useState(false);
  const [widgetRiskOpen, setWidgetRiskOpen] = useState(false);
  const referencePlacementRef = useRef<CanvasPosition | null>(null);
  const widgetPlacementRef = useRef<CanvasPosition | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [edgeLabelDraft, setEdgeLabelDraft] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [viewportMoving, setViewportMoving] = useState(false);
  const [nodeDragging, setNodeDragging] = useState(false);
  const [titleFocused, setTitleFocused] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const savedViewportRef = useRef<Viewport | null>(null);
  const [titleOverflows, setTitleOverflows] = useState(false);

  useResolveCanvasReferences(doc.nodes);

  const sessionKey = `${canvasId}:${loadState === "ready" ? "ready" : "loading"}:${externalDocNonce}`;
  const sessionInitialRef = useRef<{ key: string; doc: CanvasDoc } | null>(null);
  if (sessionInitialRef.current?.key !== sessionKey) {
    sessionInitialRef.current = { key: sessionKey, doc: sessionDocFromKey(sessionDocKey(doc)) };
  }

  const saveSessionDoc = useCallback(
    async (content: CanvasDoc) => {
      const stored = await useCanvasStore.getState().saveDoc(content);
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

  const sentRevisionRef = useRef<number | null>(null);
  useEffect(() => {
    sentRevisionRef.current = useCanvasStore.getState().revision;
  }, [sessionKey]);

  useEffect(() => {
    if (sentRevisionRef.current === revision) return;
    sentRevisionRef.current = revision;
    sessionRef.current?.update(sessionDocFromKey(sessionDocKey(useCanvasStore.getState().doc)));
  }, [revision, sessionRef]);

  const leavingRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let left = false;
    const load = () => {
      if (!left) void loadCanvas(canvasId);
    };
    void leavingRef.current.then(load, load);
    void loadNotes();
    void loadBooks();
    return () => {
      left = true;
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

  useLayoutEffect(() => {
    const el = titleInputRef.current;
    if (!el) return;
    const update = () => setTitleOverflows(el.scrollWidth > el.clientWidth);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [titleDraft]);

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
  const fullscreenWidget =
    widgetFullscreenNodeId === null
      ? null
      : (doc.nodes.find((node) => node.id === widgetFullscreenNodeId && node.kind === "widget") ??
        null);
  const fullscreenOpen = fullscreenWidget !== null;

  useEffect(() => {
    if (widgetFullscreenNodeId !== null && fullscreenWidget === null) closeWidgetFullscreen();
  }, [widgetFullscreenNodeId, fullscreenWidget, closeWidgetFullscreen]);

  useEffect(() => {
    if (fullscreenOpen) {
      savedViewportRef.current = reactFlow.getViewport();
      void reactFlow.setViewport(DEFAULT_SESSION_VIEWPORT, { duration: 0 });
      return;
    }
    const saved = savedViewportRef.current;
    if (saved !== null) {
      savedViewportRef.current = null;
      void reactFlow.setViewport(saved, { duration: 0 });
    }
  }, [fullscreenOpen, reactFlow]);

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
        fullscreenNodeId: fullscreenOpen ? widgetFullscreenNodeId : null,
      }),
    [
      canvasId,
      current?.title,
      doc.nodes,
      doc.edges,
      selectedNodeId,
      t,
      fullscreenOpen,
      widgetFullscreenNodeId,
    ]
  );
  const flowEdges = useMemo(
    () =>
      fullscreenOpen
        ? []
        : toFlowEdges(doc.edges, { selectedEdgeId, colorPreview: edgeColorPreview }),
    [doc.edges, selectedEdgeId, edgeColorPreview, fullscreenOpen]
  );

  const viewportCenter = useCallback(() => {
    const bounds = surfaceRef.current?.getBoundingClientRect();
    if (!bounds) return { x: 0, y: 0 };
    return reactFlow.screenToFlowPosition({
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
    });
  }, [reactFlow]);

  useEffect(() => {
    if (loadState !== "ready" || editorReadOnly) return;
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
        if (active) toast.error(t("canvas.imageUnsupported"));
      });
    };
    document.addEventListener("paste", handlePaste, true);
    return () => {
      active = false;
      document.removeEventListener("paste", handlePaste, true);
    };
  }, [addNode, editorReadOnly, loadState, reactFlow, selectNode, t, viewportCenter]);

  useEffect(() => {
    if (loadState !== "ready" || editorReadOnly) return;
    let active = true;
    const place = async (files: File[], position: CanvasPosition, unreadable = 0) => {
      const { nodes, skipped } = await droppedImageNodes(files, position);
      if (!active) return;
      if (nodes.length > 0) {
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
    flushSync(() => {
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
    if (fullscreenOpen || toolMode !== "select" || interactivityLocked || editorReadOnly) return;
    if (!(event.target as Element).classList?.contains("react-flow__pane")) return;
    placeTextBoxAt(reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  };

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
    (changes: Iterable<NodeChange>) => {
      for (const change of changes) {
        if (change.type === "select") {
          if (change.selected) selectNode(change.id);
          else if (useCanvasStore.getState().selectedNodeId === change.id) clearSelection();
          continue;
        }
        if (change.type === "position" && change.position) {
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
      if (interactivityLocked || fullscreenOpen) return;
      selectNode(node.id);
    },
    [interactivityLocked, selectNode, fullscreenOpen]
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
    if (interactivityLocked || fullscreenOpen) return;
    clearSelection();
  }, [interactivityLocked, clearSelection, fullscreenOpen]);

  const handleSelectionChange = useCallback(
    ({ nodes }: OnSelectionChangeParams) => {
      if (interactivityLocked || fullscreenOpen) return;
      if (nodes[0]) selectNode(nodes[0].id);
    },
    [interactivityLocked, selectNode, fullscreenOpen]
  );

  const handleMoveStart = useCallback(() => setViewportMoving(true), []);

  const handleMoveEnd = useCallback(
    (_event: MouseEvent | TouchEvent | null, viewport: Viewport) => {
      setViewportMoving(false);
      if (fullscreenOpen) return;
      setViewport(viewport);
    },
    [setViewport, fullscreenOpen]
  );

  const handleEdgeChanges = useCallback(
    (changes: Iterable<EdgeChange>) => {
      for (const change of changes) {
        if (change.type === "select") {
          if (change.selected) selectEdge(change.id);
          else if (useCanvasStore.getState().selectedEdgeId === change.id) clearSelection();
        }
      }
    },
    [clearSelection, selectEdge]
  );

  const handleExport = async () => {
    commitTextEditByMovingFocusToItsNode();
    const outcome = await exportCanvasFile(titleDraft, useCanvasStore.getState().doc);
    if (outcome === "saved") toast.success(t("canvas.exportSuccess"));
    if (outcome === "failed") toast.error(t("canvas.exportFailed"));
  };

  useShortcuts(
    [
      { id: "common.undo", onTrigger: undo },
      { id: "common.redo", onTrigger: redo },
      { id: "common.delete", onTrigger: deleteSelection },
      {
        id: "canvas.clearSelection",
        onTrigger: () => {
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
      { id: "canvas.exportCanvas", onTrigger: () => void handleExport() },
    ],
    { enabled: loadState === "ready" && !editorReadOnly && !fullscreenOpen }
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
    <div
      className={`${
        fullscreenOpen ? "fixed inset-0 z-50" : "h-full"
      } flex flex-col bg-background text-foreground @container`}
    >
      <h1 data-route-heading className="sr-only">
        {current?.title || t("canvas.untitled")}
      </h1>
      {!fullscreenOpen && (
        <header className="z-10 flex flex-wrap items-center gap-0 @sm:gap-2 border-b border-border bg-card px-3 py-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={backToGallery}
            title={backLabel}
            aria-label={backLabel}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span className="hidden @sm:inline">{backLabel}</span>
          </Button>
          <div className="relative min-w-32 flex-1">
            <input
              ref={titleInputRef}
              aria-label={t("canvas.renameCanvas")}
              className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 font-semibold outline-none focus:border-primary"
              value={titleDraft}
              title={titleDraft || undefined}
              placeholder={t("canvas.untitled")}
              onChange={(event) => setTitleDraft(event.target.value)}
              onFocus={() => setTitleFocused(true)}
              onBlur={(e) => {
                e.currentTarget.scrollLeft = 0;
                setTitleFocused(false);
                current &&
                  titleDraft !== current.title &&
                  void renameCanvas(current.id, titleDraft);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !isIgnoredKeyEvent(event.nativeEvent))
                  event.currentTarget.blur();
                if (event.key === "Escape") {
                  setTitleDraft(current?.title ?? "");
                  event.currentTarget.blur();
                }
              }}
            />
            {titleOverflows && !titleFocused && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 flex items-center bg-linear-to-l from-card from-60% to-transparent pl-4 pr-2 text-muted-foreground"
              >
                …
              </span>
            )}
          </div>
          <span className="ml-auto min-w-10 text-right text-xs text-muted-foreground" role="status">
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
            disabled={loadState !== "ready"}
            onClick={() => void handleExport()}
            aria-label={t("canvas.exportCanvas")}
          >
            <FileDown className="size-4" aria-hidden="true" />
          </Button>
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
      )}

      <div className="relative flex min-h-0 flex-1 flex-row">
        <main
          ref={surfaceRef}
          className="relative min-h-0 flex-1 overflow-hidden @container"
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
            data-owns-arrows=""
            defaultMarkerColor={THEME_MARKER_COLOR}
            className={
              [
                connecting ? "canvas-connecting" : "",
                fullscreenOpen ? "canvas-widget-fullscreen" : "",
              ]
                .filter(Boolean)
                .join(" ") || undefined
            }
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
            panOnDrag={!fullscreenOpen && !interactivityLocked && toolMode === "select"}
            nodesDraggable={!fullscreenOpen && !interactivityLocked && toolMode === "select"}
            nodesConnectable={!fullscreenOpen && !interactivityLocked && !editorReadOnly}
            elementsSelectable={!fullscreenOpen && !interactivityLocked && toolMode === "select"}
            zoomOnScroll={!fullscreenOpen && !interactivityLocked}
            zoomOnPinch={!fullscreenOpen && !interactivityLocked}
            zoomOnDoubleClick={false}
            onDoubleClick={handleSurfaceDoubleClick}
            defaultViewport={doc.viewport}
            fitView={!hasMeaningfulViewport(doc) && doc.nodes.length > 0}
          >
            {!fullscreenOpen && <CanvasBackground />}
            {!fullscreenOpen && <CanvasDrawingLayer />}
            {!fullscreenOpen && <CanvasSnapGuides />}
          </ReactFlow>
          {!fullscreenOpen && <DrawingCaptureOverlay surfaceRef={surfaceRef} />}
          {!fullscreenOpen && (
            <PlacementCaptureOverlay surfaceRef={surfaceRef} onPlace={handlePlace} />
          )}
          {!fullscreenOpen && (
            <div
              data-canvas-find-slot
              className="pointer-events-none absolute top-0 right-16 left-0 z-30 *:pointer-events-auto"
            />
          )}
          {!fullscreenOpen && (
            <div className="absolute inset-y-4 right-4 z-20 flex flex-col items-end @max-[640px]:pointer-events-none @max-[640px]:top-auto @max-[640px]:bottom-0 @max-[640px]:left-0 @max-[640px]:right-0 @max-[640px]:max-h-full @max-[640px]:pb-16">
              <div className="min-h-24 flex-1 overflow-y-auto @max-[640px]:min-h-0">
                <div className="flex flex-col items-end gap-2 *:pointer-events-auto">
                  <div className="@max-[640px]:absolute @max-[640px]:right-0 @max-[640px]:bottom-0 @max-[640px]:left-0 @max-[640px]:z-20">
                    <CanvasToolPanel
                      onPlaceAtCenter={placeAtViewportCenter}
                      onZoomIn={() => reactFlow.zoomIn()}
                      onZoomOut={() => reactFlow.zoomOut()}
                      onFitView={() => reactFlow.fitView()}
                      trailing={<CommandPaletteButton variant="toolColumn" />}
                    />
                  </div>
                  {toolMode === "pen" && <PenSettingsPanel />}
                  {selectedNode && !interactivityLocked && !editorReadOnly && <NodeConnectButton />}
                  {selectedNode?.kind === "text" && <NodeColorPanel />}
                </div>
              </div>
              {selectedEdge && (
                <div className="pointer-events-auto mt-2 min-h-0 overflow-y-auto">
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
                <div className="pointer-events-auto mt-2 min-h-0 overflow-y-auto">
                  <LabelInspectorCard
                    label={selectedNode}
                    onStyleChange={(patch) => updateLabel(selectedNode.id, patch)}
                    onDelete={deleteSelection}
                    onClose={clearSelection}
                  />
                </div>
              )}
              <DictationBar className="pointer-events-auto mt-2 shrink-0" />
            </div>
          )}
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
