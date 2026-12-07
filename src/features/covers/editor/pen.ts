/**
 * The Cover stage's Pen draft: points in doc px and one curve flag for each
 * segment leading into a point. A draft is immutable state, so a click can
 * decide to close before it appends and a preview never mutates history.
 */

export type PenPoint = [number, number];

export interface PenDraft {
  points: PenPoint[];
  curves: boolean[];
}

export interface FinishedPen {
  points: PenPoint[];
  curves: boolean[];
  closed: boolean;
}

/** Starts a draft or appends a point whose incoming segment curves when `curved`. */
export function addPoint(draft: PenDraft | null, point: PenPoint, curved: boolean): PenDraft {
  if (draft === null) return { points: [[point[0], point[1]]], curves: [] };
  return {
    points: [...draft.points, [point[0], point[1]]],
    curves: [...draft.curves, curved],
  };
}

/** A line closes only from its third point onward, near where it started. */
export function closesAt(draft: PenDraft | null, point: PenPoint, tolerancePx: number): boolean {
  if (draft === null || draft.points.length < 3) return false;
  const first = draft.points[0];
  if (first === undefined) return false;
  return Math.hypot(point[0] - first[0], point[1] - first[1]) <= tolerancePx;
}

/** Ends a draft; a closed line gains a straight segment back to its first point. */
export function finish(draft: PenDraft | null, closed: boolean): FinishedPen | null {
  if (draft === null || draft.points.length < 2) return null;
  return {
    points: draft.points.map(([x, y]) => [x, y]),
    curves: closed ? [...draft.curves, false] : [...draft.curves],
    closed,
  };
}
