/**
 * Bridge between a Cover scene v2 (doc px at `doc.dpi`) and the copied Map
 * modules (page millimetres). The Map rules stay in one place; this module only
 * converts points, shapes, and layers in and out, and keeps the Cover ids,
 * layer order, and fields that the Map elements do not carry.
 */

import { faceAt, findFaces, type Face } from "@/features/covers/editor/faces";
import { pourFill, reconcileFills } from "@/features/covers/editor/fills";
import { eraseLines, shapeFromCorners } from "@/features/covers/editor/geometry";
import type {
  MapElement,
  MapFillElement,
  MapLineElement,
  MapPoint,
  MapShape,
  ShapeKind,
} from "@/features/covers/editor/map-types";
import type {
  CoverFill,
  CoverLayer,
  CoverLine,
  CoverLineShape,
  CoverSceneV2,
} from "@/features/covers/scene/v2";

const MM_PER_INCH = 25.4;
/** A Pencil point closer than this to the previous one is the same point, in mm. */
const DUPLICATE_DISTANCE_MM = 0.05;
/** Ramer-Douglas-Peucker tolerance for a Pencil stroke, in mm. */
const SMOOTH_TOLERANCE_MM = 0.5;

type Point = [number, number];
type Offset = Point | { dx: number; dy: number };

function scaleOf(scene: CoverSceneV2): number {
  return MM_PER_INCH / scene.doc.dpi;
}

function toMm([x, y]: Point, scale: number): MapPoint {
  return [x * scale, y * scale];
}

function toPx([x, y]: MapPoint, scale: number): Point {
  return [x / scale, y / scale];
}

function shapeToMap(shape: CoverLineShape, scale: number): MapShape {
  return {
    kind: shape.kind,
    cx: shape.cx * scale,
    cy: shape.cy * scale,
    width: shape.width * scale,
    height: shape.height * scale,
    rotation: shape.rotation,
    sides: shape.sides,
    cornerRadius: shape.cornerRadius * scale,
  };
}

function shapeFromMap(shape: MapShape, scale: number): CoverLineShape {
  return {
    kind: shape.kind,
    cx: shape.cx / scale,
    cy: shape.cy / scale,
    width: shape.width / scale,
    height: shape.height / scale,
    rotation: shape.rotation,
    sides: shape.sides,
    cornerRadius: shape.cornerRadius / scale,
  };
}

function distance(a: MapPoint, b: MapPoint): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** The squared distance from `point` to the nearest spot on segment `a`-`b`. */
function squaredSegmentDistance(point: MapPoint, a: MapPoint, b: MapPoint): number {
  let x = a[0];
  let y = a[1];
  const dx = b[0] - x;
  const dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((point[0] - x) * dx + (point[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  const px = point[0] - x;
  const py = point[1] - y;
  return px * px + py * py;
}

/** Drops each point that sits on the same spot as the point before it. */
function dropNearDuplicates(points: readonly MapPoint[]): MapPoint[] {
  const kept: MapPoint[] = [];
  for (const point of points) {
    const last = kept[kept.length - 1];
    if (last === undefined || distance(point, last) >= DUPLICATE_DISTANCE_MM) {
      kept.push([point[0], point[1]]);
    }
  }
  return kept;
}

/** Ramer-Douglas-Peucker, without recursion, so a long stroke cannot overflow the stack. */
function simplify(points: readonly MapPoint[], tolerance: number): MapPoint[] {
  if (points.length <= 2) return points.map((point) => [point[0], point[1]]);

  const toleranceSquared = tolerance * tolerance;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const segments: [number, number][] = [[0, points.length - 1]];
  while (segments.length > 0) {
    const [start, end] = segments.pop() as [number, number];
    let farthest = 0;
    let farthestIndex = -1;
    for (let index = start + 1; index < end; index++) {
      const squared = squaredSegmentDistance(points[index], points[start], points[end]);
      if (squared > farthest) {
        farthest = squared;
        farthestIndex = index;
      }
    }
    if (farthest > toleranceSquared && farthestIndex !== -1) {
      keep[farthestIndex] = 1;
      segments.push([start, farthestIndex], [farthestIndex, end]);
    }
  }

  return points.filter((_point, index) => keep[index] === 1).map((point) => [point[0], point[1]]);
}

/**
 * Turns a raw Cover Pencil stroke into the points a Line keeps: the Map
 * tolerance applies in page millimetres, so dpi never changes what the hand
 * meant as a straight stretch. A click without movement returns no points.
 */
export function smoothCoverStroke(raw: readonly Point[], dpi: number): Point[] {
  const scale = MM_PER_INCH / dpi;
  const deduped = dropNearDuplicates(raw.map((point) => toMm(point, scale)));
  if (deduped.length < 2) return [];
  return simplify(deduped, SMOOTH_TOLERANCE_MM).map((point) => toPx(point, scale));
}

/** The Shape a Cover drag from `start` to `end` draws, with Shift squaring its box. */
export function coverShapeFromDrag(
  kind: ShapeKind,
  start: Point,
  end: Point,
  constrain: boolean,
  dpi: number
): CoverLineShape | null {
  const scale = MM_PER_INCH / dpi;
  const shape = shapeFromCorners(kind, toMm(start, scale), toMm(end, scale), constrain);
  return shape === null ? null : shapeFromMap(shape, scale);
}

function lineToMap(layer: CoverLine, scale: number): MapLineElement {
  const map: MapLineElement = {
    id: layer.id,
    name: layer.name,
    hidden: layer.hidden,
    locked: layer.locked,
    kind: "line",
    points: layer.points.map((point) => toMm(point, scale)),
    style: "plain",
    enclosesFills: !layer.hidden,
    closed: layer.closed,
    curves: [...layer.curves],
    roughened: false,
  };
  if (layer.shape !== undefined) map.shape = shapeToMap(layer.shape, scale);
  if (layer.convertedFrom !== undefined) map.convertedFrom = layer.convertedFrom;
  return map;
}

function fillToMap(layer: CoverFill, scale: number): MapFillElement {
  return {
    id: layer.id,
    name: layer.name,
    hidden: layer.hidden,
    locked: layer.locked,
    kind: "fill",
    anchor: toMm(layer.anchor, scale),
    content: { color: layer.color },
  };
}

/**
 * A Cover layer that is neither a line nor a Fill has no Map counterpart; it
 * stands in the elements array only to keep its place. The kinds chosen are
 * the ones `fillInsertionIndex` draws over, so a new Fill lands in the same
 * spot it would in a Map document. `fromElements` hands the original layer
 * back untouched.
 */
function otherToMap(layer: Exclude<CoverLayer, CoverLine | CoverFill>): MapElement {
  const shared = {
    id: layer.id,
    name: layer.name,
    hidden: layer.hidden,
    locked: layer.locked,
  };
  switch (layer.kind) {
    case "label":
      return {
        ...shared,
        kind: "label",
        text: layer.text,
        x: 0,
        y: 0,
        rotation: 0,
        width: 0,
        sizing: "auto",
        bend: 0,
        font: "pdf",
        size: 0,
        letterSpacing: 0,
        halo: 0,
      };
    case "picture":
      return {
        ...shared,
        kind: "image",
        assetRef: layer.image,
        transform: { x: 0, y: 0, size: 0, rotation: 0 },
        opacity: 1,
        exportable: true,
      };
    case "shape":
      return {
        ...shared,
        kind: "stamp",
        stampRef: "base:marker",
        transform: { x: 0, y: 0, size: 0, rotation: 0 },
      };
  }
}

function toElements(scene: CoverSceneV2, scale: number): MapElement[] {
  return scene.layers.map((layer) => {
    if (layer.kind === "line") return lineToMap(layer, scale);
    if (layer.kind === "fill") return fillToMap(layer, scale);
    return otherToMap(layer);
  });
}

function lineFromMap(element: MapLineElement, template: CoverLine, scale: number): CoverLine {
  return {
    ...template,
    id: element.id,
    points: element.points.map((point) => toPx(point, scale)),
    closed: element.closed,
    curves: [...element.curves],
    shape: element.shape === undefined ? undefined : shapeFromMap(element.shape, scale),
    convertedFrom: element.convertedFrom,
  };
}

function fillFromMap(
  element: MapFillElement,
  original: CoverLayer | undefined,
  scale: number
): CoverFill {
  const previous = original?.kind === "fill" ? original : undefined;
  return {
    id: element.id,
    name: element.name,
    opacity: previous?.opacity ?? 1,
    locked: previous?.locked ?? false,
    hidden: previous?.hidden ?? false,
    kind: "fill",
    anchor: toPx(element.anchor, scale),
    color: element.content.color ?? "#000000",
  };
}

/** Copies the scene with `elements` written back as Cover Layers. */
function fromElements(
  elements: readonly MapElement[],
  scene: CoverSceneV2,
  scale: number,
  source: readonly MapElement[],
  templates: ReadonlyMap<string, CoverLine>,
  fillFields: ReadonlyMap<string, CoverFill> = new Map()
): CoverSceneV2 {
  const layerOf = new Map(source.map((element, index) => [element, scene.layers[index]]));
  const layerById = new Map(scene.layers.map((layer) => [layer.id, layer]));
  return {
    ...scene,
    layers: elements.map((element) => {
      const untouched = layerOf.get(element);
      if (untouched !== undefined) return untouched;
      if (element.kind === "line") {
        const template = templates.get(element.id) ?? layerById.get(element.id);
        if (template?.kind !== "line")
          throw new Error(`Cover line ${element.id} has no source layer`);
        return lineFromMap(element, template, scale);
      }
      if (element.kind === "fill") {
        return fillFromMap(element, fillFields.get(element.id) ?? layerById.get(element.id), scale);
      }
      throw new Error(`Unsupported Cover Map element ${element.kind}`);
    }),
  };
}

/** Pours a solid Fill into the face `point` falls in, in doc px. */
export function pourCoverFill(
  scene: CoverSceneV2,
  point: Point,
  color: string,
  makeId: () => string
): CoverSceneV2 {
  const scale = scaleOf(scene);
  const elements = toElements(scene, scale);
  const poured = pourFill(elements, toMm(point, scale), color, (anchor, fillColor) => ({
    id: makeId(),
    name: "Fill",
    hidden: false,
    locked: false,
    kind: "fill",
    anchor: [anchor[0], anchor[1]],
    content: { color: fillColor },
  }));
  if (poured === elements) return scene;
  return fromElements(poured, scene, scale, elements, new Map());
}

/**
 * Keeps the after-scene's Fills on their faces. `offset` is a move of the Lines
 * in doc px, as `[dx, dy]` or `{ dx, dy }`; it carries a Fill whose face moved
 * whole. An edit that changes no Fill returns `edited` itself.
 */
export function reconcileCoverFills(
  before: CoverSceneV2,
  edited: CoverSceneV2,
  offset?: Offset
): CoverSceneV2 {
  const scale = scaleOf(before);
  const beforeElements = toElements(before, scale);
  const editedElements = toElements(edited, scale);
  const translation =
    offset === undefined
      ? undefined
      : Array.isArray(offset)
        ? { dx: offset[0] * scale, dy: offset[1] * scale }
        : { dx: offset.dx * scale, dy: offset.dy * scale };
  const result = reconcileFills(beforeElements, editedElements, translation);
  if (result === editedElements) return edited;
  const fillFields = new Map(
    before.layers
      .filter((layer): layer is CoverFill => layer.kind === "fill")
      .map((layer) => [layer.id, layer])
  );
  return fromElements(result, edited, scale, editedElements, new Map(), fillFields);
}

/**
 * Erases every unlocked, visible Line with the eraser path, then reconciles
 * Fills against the scene before the cut. `radiusPx` and the path are doc px.
 */
export function eraseCoverLines(
  scene: CoverSceneV2,
  eraserPath: readonly Point[],
  radiusPx: number,
  makeId: () => string
): CoverSceneV2 {
  const scale = scaleOf(scene);
  const elements = toElements(scene, scale);
  const path = eraserPath.map((point) => toMm(point, scale));
  const radius = radiusPx * scale;
  const templates = new Map<string, CoverLine>();
  const erased: MapElement[] = [];
  let touched = false;

  elements.forEach((element, index) => {
    if (element.kind !== "line" || element.hidden || element.locked) {
      erased.push(element);
      return;
    }
    const pieces = eraseLines(element, path, radius);
    if (pieces === null) {
      erased.push(element);
      return;
    }
    touched = true;
    const template = scene.layers[index] as CoverLine;
    pieces.forEach((piece, pieceIndex) => {
      const id = pieceIndex === 0 ? element.id : makeId();
      if (pieceIndex !== 0) templates.set(id, template);
      const convertedFrom = element.shape?.kind ?? element.convertedFrom;
      const next: MapLineElement = {
        id,
        name: element.name,
        hidden: element.hidden,
        locked: element.locked,
        kind: "line",
        style: element.style,
        enclosesFills: element.enclosesFills,
        points: piece.points,
        curves: [...piece.curves],
        closed: false,
        roughened: false,
      };
      if (convertedFrom !== undefined) next.convertedFrom = convertedFrom;
      erased.push(next);
    });
  });

  if (!touched) return scene;
  const result = reconcileFills(elements, erased);
  return fromElements(result, scene, scale, elements, templates);
}

/** The face each Fill's anchor sits in, with its rings in doc px. */
export function coverFillFaces(scene: CoverSceneV2): Map<string, Face> {
  const scale = scaleOf(scene);
  const elements = toElements(scene, scale);
  const faces = findFaces(
    elements.filter((element): element is MapLineElement => element.kind === "line")
  );
  const inPx = (face: Face): Face => ({
    outer: face.outer.map((point) => toPx(point, scale)),
    holes: face.holes.map((ring) => ring.map((point) => toPx(point, scale))),
    area: face.area / (scale * scale),
  });
  const result = new Map<string, Face>();
  for (const element of elements) {
    if (element.kind !== "fill") continue;
    const face = faceAt(faces, element.anchor);
    if (face !== null) result.set(element.id, inPx(face));
  }
  return result;
}
