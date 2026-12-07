import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { CoverLabelEditor } from "@/components/cover-designer/CoverLabelEditor";
import { useCoverDrawGestures } from "@/components/cover-designer/useCoverDrawGestures";
import {
  fromTransformBox,
  layerBounds,
  newCoverLabel,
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
import type { CoverBox, CoverLabel, CoverLayer, CoverSceneV2 } from "@/features/covers/scene/v2";
import { bendFromPoint } from "@/lib/label-layout";

export interface CoverStageProps {
  editor: CoverEditor;
  snapshot: CoverEditorSnapshot;
  view: StageView;
  onViewChange: (next: StageView) => void;
  tool: CoverTool;
  readOnly: boolean;
  bucketColor?: string;
}

const BUCKET_COLOR_FALLBACK = "#4a6fa5";
const CROSSHAIR_ARM_PX = 6;
const CROSSHAIR_HELP_ID = "cover-crosshair-help";

type Point = [number, number];
type CoverHandle = TransformHandle | "bend";

/** The chord a one-line Label's bend is measured from, in doc px. */
interface BendChord {
  x: number;
  y: number;
  rotation: number;
}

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
  handle: CoverHandle;
  box: TransformBox;
  start: Point;
  lastBox: TransformBox | null;
  /** The bend gesture's fixed chord, so a preview's bend never feeds itself. */
  bendChord?: BendChord;
  lastBend: number | null;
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
/** Where labelSvg puts a straight bend chord: this many font sizes below the box top. */
const BEND_CHORD_FACTOR = 0.35;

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

/** A draft edit is a preview of one Label's text, never a history entry. */
function withLabelText(scene: CoverSceneV2, id: string, text: string): CoverSceneV2 {
  const layer = scene.layers.find((candidate) => candidate.id === id);
  if (layer?.kind !== "label") return scene;
  return replaceLayer(scene, id, { ...layer, text });
}

/**
 * The chord at zero bend, turned with the Label about its box centre. The bend
 * handle measures against this fixed chord so a preview cannot ratchet it.
 */
function bendChordOf(label: CoverLabel): BendChord {
  const centre: Point = [label.x + label.width / 2, label.y + label.height / 2];
  const localY = label.y + BEND_CHORD_FACTOR * label.size - centre[1];
  const radians = (label.rotation * Math.PI) / 180;
  return {
    x: centre[0] - localY * Math.sin(radians),
    y: centre[1] + localY * Math.cos(radians),
    rotation: label.rotation,
  };
}

/** A point `bend` toward a Label's top from its chord, in doc px. */
function bendApex(chord: BendChord, bend: number): Point {
  const radians = (chord.rotation * Math.PI) / 180;
  return [chord.x + bend * Math.sin(radians), chord.y - bend * Math.cos(radians)];
}

/** A Label's live transform preview: a corner scales its font, a side fixes width. */
function previewLabel(
  layer: CoverLayer,
  startBox: TransformBox,
  next: TransformBox,
  handle: TransformHandle
): CoverLayer {
  if (layer.kind !== "label" || handle === "rotate") return boxedLayer(layer, next);
  const box = fromTransformBox(next);
  if (handle === "w" || handle === "e") return { ...layer, ...box, sizing: "fixed" };
  const factor = startBox.width > 0 ? next.width / startBox.width : 1;
  return {
    ...layer,
    ...box,
    width: layer.width * factor,
    height: layer.height * factor,
    size: layer.size * factor,
  };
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
  bucketColor = BUCKET_COLOR_FALLBACK,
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  // The guard against a second commit (blur after Escape) lives in a ref, so it
  // sees the same session even before React flushes the state update.
  const editingRef = useRef<string | null>(null);
  // The native wheel listener is installed once; read live props through a ref.
  const latestRef = useRef({ view, scene, onViewChange, size });
  latestRef.current = { view, scene, onViewChange, size };
  const draw = useCoverDrawGestures({ editor, scene, view, tool, readOnly, bucketColor });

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

  const placeLabel = (at: Point) => {
    const label = newCoverLabel(at, scene.doc);
    editor.dispatch({ type: "add", layer: label });
    editingRef.current = label.id;
    setDraft("");
    setEditingId(label.id);
  };

  const beginEdit = (id: string) => {
    const layer = scene.layers.find((candidate) => candidate.id === id);
    if (layer?.kind !== "label" || layer.locked || readOnly) return;
    editingRef.current = id;
    setDraft(layer.text);
    setEditingId(id);
  };

  const finishEdit = (restoreFocus = false) => {
    const id = editingRef.current;
    if (id === null) return;
    editingRef.current = null;
    setEditingId(null);
    editor.preview(null);
    if (draft.trim() === "") {
      editor.dispatch({ type: "remove", id });
    } else {
      editor.dispatch({ type: "update", id, patch: { text: draft } });
    }
    if (restoreFocus) rootRef.current?.focus();
  };

  const onDraftChange = (text: string) => {
    const id = editingRef.current;
    if (id === null) return;
    setDraft(text);
    editor.preview(withLabelText(scene, id, text));
  };

  useEffect(() => {
    if (editingId !== null && !scene.layers.some((layer) => layer.id === editingId)) {
      editingRef.current = null;
      setEditingId(null);
    }
  }, [editingId, scene.layers]);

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
    // A caret placement inside the overlay is not a gesture or a finish.
    if (target.closest("[data-cover-label-editor]")) return;
    if (editingRef.current !== null) {
      finishEdit();
      return;
    }
    if (event.pointerType === "touch") {
      // A handle belongs to the selected Layer: on a phone its 24 px coarse hit
      // target covers much of a small Label, and a finger there is on that Label.
      const layerId = target.closest("[data-cover-handle]")
        ? selectedId
        : (target.closest("[data-layer-id]")?.getAttribute("data-layer-id") ?? null);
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

    if (tool === "text" && !readOnly && event.button === 0) {
      placeLabel(screenToDoc(view, point));
      return;
    }

    if (draw.begin(point, event.pointerId, event.button, event.shiftKey)) {
      capture(event.pointerId);
      return;
    }

    if (!readOnly) {
      const handle = target.closest("[data-cover-handle]")?.getAttribute("data-cover-handle") as
        | CoverHandle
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
          lastBend: null,
          ...(handle === "bend" && layer.kind === "label" ? { bendChord: bendChordOf(layer) } : {}),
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
    if (draw.move(point, event.pointerId, event.shiftKey)) return;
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

    if (gesture.handle === "bend") {
      const chord = gesture.bendChord;
      if (chord !== undefined && gesture.layer.kind === "label") {
        const bend = bendFromPoint(chord, screenToDoc(view, point));
        gesture.lastBend = bend;
        editor.preview(replaceLayer(gesture.scene, gesture.id, { ...gesture.layer, bend }));
      }
      return;
    }

    const aspect =
      gesture.layer.kind === "picture" ||
      gesture.layer.kind === "label" ||
      (event.shiftKey && (CORNERS as readonly string[]).includes(gesture.handle));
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
    editor.preview(
      replaceLayer(
        gesture.scene,
        gesture.id,
        previewLabel(gesture.layer, gesture.box, next, gesture.handle)
      )
    );
  };

  const endGesture = (pointerId: number, commit: boolean) => {
    const gesture = gestureRef.current;
    if (gesture === null) return;
    gestureRef.current = null;
    release(pointerId);
    setGuides({ x: null, y: null });
    if (gesture.kind === "pan" || gesture.kind === "pinch") return;
    if (gesture.kind === "transform" && gesture.handle === "bend") {
      editor.preview(null);
      if (gesture.lastBend !== null) {
        editor.dispatch({ type: "update", id: gesture.id, patch: { bend: gesture.lastBend } });
      }
      return;
    }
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
    if (
      gesture.kind === "transform" &&
      gesture.layer.kind === "label" &&
      gesture.handle !== "rotate"
    ) {
      const label = gesture.layer;
      const box = fromTransformBox(gesture.lastBox);
      if (gesture.handle === "w" || gesture.handle === "e") {
        editor.dispatch({
          type: "update",
          id: gesture.id,
          patch: { x: box.x, width: gesture.lastBox.width, sizing: "fixed" },
        });
        return;
      }
      const factor = gesture.box.width > 0 ? gesture.lastBox.width / gesture.box.width : 1;
      editor.dispatch({
        type: "update",
        id: gesture.id,
        patch: {
          x: box.x,
          y: box.y,
          rotation: box.rotation,
          size: label.size * factor,
          sizing: label.sizing,
          ...(label.sizing === "fixed" ? { width: label.width * factor } : {}),
        },
      });
      return;
    }
    editor.dispatch({ type: "setBox", id: gesture.id, box: fromTransformBox(gesture.lastBox) });
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") touchesRef.current.delete(event.pointerId);
    if (draw.end(event.pointerId, true)) return;
    endGesture(event.pointerId, true);
  };

  const onPointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") touchesRef.current.delete(event.pointerId);
    if (draw.end(event.pointerId, false)) return;
    endGesture(event.pointerId, false);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest("[data-cover-label-editor]"))
      return;
    if (editingRef.current !== null) return;
    if (draw.onKeyDown(event)) return;
    if (tool === "text" && !readOnly && event.key === "Enter") {
      event.preventDefault();
      const viewport = viewportNow();
      placeLabel(screenToDoc(view, [viewport.width / 2, viewport.height / 2]));
      return;
    }
    if (event.key === "Escape") editor.dispatch({ type: "select", id: null });
  };

  const onDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (tool !== "select" || readOnly || editingRef.current !== null) return;
    const target = event.target as Element;
    // The two clicks can land on different nodes when a selection repaint
    // replaces a Layer's SVG; the common ancestor still sits in the layer tree.
    const inLayers = target.closest("[data-testid='cover-layers']") !== null;
    const id =
      target.closest("[data-layer-id]")?.getAttribute("data-layer-id") ??
      (inLayers ? selectedId : null);
    if (id !== null) beginEdit(id);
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

  const editingLabel =
    editingId === null ? undefined : scene.layers.find((layer) => layer.id === editingId);
  const edited = editingLabel?.kind === "label" ? editingLabel : undefined;

  const bendChord =
    selected?.kind === "label" && !selected.text.includes("\n") ? bendChordOf(selected) : null;
  const bendPoint =
    bendChord === null || selected?.kind !== "label"
      ? null
      : docToScreen(view, bendApex(bendChord, selected.bend));
  const crosshairScreen = draw.crosshair === null ? null : docToScreen(view, draw.crosshair);

  return (
    <div
      ref={rootRef}
      data-testid="cover-stage"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the stage takes focus so Escape clears the selection
      tabIndex={0}
      role="application"
      aria-label={t("cover.svg.stageLabel")}
      aria-describedby={crosshairScreen === null ? undefined : CROSSHAIR_HELP_ID}
      className={`relative h-full w-full touch-none overflow-hidden outline-none ${
        tool === "hand" ? "cursor-grab" : ""
      }`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onKeyDown={onKeyDown}
      onDoubleClick={onDoubleClick}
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
              {bendPoint !== null && (
                <g>
                  <rect
                    data-cover-handle="bend"
                    data-testid="cover-handle-bend"
                    aria-label={t("cover.svg.labelBend")}
                    className="fill-primary stroke-background cursor-ns-resize"
                    strokeWidth={1}
                    x={bendPoint[0] - HANDLE_SIZE / 2}
                    y={bendPoint[1] - HANDLE_SIZE / 2}
                    width={HANDLE_SIZE}
                    height={HANDLE_SIZE}
                  />
                  <rect
                    data-cover-handle="bend"
                    className="pointer-events-none fill-transparent pointer-coarse:pointer-events-auto"
                    x={bendPoint[0] - HIT_SIZE / 2}
                    y={bendPoint[1] - HIT_SIZE / 2}
                    width={HIT_SIZE}
                    height={HIT_SIZE}
                  />
                </g>
              )}
            </>
          )}
          {crosshairScreen !== null && (
            <g
              data-testid="cover-crosshair"
              transform={`translate(${crosshairScreen[0]} ${crosshairScreen[1]})`}
            >
              <path
                className="pointer-events-none stroke-primary"
                strokeWidth={1}
                d={`M ${-CROSSHAIR_ARM_PX} 0 H ${CROSSHAIR_ARM_PX} M 0 ${-CROSSHAIR_ARM_PX} V ${CROSSHAIR_ARM_PX}`}
              />
            </g>
          )}
        </g>
      </svg>
      {crosshairScreen !== null && (
        <span id={CROSSHAIR_HELP_ID} className="sr-only">
          {t("cover.svg.crosshair")}
        </span>
      )}
      {edited !== undefined && (
        <CoverLabelEditor
          key={edited.id}
          label={edited}
          draft={draft}
          view={view}
          onChange={onDraftChange}
          onFinish={finishEdit}
        />
      )}
    </div>
  );
}
