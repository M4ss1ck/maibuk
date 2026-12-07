import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import {
  fromTransformBox,
  layerBounds,
  snapMove,
  toTransformBox,
  type CoverEditor,
  type CoverEditorSnapshot,
  type CoverTool,
} from "@/features/covers/editor/cover-editor";
import {
  transformBox,
  type TransformBox,
  type TransformHandle,
} from "@/features/covers/editor/geometry";
import { coverFillFaces } from "@/features/covers/editor/map-bridge";
import {
  docToScreen,
  fitView,
  panBy,
  pinchView,
  screenToDoc,
  twoFingerTransform,
  wheelZoomFactor,
  zoomAt,
  type StageView,
  type Viewport,
} from "@/features/covers/editor/stage-view";
import {
  browserCoverMeasure,
  coverBackgroundSvg,
  coverLayerSvg,
} from "@/features/covers/scene/svg";
import type { CoverBox, CoverLayer, CoverSceneV2 } from "@/features/covers/scene/v2";

export interface CoverStageProps {
  editor: CoverEditor;
  snapshot: CoverEditorSnapshot;
  view: StageView;
  onViewChange: (next: StageView) => void;
  tool: CoverTool;
  readOnly: boolean;
}

type Point = [number, number];

interface MoveGesture {
  kind: "move";
  pointerId: number;
  id: string;
  layer: CoverLayer;
  scene: CoverSceneV2;
  /** The layer's original top-left box, in doc px. */
  box: CoverBox;
  start: Point;
  lastBox: CoverBox | null;
}

interface TransformGestureState {
  kind: "transform";
  pointerId: number;
  id: string;
  layer: CoverLayer;
  scene: CoverSceneV2;
  handle: TransformHandle;
  box: TransformBox;
  start: Point;
  lastBox: TransformBox | null;
}

interface PanGesture {
  kind: "pan";
  pointerId: number;
  start: Point;
  view: StageView;
}

interface PinchGesture {
  kind: "pinch";
  a: Point;
  b: Point;
  view: StageView;
}

interface TwoFingerGesture {
  kind: "twoFinger";
  id: string;
  layer: CoverLayer;
  scene: CoverSceneV2;
  box: TransformBox;
  a: Point;
  b: Point;
  lastBox: TransformBox | null;
}

type Gesture =
  | MoveGesture
  | TransformGestureState
  | PanGesture
  | PinchGesture
  | TwoFingerGesture
  | null;

const HANDLE_ORDER: readonly TransformHandle[] = [
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
  "rotate",
];

const CORNERS: readonly TransformHandle[] = ["nw", "ne", "se", "sw"];
const HANDLE_CURSORS: Record<TransformHandle, string> = {
  nw: "cursor-nwse-resize",
  n: "cursor-ns-resize",
  ne: "cursor-nesw-resize",
  e: "cursor-ew-resize",
  se: "cursor-nwse-resize",
  s: "cursor-ns-resize",
  sw: "cursor-nesw-resize",
  w: "cursor-ew-resize",
  rotate: "",
};
/** 10px handle, 24px hit area on a coarse pointer (LabelTransformHandles' approach). */
const HANDLE_SIZE = 10;
const HIT_SIZE = 24;
const TURN_STEM_PX = 24;
/** How far the page's subtle shadow sits behind the clipped Cover, in doc px. */
const PAGE_SHADOW_PX = 4;

// CSS has no turn cursor; the clockwise arrow is copied from LabelTransformHandles.
const TURN_ARROW =
  "<path d='M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8'/><path d='M21 3v5h-5'/>";
const TURN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='-2 -2 28 28' fill='none' stroke-linecap='round' stroke-linejoin='round'><g stroke='white' stroke-width='5'>${TURN_ARROW}</g><g stroke='black' stroke-width='2'>${TURN_ARROW}</g></svg>`
)}") 12 12, grab`;

function replaceLayer(scene: CoverSceneV2, id: string, next: CoverLayer): CoverSceneV2 {
  const index = scene.layers.findIndex((layer) => layer.id === id);
  if (index === -1) return scene;
  const layers = scene.layers.slice();
  layers[index] = next;
  return { ...scene, layers };
}

/** The top-left box a Layer's handles work on; Lines use their measured bounds. */
function layerBox(layer: CoverLayer): CoverBox {
  if (layer.kind === "line" || layer.kind === "fill") {
    return { ...layerBounds(layer), rotation: 0 };
  }
  return {
    x: layer.x,
    y: layer.y,
    width: layer.width,
    height: layer.height,
    rotation: layer.rotation,
  };
}

function movedLayer(layer: CoverLayer, dx: number, dy: number): CoverLayer {
  if (dx === 0 && dy === 0) return layer;
  if (layer.kind === "fill") {
    return { ...layer, anchor: [layer.anchor[0] + dx, layer.anchor[1] + dy] as Point };
  }
  if (layer.kind === "line") {
    return {
      ...layer,
      points: layer.points.map(([x, y]) => [x + dx, y + dy] as Point),
    };
  }
  return { ...layer, x: layer.x + dx, y: layer.y + dy };
}

function boxedLayer(layer: CoverLayer, box: TransformBox): CoverLayer {
  if (layer.kind === "line" || layer.kind === "fill") return layer;
  return { ...layer, ...fromTransformBox(box) };
}

/** A centred doc-space offset on a turned box, expressed in screen pixels. */
function turnedOffset(offset: Point, rotation: number, zoom: number): Point {
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const x = offset[0] * zoom;
  const y = offset[1] * zoom;
  return [x * cos - y * sin, x * sin + y * cos];
}

/**
 * The SVG stage: draws the Cover scene, selects one Layer, and edits it with
 * pointer or touch gestures. View maths stay in stage-view.ts; this component
 * only wires gestures to editor actions and draws screen-space feedback.
 */
export function CoverStage({
  editor,
  snapshot,
  view,
  onViewChange,
  tool,
  readOnly,
}: CoverStageProps) {
  const { t } = useTranslation();
  const scene = snapshot.scene;
  const faces = useMemo(() => coverFillFaces(scene), [scene]);
  const selectedId = snapshot.selectedId;
  const rootRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture>(null);
  const touchesRef = useRef<Map<number, { point: Point; layerId: string | null }>>(new Map());
  const spaceRef = useRef(false);
  const fittedRef = useRef(false);
  const [size, setSize] = useState<Viewport>({ width: 0, height: 0 });
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });
  // The native wheel listener is installed once; read live props through a ref.
  const latestRef = useRef({ view, scene, onViewChange, size });
  latestRef.current = { view, scene, onViewChange, size };

  useEffect(() => {
    const element = rootRef.current;
    if (element === null) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      const width = entry?.contentRect?.width ?? element.clientWidth;
      const height = entry?.contentRect?.height ?? element.clientHeight;
      if (!(width > 0) || !(height > 0)) return;
      setSize({ width, height });
      if (!fittedRef.current) {
        fittedRef.current = true;
        onViewChange(fitView(scene.doc, { width, height }));
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (event.code === "Space") spaceRef.current = true;
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.code === "Space") spaceRef.current = false;
    };
    const onBlur = () => {
      spaceRef.current = false;
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    const element = rootRef.current;
    if (element === null) return;
    // React's onWheel is passive, so preventDefault there cannot stop the
    // browser zooming on Ctrl+wheel. A native non-passive listener can.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const {
        view: currentView,
        scene: currentScene,
        onViewChange: changeView,
        size: currentSize,
      } = latestRef.current;
      const rect = element.getBoundingClientRect();
      const point: Point = [event.clientX - rect.left, event.clientY - rect.top];
      const viewport: Viewport = {
        width: element.clientWidth || currentSize.width,
        height: element.clientHeight || currentSize.height,
      };
      if (event.ctrlKey || event.metaKey) {
        changeView(
          zoomAt(
            currentView,
            currentView.zoom * wheelZoomFactor(event.deltaY),
            point,
            currentScene.doc,
            viewport
          )
        );
      } else {
        changeView(panBy(currentView, -event.deltaX, -event.deltaY));
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  const pointOf = (event: { clientX: number; clientY: number }): Point => {
    const rect = rootRef.current?.getBoundingClientRect();
    return [event.clientX - (rect?.left ?? 0), event.clientY - (rect?.top ?? 0)];
  };

  const viewportNow = (): Viewport => {
    const element = rootRef.current;
    return {
      width: element?.clientWidth || size.width,
      height: element?.clientHeight || size.height,
    };
  };

  const capture = (pointerId: number) => {
    rootRef.current?.setPointerCapture?.(pointerId);
  };

  const release = (pointerId: number) => {
    if (rootRef.current?.hasPointerCapture?.(pointerId)) {
      rootRef.current.releasePointerCapture(pointerId);
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    const point = pointOf(event);
    if (event.pointerType === "touch") {
      const layerId = target.closest("[data-layer-id]")?.getAttribute("data-layer-id") ?? null;
      touchesRef.current.set(event.pointerId, { point, layerId });
      if (touchesRef.current.size >= 2) {
        if (gestureRef.current !== null) {
          gestureRef.current = null;
          editor.preview(null);
        }
        setGuides({ x: null, y: null });
        const [first, second] = [...touchesRef.current.values()];
        const layer = scene.layers.find((candidate) => candidate.id === selectedId);
        if (
          layer !== undefined &&
          layer.kind !== "line" &&
          layer.kind !== "fill" &&
          !layer.locked &&
          !readOnly &&
          first.layerId === selectedId &&
          second.layerId === selectedId
        ) {
          gestureRef.current = {
            kind: "twoFinger",
            id: layer.id,
            layer,
            scene,
            box: toTransformBox(layerBox(layer)),
            a: first.point,
            b: second.point,
            lastBox: null,
          };
        } else {
          gestureRef.current = { kind: "pinch", a: first.point, b: second.point, view };
        }
        return;
      }
      if (touchesRef.current.size > 2) return;
    }

    if (tool === "hand" || event.button === 1 || spaceRef.current) {
      gestureRef.current = { kind: "pan", pointerId: event.pointerId, start: point, view };
      capture(event.pointerId);
      return;
    }

    if (!readOnly) {
      const handle = target.closest("[data-cover-handle]")?.getAttribute("data-cover-handle") as
        | TransformHandle
        | null
        | undefined;
      const layer = scene.layers.find((candidate) => candidate.id === selectedId);
      if (handle !== null && handle !== undefined && layer !== undefined && !layer.locked) {
        gestureRef.current = {
          kind: "transform",
          pointerId: event.pointerId,
          id: layer.id,
          layer,
          scene,
          handle,
          box: toTransformBox(layerBox(layer)),
          start: screenToDoc(view, point),
          lastBox: null,
        };
        capture(event.pointerId);
        return;
      }
    }

    const id = target.closest("[data-layer-id]")?.getAttribute("data-layer-id") ?? null;
    if (id !== selectedId) editor.dispatch({ type: "select", id });
    if (id === null || readOnly) return;
    const layer = scene.layers.find((candidate) => candidate.id === id);
    if (layer === undefined || layer.locked) return;
    gestureRef.current = {
      kind: "move",
      pointerId: event.pointerId,
      id,
      layer,
      scene,
      box: layerBox(layer),
      start: point,
      lastBox: null,
    };
    capture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const point = pointOf(event);
    const touch = touchesRef.current.get(event.pointerId);
    if (touch !== undefined) touchesRef.current.set(event.pointerId, { ...touch, point });
    const gesture = gestureRef.current;
    if (gesture === null) return;

    if (gesture.kind === "pinch" || gesture.kind === "twoFinger") {
      const touches = [...touchesRef.current.values()];
      if (touches.length < 2) return;
      const a = touches[0].point;
      const b = touches[1].point;
      if (gesture.kind === "pinch") {
        onViewChange(pinchView(gesture.view, gesture.a, gesture.b, a, b, scene.doc, viewportNow()));
        return;
      }
      const transform = twoFingerTransform(gesture.a, gesture.b, a, b);
      const next: TransformBox = {
        x: gesture.box.x + transform.dx / view.zoom,
        y: gesture.box.y + transform.dy / view.zoom,
        width: Math.max(1, gesture.box.width * transform.scale),
        height: Math.max(1, gesture.box.height * transform.scale),
        rotation: gesture.box.rotation + transform.rotation,
      };
      gesture.lastBox = next;
      editor.preview(replaceLayer(scene, gesture.id, boxedLayer(gesture.layer, next)));
      return;
    }

    if (event.pointerId !== gesture.pointerId) return;
    if (gesture.kind === "pan") {
      onViewChange(panBy(gesture.view, point[0] - gesture.start[0], point[1] - gesture.start[1]));
      return;
    }

    if (gesture.kind === "move") {
      const dx = (point[0] - gesture.start[0]) / view.zoom;
      const dy = (point[1] - gesture.start[1]) / view.zoom;
      const proposed: CoverBox = {
        ...gesture.box,
        x: gesture.box.x + dx,
        y: gesture.box.y + dy,
      };
      let box = proposed;
      let guideX: number | null = null;
      let guideY: number | null = null;
      if (!event.altKey) {
        const snapped = snapMove(gesture.scene, gesture.id, proposed, view.zoom);
        box = snapped.box;
        guideX = snapped.guideX;
        guideY = snapped.guideY;
      }
      setGuides({ x: guideX, y: guideY });
      gesture.lastBox = box;
      editor.preview(
        replaceLayer(
          gesture.scene,
          gesture.id,
          movedLayer(gesture.layer, box.x - gesture.box.x, box.y - gesture.box.y)
        )
      );
      return;
    }

    const aspect =
      gesture.layer.kind === "picture" || (event.shiftKey && CORNERS.includes(gesture.handle));
    const next = transformBox({
      box: gesture.box,
      handle: gesture.handle,
      start: gesture.start,
      point: screenToDoc(view, point),
      aspect,
      fromCentre: event.altKey,
      snap: event.shiftKey && gesture.handle === "rotate",
      minWidth: 1,
      minHeight: 1,
    });
    gesture.lastBox = next;
    editor.preview(replaceLayer(scene, gesture.id, boxedLayer(gesture.layer, next)));
  };

  const endGesture = (pointerId: number, commit: boolean) => {
    const gesture = gestureRef.current;
    if (gesture === null) return;
    gestureRef.current = null;
    release(pointerId);
    setGuides({ x: null, y: null });
    if (gesture.kind === "pan" || gesture.kind === "pinch") return;
    if (!commit || gesture.lastBox === null) {
      editor.preview(null);
      return;
    }
    editor.preview(null);
    if (gesture.kind === "move") {
      if (gesture.layer.kind === "line" || gesture.layer.kind === "fill") {
        editor.dispatch({
          type: "moveBy",
          id: gesture.id,
          dx: gesture.lastBox.x - gesture.box.x,
          dy: gesture.lastBox.y - gesture.box.y,
        });
      } else {
        editor.dispatch({ type: "setBox", id: gesture.id, box: gesture.lastBox });
      }
      return;
    }
    editor.dispatch({ type: "setBox", id: gesture.id, box: fromTransformBox(gesture.lastBox) });
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") touchesRef.current.delete(event.pointerId);
    endGesture(event.pointerId, true);
  };

  const onPointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") touchesRef.current.delete(event.pointerId);
    endGesture(event.pointerId, false);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") editor.dispatch({ type: "select", id: null });
  };

  const selected = selectedId === null ? undefined : scene.layers.find((l) => l.id === selectedId);
  const selectedBox =
    selected !== undefined && selected.kind !== "line" && selected.kind !== "fill"
      ? layerBox(selected)
      : null;
  const lineBounds = selected?.kind === "line" ? layerBounds(selected) : null;
  const centre = selectedBox === null ? null : docToScreen(view, [selectedBox.x, selectedBox.y]);
  const halfWidth = ((selectedBox?.width ?? 0) * view.zoom) / 2;
  const halfHeight = ((selectedBox?.height ?? 0) * view.zoom) / 2;
  const handlePoint = (name: TransformHandle): Point => {
    const offsets: Record<TransformHandle, Point> = {
      nw: [-halfWidth, -halfHeight],
      n: [0, -halfHeight],
      ne: [halfWidth, -halfHeight],
      e: [halfWidth, 0],
      se: [halfWidth, halfHeight],
      s: [0, halfHeight],
      sw: [-halfWidth, halfHeight],
      w: [-halfWidth, 0],
      rotate: [0, -halfHeight - TURN_STEM_PX],
    };
    const [dx, dy] = turnedOffset(offsets[name], selectedBox?.rotation ?? 0, 1);
    return [centre![0] + dx, centre![1] + dy];
  };
  const outline =
    centre === null ? "" : CORNERS.map((name) => handlePoint(name).join(",")).join(" ");
  const topCentre = centre === null ? null : handlePoint("n");
  const turnPoint = centre === null ? null : handlePoint("rotate");
  const showHandles = centre !== null && selected !== undefined && !selected.locked && !readOnly;

  return (
    <div
      ref={rootRef}
      data-testid="cover-stage"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the stage takes focus so Escape clears the selection
      tabIndex={0}
      role="application"
      aria-label={t("cover.svg.stageLabel")}
      className={`relative h-full w-full touch-none overflow-hidden outline-none ${
        tool === "hand" ? "cursor-grab" : ""
      }`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onKeyDown={onKeyDown}
    >
      <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <clipPath id="cover-page-clip" clipPathUnits="userSpaceOnUse">
            <rect x={0} y={0} width={scene.doc.width} height={scene.doc.height} />
          </clipPath>
        </defs>
        <g transform={`translate(${view.panX} ${view.panY}) scale(${view.zoom})`}>
          {/* Fabric clips painting to the page; its shadow and edge live outside the clip. */}
          <rect
            data-testid="cover-page-shadow"
            className="pointer-events-none fill-muted opacity-40"
            x={PAGE_SHADOW_PX}
            y={PAGE_SHADOW_PX}
            width={scene.doc.width}
            height={scene.doc.height}
          />
          <g data-testid="cover-layers" clipPath="url(#cover-page-clip)">
            <g
              // biome-ignore lint/security/noDangerouslySetInnerHtml: coverBackgroundSvg escapes all values
              dangerouslySetInnerHTML={{ __html: coverBackgroundSvg(scene) }}
            />
            {scene.layers.map((layer) =>
              layer.hidden ? null : (
                <g
                  key={layer.id}
                  // biome-ignore lint/security/noDangerouslySetInnerHtml: coverLayerSvg escapes all values
                  dangerouslySetInnerHTML={{
                    __html: coverLayerSvg(layer, browserCoverMeasure, scene.images, faces),
                  }}
                />
              )
            )}
          </g>
          <rect
            data-testid="cover-page-border"
            className="pointer-events-none fill-none stroke-border"
            strokeWidth={1}
            x={0}
            y={0}
            width={scene.doc.width}
            height={scene.doc.height}
          />
        </g>
        <g>
          {guides.x !== null && (
            <line
              data-testid="cover-snap-guide"
              className="pointer-events-none stroke-primary"
              strokeWidth={1}
              x1={guides.x * view.zoom + view.panX}
              x2={guides.x * view.zoom + view.panX}
              y1={0}
              y2={size.height}
            />
          )}
          {guides.y !== null && (
            <line
              data-testid="cover-snap-guide"
              className="pointer-events-none stroke-primary"
              strokeWidth={1}
              x1={0}
              x2={size.width}
              y1={guides.y * view.zoom + view.panY}
              y2={guides.y * view.zoom + view.panY}
            />
          )}
          {outline !== "" && (
            <polygon
              data-testid="cover-selection"
              className="pointer-events-none fill-none stroke-primary"
              strokeWidth={1}
              points={outline}
            />
          )}
          {lineBounds !== null && (
            <rect
              data-testid="cover-selection"
              className="pointer-events-none fill-none stroke-primary"
              strokeWidth={1}
              strokeDasharray="4 2"
              x={lineBounds.x * view.zoom + view.panX}
              y={lineBounds.y * view.zoom + view.panY}
              width={lineBounds.width * view.zoom}
              height={lineBounds.height * view.zoom}
            />
          )}
          {showHandles && topCentre !== null && turnPoint !== null && (
            <>
              <line
                className="pointer-events-none stroke-primary"
                strokeWidth={1}
                x1={topCentre[0]}
                y1={topCentre[1]}
                x2={turnPoint[0]}
                y2={turnPoint[1]}
              />
              {HANDLE_ORDER.map((name) => {
                const [x, y] = handlePoint(name);
                return (
                  <g key={name}>
                    <rect
                      data-cover-handle={name}
                      data-testid={`cover-handle-${name}`}
                      className={`fill-primary stroke-background ${HANDLE_CURSORS[name]}`}
                      strokeWidth={1}
                      x={x - HANDLE_SIZE / 2}
                      y={y - HANDLE_SIZE / 2}
                      width={HANDLE_SIZE}
                      height={HANDLE_SIZE}
                      style={name === "rotate" ? { cursor: TURN_CURSOR } : undefined}
                    />
                    <rect
                      data-cover-handle={name}
                      className="pointer-events-none fill-transparent pointer-coarse:pointer-events-auto"
                      x={x - HIT_SIZE / 2}
                      y={y - HIT_SIZE / 2}
                      width={HIT_SIZE}
                      height={HIT_SIZE}
                    />
                  </g>
                );
              })}
            </>
          )}
        </g>
      </svg>
    </div>
  );
}
