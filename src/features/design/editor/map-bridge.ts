import { faceAt, findFaces, type Face } from "@/features/design/editor/faces";
import { pourFill, reconcileFills } from "@/features/design/editor/fills";
import { eraseLines, shapeFromCorners } from "@/features/design/editor/geometry";
import type {
  MapElement,
  MapFillElement,
  MapLineElement,
  MapPoint,
  MapShape,
  ShapeKind,
} from "@/features/design/editor/map-types";
import type {
  DesignFill,
  DesignLayer,
  DesignLine,
  DesignLineShape,
  DesignScene,
} from "@/features/design/scene/model";

const MM_PER_INCH = 25.4;
const DUPLICATE_DISTANCE_MM = 0.05;
const SMOOTH_TOLERANCE_MM = 0.5;

type Point = [number, number];
type Offset = Point | { dx: number; dy: number };

function scaleOf(scene: DesignScene): number {
  return MM_PER_INCH / scene.doc.dpi;
}

function toMm([x, y]: Point, scale: number): MapPoint {
  return [x * scale, y * scale];
}

function toPx([x, y]: MapPoint, scale: number): Point {
  return [x / scale, y / scale];
}

function shapeToMap(shape: DesignLineShape, scale: number): MapShape {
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

function shapeFromMap(shape: MapShape, scale: number): DesignLineShape {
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

export function smoothCoverStroke(raw: readonly Point[], dpi: number): Point[] {
  const scale = MM_PER_INCH / dpi;
  const deduped = dropNearDuplicates(raw.map((point) => toMm(point, scale)));
  if (deduped.length < 2) return [];
  return simplify(deduped, SMOOTH_TOLERANCE_MM).map((point) => toPx(point, scale));
}

export function coverShapeFromDrag(
  kind: ShapeKind,
  start: Point,
  end: Point,
  constrain: boolean,
  dpi: number
): DesignLineShape | null {
  const scale = MM_PER_INCH / dpi;
  const shape = shapeFromCorners(kind, toMm(start, scale), toMm(end, scale), constrain);
  return shape === null ? null : shapeFromMap(shape, scale);
}

function lineToMap(layer: DesignLine, scale: number): MapLineElement {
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

function fillToMap(layer: DesignFill, scale: number): MapFillElement {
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

function otherToMap(layer: Exclude<DesignLayer, DesignLine | DesignFill>): MapElement {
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
    case "media":
      return {
        ...shared,
        kind: "image",
        assetRef: layer.kind === "media" ? layer.media : layer.image,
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

function toElements(scene: DesignScene, scale: number): MapElement[] {
  return scene.layers.map((layer) => {
    if (layer.kind === "line") return lineToMap(layer, scale);
    if (layer.kind === "fill") return fillToMap(layer, scale);
    return otherToMap(layer);
  });
}

function lineFromMap(element: MapLineElement, template: DesignLine, scale: number): DesignLine {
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
  original: DesignLayer | undefined,
  scale: number
): DesignFill {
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

function fromElements(
  elements: readonly MapElement[],
  scene: DesignScene,
  scale: number,
  source: readonly MapElement[],
  templates: ReadonlyMap<string, DesignLine>,
  fillFields: ReadonlyMap<string, DesignFill> = new Map()
): DesignScene {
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

export function pourDesignFill(
  scene: DesignScene,
  point: Point,
  color: string,
  makeId: () => string
): DesignScene {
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

export function reconcileDesignFills(
  before: DesignScene,
  edited: DesignScene,
  offset?: Offset
): DesignScene {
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
      .filter((layer): layer is DesignFill => layer.kind === "fill")
      .map((layer) => [layer.id, layer])
  );
  return fromElements(result, edited, scale, editedElements, new Map(), fillFields);
}

export function eraseDesignLines(
  scene: DesignScene,
  eraserPath: readonly Point[],
  radiusPx: number,
  makeId: () => string
): DesignScene {
  const scale = scaleOf(scene);
  const elements = toElements(scene, scale);
  const path = eraserPath.map((point) => toMm(point, scale));
  const radius = radiusPx * scale;
  const templates = new Map<string, DesignLine>();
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
    const template = scene.layers[index] as DesignLine;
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

export function designFillFaces(scene: DesignScene): Map<string, Face> {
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
