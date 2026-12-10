export interface SnapResult {
  delta: number;
  line: number;
}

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

export interface SnapBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SnapEdge = "start" | "center" | "end";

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
