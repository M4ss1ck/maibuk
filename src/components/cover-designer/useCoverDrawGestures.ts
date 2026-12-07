/**
 * The Cover stage's drawing gestures. A drag previews its Line (or its cut)
 * through `editor.preview` and sends one editor action on pointerup, so a draft
 * never lands in history. All geometry is doc px at the scene's dpi.
 */

import { useRef } from "react";
import type { CoverEditor, CoverTool } from "@/features/covers/editor/cover-editor";
import { shapeOutline } from "@/features/covers/editor/geometry";
import {
  coverShapeFromDrag,
  eraseCoverLines,
  smoothCoverStroke,
} from "@/features/covers/editor/map-bridge";
import type { MapShape } from "@/features/covers/editor/map-types";
import { screenToDoc, type StageView } from "@/features/covers/editor/stage-view";
import type { CoverLine, CoverLineShape, CoverSceneV2 } from "@/features/covers/scene/v2";

const MM_PER_INCH = 25.4;
const ERASER_RADIUS_MM = 2;
/** CSS px per inch: the Eraser's reach is measured on screen, not on the printed Cover. */
const CSS_DPI = 96;
const PREVIEW_ID = "cover-draw-preview";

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

type DrawGesture = PathGesture | ShapeGesture;

function isPathGesture(gesture: DrawGesture): gesture is PathGesture {
  return gesture.kind === "pencil" || gesture.kind === "eraser";
}

export interface CoverDrawGestures {
  begin(screen: Point, pointerId: number, button: number, shiftKey: boolean): boolean;
  move(screen: Point, pointerId: number, shiftKey: boolean): boolean;
  end(pointerId: number, commit: boolean): boolean;
}

interface DrawGestureOptions {
  editor: CoverEditor;
  scene: CoverSceneV2;
  view: StageView;
  tool: CoverTool;
  readOnly: boolean;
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
}: DrawGestureOptions): CoverDrawGestures {
  const active = useRef<DrawGesture | null>(null);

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
                  PREVIEW_ID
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
        () => `${PREVIEW_ID}-cut`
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
            layers: [...gesture.scene.layers, shapeLine(shape, gesture.dpi, PREVIEW_ID)],
          }
    );
  };

  const begin: CoverDrawGestures["begin"] = (screen, pointerId, button, shiftKey) => {
    const kind = kindOf(tool);
    if (readOnly || kind === null || button !== 0 || active.current !== null) return false;
    const base: GestureBase = {
      pointerId,
      scene,
      dpi: scene.doc.dpi,
      zoom: view.zoom,
    };
    active.current =
      kind === "pencil" || kind === "eraser"
        ? { ...base, kind, points: [screenToDoc(view, screen)] }
        : {
            ...base,
            kind,
            start: screenToDoc(view, screen),
            end: screenToDoc(view, screen),
            constrain: shiftKey,
          };
    return true;
  };

  const move: CoverDrawGestures["move"] = (screen, pointerId, shiftKey) => {
    const gesture = active.current;
    if (gesture === null || gesture.pointerId !== pointerId) return false;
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

  return { begin, move, end };
}
