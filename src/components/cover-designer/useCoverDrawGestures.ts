/**
 * The Cover stage's drawing gestures. A drag previews its Line (or its cut)
 * through `editor.preview` and sends one editor action on pointerup, so a draft
 * never lands in history. All geometry is doc px at the scene's dpi.
 */

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  COVER_DRAFT_ID,
  type CoverEditor,
  type CoverTool,
} from "@/features/covers/editor/cover-editor";
import { shapeOutline } from "@/features/covers/editor/geometry";
import {
  coverShapeFromDrag,
  eraseCoverLines,
  smoothCoverStroke,
} from "@/features/covers/editor/map-bridge";
import { addPoint, closesAt, finish, type PenDraft } from "@/features/covers/editor/pen";
import type { MapShape } from "@/features/covers/editor/map-types";
import { screenToDoc, type StageView } from "@/features/covers/editor/stage-view";
import type { CoverLine, CoverLineShape, CoverSceneV2 } from "@/features/covers/scene/v2";

const MM_PER_INCH = 25.4;
const ERASER_RADIUS_MM = 2;
/** CSS px per inch: the Eraser's reach is measured on screen, not on the printed Cover. */
const CSS_DPI = 96;
/** A Pen click this close to its first point, in screen px, closes the line. */
const CLOSE_DISTANCE_PX = 8;
const CROSSHAIR_STEP_MM = 1;
const CROSSHAIR_FAR_STEP_MM = 10;

type Point = [number, number];
type ShapeKind = CoverLineShape["kind"];

interface GestureBase {
  pointerId: number;
  scene: CoverSceneV2;
  dpi: number;
  zoom: number;
}

interface PathGesture extends GestureBase {
  kind: "pencil" | "eraser";
  points: Point[];
}

interface ShapeGesture extends GestureBase {
  kind: ShapeKind;
  start: Point;
  end: Point;
  constrain: boolean;
}

/** A Pen or Bucket click: the action happens on pointerdown, capture keeps drag off it. */
interface ClickGesture extends GestureBase {
  kind: "click";
}

type DrawGesture = PathGesture | ShapeGesture | ClickGesture;

function isPathGesture(gesture: DrawGesture): gesture is PathGesture {
  return gesture.kind === "pencil" || gesture.kind === "eraser";
}

function aimsWithCrosshair(tool: CoverTool): boolean {
  return tool === "pen" || tool === "bucket";
}

export interface CoverDrawGestures {
  begin(screen: Point, pointerId: number, button: number, shiftKey: boolean): boolean;
  move(screen: Point, pointerId: number, shiftKey: boolean): boolean;
  end(pointerId: number, commit: boolean): boolean;
  /** The Pen's and Bucket's keyboard aim, in doc px, or null for other tools. */
  crosshair: Point | null;
  /** Returns true when the key aimed, added a point, poured, or cancelled a draft. */
  onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>): boolean;
}

interface DrawGestureOptions {
  editor: CoverEditor;
  scene: CoverSceneV2;
  view: StageView;
  tool: CoverTool;
  readOnly: boolean;
  bucketColor: string;
}

function kindOf(tool: CoverTool): DrawGesture["kind"] | null {
  switch (tool) {
    case "pencil":
    case "eraser":
    case "ellipse":
    case "rectangle":
    case "polygon":
      return tool;
    default:
      return null;
  }
}

function strokeOf(dpi: number): { color: string; width: number } {
  return { color: "#000000", width: Math.max(1, Math.round((dpi / 72) * 2)) };
}

function newLine(
  dpi: number,
  points: Point[],
  curves: boolean[],
  closed: boolean,
  shape: CoverLineShape | undefined,
  id: string
): CoverLine {
  return {
    id,
    name: "Line",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "line",
    points,
    closed,
    curves,
    ...(shape === undefined ? {} : { shape }),
    stroke: strokeOf(dpi),
  };
}

/** The exact Shape's outline, converted from page mm back to doc px. */
function shapeLine(shape: CoverLineShape, dpi: number, id: string): CoverLine {
  const scale = MM_PER_INCH / dpi;
  const mapShape: MapShape = {
    kind: shape.kind,
    cx: shape.cx * scale,
    cy: shape.cy * scale,
    width: shape.width * scale,
    height: shape.height * scale,
    rotation: shape.rotation,
    sides: shape.sides,
    cornerRadius: shape.cornerRadius * scale,
  };
  const outline = shapeOutline(mapShape);
  return newLine(
    dpi,
    outline.points.map(([x, y]): Point => [x / scale, y / scale]),
    [...outline.curves],
    true,
    shape,
    id
  );
}

/** 2mm on screen, expressed in doc px, so the Eraser keeps its reach at any zoom. */
function eraserRadius(zoom: number): number {
  return (ERASER_RADIUS_MM * CSS_DPI) / MM_PER_INCH / zoom;
}

export function useCoverDrawGestures({
  editor,
  scene,
  view,
  tool,
  readOnly,
  bucketColor,
}: DrawGestureOptions): CoverDrawGestures {
  const active = useRef<DrawGesture | null>(null);
  const draftRef = useRef<PenDraft | null>(null);
  /** The pointer's hover position replaces the crosshair in the draft preview. */
  const pointerRef = useRef<Point | null>(null);
  const [crosshair, setCrosshair] = useState<Point | null>(null);
  // The key handler reads the ref, so rapid arrows cannot act on a stale render.
  const crosshairRef = useRef<Point | null>(null);

  const setAimPoint = (next: Point | null) => {
    crosshairRef.current = next;
    setCrosshair(next);
  };

  useEffect(() => {
    if (draftRef.current !== null || pointerRef.current !== null) editor.preview(null);
    draftRef.current = null;
    pointerRef.current = null;
    setAimPoint(
      aimsWithCrosshair(tool) && !readOnly ? [scene.doc.width / 2, scene.doc.height / 2] : null
    );
  }, [editor, tool, readOnly, scene.doc.width, scene.doc.height]);

  /** Previews the draft, with one extra segment to the pointer or crosshair. */
  const previewDraft = (aim: Point | null) => {
    const draft = draftRef.current;
    if (draft === null) {
      editor.preview(null);
      return;
    }
    const points = [...draft.points];
    const curves = [...draft.curves];
    const last = points[points.length - 1];
    if (aim !== null && (last === undefined || aim[0] !== last[0] || aim[1] !== last[1])) {
      points.push([aim[0], aim[1]]);
      curves.push(false);
    }
    if (points.length < 2) {
      editor.preview(null);
      return;
    }
    // `editor.scene` shows the last preview, so drop its line before drawing
    // the next one; otherwise a draft accumulates one ghost Line per key.
    const shown = editor.scene;
    editor.preview({
      ...shown,
      layers: [
        ...shown.layers.filter((layer) => layer.id !== COVER_DRAFT_ID),
        newLine(shown.doc.dpi, points, curves, false, undefined, COVER_DRAFT_ID),
      ],
    });
  };

  const cancelPen = () => {
    draftRef.current = null;
    pointerRef.current = null;
    editor.preview(null);
  };

  const commitLine = (done: { points: Point[]; curves: boolean[]; closed: boolean }) => {
    editor.dispatch({
      type: "add",
      layer: newLine(
        scene.doc.dpi,
        done.points,
        done.curves,
        done.closed,
        undefined,
        crypto.randomUUID()
      ),
    });
  };

  const addPenPoint = (point: Point, curved: boolean) => {
    const draft = draftRef.current;
    const tolerance = CLOSE_DISTANCE_PX / (view.zoom > 0 ? view.zoom : 1);
    if (closesAt(draft, point, tolerance)) {
      const done = finish(draft, true);
      cancelPen();
      if (done !== null) commitLine(done);
      return;
    }
    draftRef.current = addPoint(draft, point, curved);
    pointerRef.current = [point[0], point[1]];
    previewDraft(pointerRef.current);
  };

  const pour = (point: Point) => {
    editor.dispatch({ type: "pour", point: [point[0], point[1]], color: bucketColor });
  };

  const moveCrosshair = (dx: number, dy: number) => {
    const current = crosshairRef.current;
    if (current === null) return;
    const next: Point = [current[0] + dx, current[1] + dy];
    setAimPoint(next);
    pointerRef.current = null;
    if (tool === "pen") previewDraft(next);
  };

  const onKeyDown: CoverDrawGestures["onKeyDown"] = (event) => {
    const aim = crosshairRef.current;
    if (readOnly || !aimsWithCrosshair(tool) || aim === null) return false;
    const stepMm = event.shiftKey ? CROSSHAIR_FAR_STEP_MM : CROSSHAIR_STEP_MM;
    const step = (stepMm * scene.doc.dpi) / MM_PER_INCH;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveCrosshair(-step, 0);
      return true;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveCrosshair(step, 0);
      return true;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      moveCrosshair(0, -step);
      return true;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveCrosshair(0, step);
      return true;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      pointerRef.current = null;
      if (tool === "bucket") pour(aim);
      else addPenPoint(aim, event.shiftKey);
      return true;
    }
    if (event.key === "Backspace" && tool === "pen" && draftRef.current !== null) {
      event.preventDefault();
      const draft = draftRef.current;
      draftRef.current =
        draft.points.length <= 1
          ? null
          : { points: draft.points.slice(0, -1), curves: draft.curves.slice(0, -1) };
      if (draftRef.current === null) cancelPen();
      else previewDraft(pointerRef.current);
      return true;
    }
    // Escape keeps the open line, as the Map Pen does; a one-point draft draws nothing.
    if (event.key === "Escape" && tool === "pen" && draftRef.current !== null) {
      event.preventDefault();
      const done = finish(draftRef.current, false);
      cancelPen();
      if (done !== null) commitLine(done);
      return true;
    }
    return false;
  };

  const previewPath = (gesture: PathGesture) => {
    if (gesture.kind === "pencil") {
      const points = smoothCoverStroke(gesture.points, gesture.dpi);
      editor.preview(
        points.length < 2
          ? null
          : {
              ...gesture.scene,
              layers: [
                ...gesture.scene.layers,
                newLine(
                  gesture.dpi,
                  points,
                  points.slice(1).map(() => true),
                  false,
                  undefined,
                  COVER_DRAFT_ID
                ),
              ],
            }
      );
      return;
    }
    if (gesture.points.length < 2) {
      editor.preview(null);
      return;
    }
    editor.preview(
      eraseCoverLines(
        gesture.scene,
        gesture.points,
        eraserRadius(gesture.zoom),
        () => `${COVER_DRAFT_ID}-cut`
      )
    );
  };

  const previewShape = (gesture: ShapeGesture) => {
    const shape = coverShapeFromDrag(
      gesture.kind,
      gesture.start,
      gesture.end,
      gesture.constrain,
      gesture.dpi
    );
    editor.preview(
      shape === null
        ? null
        : {
            ...gesture.scene,
            layers: [...gesture.scene.layers, shapeLine(shape, gesture.dpi, COVER_DRAFT_ID)],
          }
    );
  };

  const begin: CoverDrawGestures["begin"] = (screen, pointerId, button, shiftKey) => {
    if (readOnly || button !== 0) return false;
    // A click gesture from a missed pointerup must not block the next point.
    if (active.current !== null && active.current.kind !== "click") return false;
    const point = screenToDoc(view, screen);
    if (aimsWithCrosshair(tool)) {
      active.current = {
        kind: "click",
        pointerId,
        scene,
        dpi: scene.doc.dpi,
        zoom: view.zoom,
      };
      if (tool === "pen") addPenPoint(point, shiftKey);
      else pour(point);
      return true;
    }
    const kind = kindOf(tool);
    if (kind === null) return false;
    const base: GestureBase = {
      pointerId,
      scene,
      dpi: scene.doc.dpi,
      zoom: view.zoom,
    };
    active.current =
      kind === "pencil" || kind === "eraser"
        ? { ...base, kind, points: [point] }
        : {
            ...base,
            kind,
            start: point,
            end: point,
            constrain: shiftKey,
          };
    return true;
  };

  const move: CoverDrawGestures["move"] = (screen, pointerId, shiftKey) => {
    const gesture = active.current;
    if (gesture?.kind === "click") {
      if (tool === "pen" && !readOnly) {
        pointerRef.current = screenToDoc(view, screen);
        previewDraft(pointerRef.current);
      }
      return true;
    }
    if (gesture === null) {
      if (tool === "pen" && !readOnly) {
        pointerRef.current = screenToDoc(view, screen);
        previewDraft(pointerRef.current);
      }
      return false;
    }
    if (gesture.pointerId !== pointerId) return false;
    const point = screenToDoc(view, screen);
    if (isPathGesture(gesture)) {
      const last = gesture.points[gesture.points.length - 1];
      if (last === undefined || point[0] !== last[0] || point[1] !== last[1]) {
        gesture.points.push(point);
      }
      previewPath(gesture);
    } else {
      gesture.end = point;
      gesture.constrain = shiftKey;
      previewShape(gesture);
    }
    return true;
  };

  const end: CoverDrawGestures["end"] = (pointerId, commit) => {
    const gesture = active.current;
    if (gesture === null || gesture.pointerId !== pointerId) return false;
    active.current = null;
    if (gesture.kind === "click") return true;
    editor.preview(null);
    if (!commit) return true;

    if (isPathGesture(gesture)) {
      if (gesture.kind === "pencil") {
        const points = smoothCoverStroke(gesture.points, gesture.dpi);
        if (points.length < 2) return true;
        editor.dispatch({
          type: "add",
          layer: newLine(
            gesture.dpi,
            points,
            points.slice(1).map(() => true),
            false,
            undefined,
            crypto.randomUUID()
          ),
        });
      } else {
        if (gesture.points.length < 2) return true;
        editor.dispatch({
          type: "erase",
          path: gesture.points,
          radius: eraserRadius(gesture.zoom),
        });
      }
      return true;
    }

    const shape = coverShapeFromDrag(
      gesture.kind,
      gesture.start,
      gesture.end,
      gesture.constrain,
      gesture.dpi
    );
    if (shape === null) return true;
    editor.dispatch({
      type: "add",
      layer: shapeLine(shape, gesture.dpi, crypto.randomUUID()),
    });
    return true;
  };

  return { begin, move, end, crosshair, onKeyDown };
}
