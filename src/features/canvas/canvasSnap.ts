import { snapBox, type SnapBox, type SnapEdge } from "@/lib/snap";
import type { CanvasPosition } from "./types";

/** Screen-pixel distance within which a Canvas item snaps to a guide. */
export const SNAP_THRESHOLD_PX = 8;

/** A Canvas item with the measured bounds needed to produce snap guides. */
export interface SnapNode {
  id: string;
  type?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const SNAP_TARGET_TYPES = new Set(["text", "reference", "image", "widget", "label"]);

/** Measured, visible nodes that can guide a move, excluding the node being moved. */
export function canvasSnapTargets(nodes: SnapNode[], movingId: string, view: SnapBox): SnapBox[] {
  return nodes
    .filter(
      (node) =>
        node.id !== movingId &&
        node.type !== undefined &&
        SNAP_TARGET_TYPES.has(node.type) &&
        node.width > 0 &&
        node.height > 0 &&
        node.x <= view.x + view.width &&
        node.x + node.width >= view.x &&
        node.y <= view.y + view.height &&
        node.y + node.height >= view.y
    )
    .map(({ x, y, width, height }) => ({ x, y, width, height }));
}

/** Snap a moved box, dropping keyboard-nudge snaps that halt or reverse the move. */
export function snapMovePosition(
  moving: SnapBox,
  targets: SnapBox[],
  zoom: number,
  from?: CanvasPosition
): { position: CanvasPosition; guideX: number | null; guideY: number | null } {
  const { dx, dy, guideX, guideY } = snapBox(moving, targets, {
    thresholdPx: SNAP_THRESHOLD_PX,
    zoom,
  });
  const axis = (delta: number, guide: number | null, moved: number | undefined) => {
    if (
      moved !== undefined &&
      (moved === 0 || (delta !== 0 && Math.sign(delta) !== Math.sign(moved)))
    ) {
      return { delta: 0, guide: null };
    }
    return { delta, guide };
  };
  const x = axis(dx, guideX, from ? moving.x - from.x : undefined);
  const y = axis(dy, guideY, from ? moving.y - from.y : undefined);
  return {
    position: { x: moving.x + x.delta, y: moving.y + y.delta },
    guideX: x.guide,
    guideY: y.guide,
  };
}

/** Snap the moving edges of a resize, optionally preserving the box's aspect ratio. */
export function snapResizeBox(
  box: SnapBox,
  targets: SnapBox[],
  zoom: number,
  options: {
    edgesX?: SnapEdge[];
    edgesY?: SnapEdge[];
    keepAspectRatio?: boolean;
  }
): { box: SnapBox; guideX: number | null; guideY: number | null } {
  const { dx, dy, guideX, guideY } = snapBox(box, targets, {
    thresholdPx: SNAP_THRESHOLD_PX,
    zoom,
    edgesX: options.edgesX ?? [],
    edgesY: options.edgesY ?? [],
  });
  const edgeX = options.edgesX?.[0];
  const edgeY = options.edgesY?.[0];
  let deltaX = guideX === null ? 0 : dx;
  let deltaY = guideY === null ? 0 : dy;
  let snapToX = guideX;
  let snapToY = guideY;

  if (options.keepAspectRatio && guideX !== null && guideY !== null) {
    if (Math.abs(dy) < Math.abs(dx)) {
      deltaX = 0;
      snapToX = null;
    } else {
      deltaY = 0;
      snapToY = null;
    }
  }

  const ratio = box.width / box.height;
  let { x, y, width, height } = box;
  if (edgeX === "start") {
    x += deltaX;
    width -= deltaX;
  } else if (edgeX === "end") {
    width += deltaX;
  }
  if (edgeY === "start") {
    y += deltaY;
    height -= deltaY;
  } else if (edgeY === "end") {
    height += deltaY;
  }

  if (options.keepAspectRatio && (snapToX !== null || snapToY !== null)) {
    if (snapToX !== null) {
      const nextHeight = width / ratio;
      if (edgeY === "start") y = box.y + box.height - nextHeight;
      height = nextHeight;
    } else {
      const nextWidth = height * ratio;
      if (edgeX === "start") x = box.x + box.width - nextWidth;
      width = nextWidth;
    }
  }

  return {
    box: { x, y, width, height },
    guideX: snapToX,
    guideY: snapToY,
  };
}
