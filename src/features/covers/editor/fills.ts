import { deepestPoint, faceAt, findFaces, type Face } from "@/features/covers/editor/faces";
import {
  isAreaFill,
  type MapElement,
  type MapFillElement,
  type MapLineElement,
  type MapPoint,
} from "@/features/covers/editor/map-types";

export type MakeFill = (anchor: MapPoint, color: string) => MapFillElement;

const KINDS_DRAWN_OVER_A_FILL: ReadonlySet<string> = new Set(["line", "stamp", "label"]);

function isFill(element: MapElement): element is MapFillElement {
  return element.kind === "fill";
}

function linesOf(elements: readonly MapElement[]): MapLineElement[] {
  return elements.filter((element): element is MapLineElement => element.kind === "line");
}

export function fillInsertionIndex(elements: readonly MapElement[]): number {
  const first = elements.findIndex((element) => KINDS_DRAWN_OVER_A_FILL.has(element.kind));
  let at = first === -1 ? elements.length : first;
  elements.forEach((element, index) => {
    if (isFill(element) && index >= at) at = index + 1;
  });
  return at;
}

export function insertFill(elements: readonly MapElement[], fill: MapFillElement): MapElement[] {
  const at = fillInsertionIndex(elements);
  return [...elements.slice(0, at), fill, ...elements.slice(at)];
}

export function pourFill(
  elements: MapElement[],
  point: MapPoint,
  color: string,
  makeFill: MakeFill
): MapElement[] {
  const faces = findFaces(linesOf(elements));
  const face = faceAt(faces, point);
  if (face === null) return elements;

  const existing = elements.findIndex(
    (element) => isFill(element) && !isAreaFill(element) && faceAt(faces, element.anchor) === face
  );
  if (existing !== -1) {
    const current = elements[existing];
    if (current.locked || (current.kind === "fill" && current.content.color === color)) {
      return elements;
    }
    return elements.map((element, index) =>
      index === existing && isFill(element)
        ? { ...element, content: { ...element.content, color } }
        : element
    );
  }

  const fill = makeFill(deepestPoint(face), color);
  return insertFill(elements, fill);
}

interface FillMove {
  fill: MapFillElement;
  beforeFace: Face | null;
  afterFace: Face;
}

interface FillCopy {
  originalId: string;
  fill: MapFillElement;
}

function samePoint(a: MapPoint, b: MapPoint): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

const RING_TOLERANCE_MM = 0.02;

function sameRing(ring: readonly MapPoint[], other: readonly MapPoint[], dx = 0, dy = 0): boolean {
  if (ring.length !== other.length) return false;
  const corners = other.slice(0, -1);
  return ring
    .slice(0, -1)
    .every(([x, y]) =>
      corners.some(
        ([ox, oy]) =>
          Math.abs(x + dx - ox) <= RING_TOLERANCE_MM && Math.abs(y + dy - oy) <= RING_TOLERANCE_MM
      )
    );
}

export interface FillTranslation {
  dx: number;
  dy: number;
}

function followMove(
  anchor: MapPoint,
  facesBefore: readonly Face[],
  facesAfter: readonly Face[],
  offset: FillTranslation
): MapPoint {
  const face = faceAt(facesBefore, anchor);
  if (face === null) return anchor;
  const { dx, dy } = offset;
  const moved = facesAfter.find(
    (after) => after.holes.length === face.holes.length && sameRing(face.outer, after.outer, dx, dy)
  );
  if (moved !== undefined) return [anchor[0] + dx, anchor[1] + dy];
  const stayed = facesAfter.find((after) => sameRing(face.outer, after.outer));
  if (stayed !== undefined && faceAt(facesAfter, anchor) !== stayed) return deepestPoint(stayed);
  return anchor;
}

function areaOf(face: Face | null): number {
  return face === null ? -1 : face.area;
}

function copyId(originalId: string, used: Set<string>): string {
  let n = 2;
  while (used.has(`${originalId}-${n}`)) n++;
  const id = `${originalId}-${n}`;
  used.add(id);
  return id;
}

export function reconcileFills(
  before: MapElement[],
  edited: MapElement[],
  offset?: FillTranslation
): MapElement[] {
  if (!before.some(isFill) && !edited.some(isFill)) return edited;

  const facesBefore = findFaces(linesOf(before));
  const facesAfter = findFaces(linesOf(edited));
  const beforeFills = before
    .filter(isFill)
    .filter((fill) => !isAreaFill(fill))
    .map((fill) => ({
      fill,
      face: faceAt(facesBefore, fill.anchor),
    }));
  const beforeFaces = new Map(beforeFills.map((entry) => [entry.fill.id, entry.face]));

  let after = edited;
  if (offset !== undefined) {
    let carried = false;
    const next = edited.map((element) => {
      if (!isFill(element) || isAreaFill(element)) return element;
      const anchor = followMove(element.anchor, facesBefore, facesAfter, offset);
      if (samePoint(anchor, element.anchor)) return element;
      carried = true;
      return { ...element, anchor };
    });
    if (carried) after = next;
  }

  const moves: FillMove[] = [];
  for (const element of after) {
    if (!isFill(element) || isAreaFill(element)) continue;
    const afterFace = faceAt(facesAfter, element.anchor);
    if (afterFace === null) continue;
    const beforeFace = beforeFaces.has(element.id)
      ? (beforeFaces.get(element.id) ?? null)
      : faceAt(facesBefore, element.anchor);
    moves.push({ fill: element, beforeFace, afterFace });
  }

  const winners = new Map<Face, FillMove>();
  for (const move of moves) {
    const current = winners.get(move.afterFace);
    if (current === undefined || areaOf(move.beforeFace) > areaOf(current.beforeFace)) {
      winners.set(move.afterFace, move);
    }
  }
  const kept = moves.filter((move) => winners.get(move.afterFace) === move);
  const keptFills = new Set(kept.map((move) => move.fill));

  let changed = after !== edited;
  const anchors = new Map<string, MapPoint>();
  for (const move of kept) {
    const anchor = deepestPoint(move.afterFace);
    if (!samePoint(anchor, move.fill.anchor)) {
      anchors.set(move.fill.id, anchor);
      changed = true;
    }
  }

  const result: MapElement[] = [];
  for (const element of after) {
    if (!isFill(element) || isAreaFill(element)) {
      result.push(element);
      continue;
    }
    if (!keptFills.has(element)) {
      changed = true;
      continue;
    }
    const anchor = anchors.get(element.id);
    result.push(anchor === undefined ? element : { ...element, anchor });
  }

  const filled = new Set(kept.map((move) => move.afterFace));
  const usedIds = new Set(result.map((element) => element.id));
  const copies: FillCopy[] = [];
  for (const face of facesAfter) {
    if (filled.has(face)) continue;
    const point = deepestPoint(face);
    const beforeFace = faceAt(facesBefore, point);
    if (beforeFace === null) continue;
    const original = beforeFills.find(
      (entry) => entry.face === beforeFace && usedIds.has(entry.fill.id)
    );
    if (original === undefined) continue;
    copies.push({
      originalId: original.fill.id,
      fill: { ...original.fill, id: copyId(original.fill.id, usedIds), anchor: point },
    });
  }

  const inserted = new Map<string, number>();
  for (const copy of copies) {
    changed = true;
    const originalIndex = result.findIndex((element) => element.id === copy.originalId);
    const at = inserted.has(copy.originalId)
      ? (inserted.get(copy.originalId) as number) + 1
      : originalIndex === -1
        ? result.length
        : originalIndex + 1;
    result.splice(at, 0, copy.fill);
    inserted.set(copy.originalId, at);
  }

  return changed ? result : edited;
}
