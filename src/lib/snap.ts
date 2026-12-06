export interface SnapResult {
  /** Amount to add to the moving object's coordinate to align it to `line`. */
  delta: number;
  /** The target guide line the object snapped to. */
  line: number;
}

/**
 * Find the smallest adjustment that aligns any of `positions` (candidate edges
 * or centers of the moving object) to any of `targets` (guide lines), provided
 * it is within `threshold`. Returns null when nothing is close enough.
 */
export function snapAxis(
  positions: number[],
  targets: number[],
  threshold: number
): SnapResult | null {
  let best: SnapResult | null = null;
  for (const p of positions) {
    for (const t of targets) {
      const delta = t - p;
      if (
        Math.abs(delta) <= threshold &&
        (best === null || Math.abs(delta) < Math.abs(best.delta))
      ) {
        best = { delta, line: t };
      }
    }
  }
  return best;
}

/** The position and size of a box to snap, in flow units. */
export interface SnapBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Which edges of a box take part in snapping on one axis. */
export type SnapEdge = "start" | "center" | "end";

/** The adjustment to apply and the guide line matched on each axis. */
export interface BoxSnap {
  dx: number;
  dy: number;
  guideX: number | null;
  guideY: number | null;
}

function edgePositions(box: SnapBox, axis: "x" | "y", edges: SnapEdge[]): number[] {
  const start = axis === "x" ? box.x : box.y;
  const size = axis === "x" ? box.width : box.height;
  return edges.map((edge) => {
    if (edge === "start") return start;
    if (edge === "center") return start + size / 2;
    return start + size;
  });
}

/**
 * Snap a moving box to the start, center, and end lines of the target boxes.
 * Each axis is independent, and the threshold is screen pixels divided by zoom.
 */
export function snapBox(
  moving: SnapBox,
  targets: SnapBox[],
  options: {
    thresholdPx: number;
    zoom: number;
    edgesX?: SnapEdge[];
    edgesY?: SnapEdge[];
  }
): BoxSnap {
  const threshold = options.thresholdPx / options.zoom;
  const targetLines = (axis: "x" | "y") =>
    targets.flatMap((target) => edgePositions(target, axis, ["start", "center", "end"]));
  const x = snapAxis(
    edgePositions(moving, "x", options.edgesX ?? ["start", "center", "end"]),
    targetLines("x"),
    threshold
  );
  const y = snapAxis(
    edgePositions(moving, "y", options.edgesY ?? ["start", "center", "end"]),
    targetLines("y"),
    threshold
  );
  return {
    dx: x?.delta ?? 0,
    dy: y?.delta ?? 0,
    guideX: x?.line ?? null,
    guideY: y?.line ?? null,
  };
}
