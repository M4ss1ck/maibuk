import { useMemo } from "react";
import { useStoreApi } from "@xyflow/react";
import { create } from "zustand";
import { rotatedBounds } from "@/lib/label-transform";
import { snapBox, type SnapBox, type SnapEdge } from "@/lib/snap";
import type { CanvasFlowNodeData } from "./reactFlowAdapter";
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
  /** Degrees clockwise about the box's centre, for a turned Canvas Label. */
  rotation?: number;
}

const SNAP_TARGET_TYPES = new Set(["text", "reference", "image", "widget", "label"]);

/** The bounds a box draws at, when a Canvas Label is turned about its centre. */
function turnedBox(box: SnapBox, rotation: number | undefined): SnapBox {
  if (!rotation) return box;
  return rotatedBounds({
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    width: box.width,
    height: box.height,
    rotation,
  });
}

/** React Flow measures a Label's unturned box, so its turn comes from the Canvas node. */
function flowNodeRotation(
  node: { type?: string; data?: Record<string, unknown> } | undefined
): number | undefined {
  if (node?.type !== "label") return undefined;
  const canvasNode = (node.data as CanvasFlowNodeData | undefined)?.node;
  return canvasNode?.kind === "label" ? canvasNode.rotation : undefined;
}

/** Measured, visible nodes that can guide a move, excluding the node being moved. */
export function canvasSnapTargets(nodes: SnapNode[], movingId: string, view: SnapBox): SnapBox[] {
  return nodes
    .filter(
      (node) =>
        node.id !== movingId &&
        node.type !== undefined &&
        SNAP_TARGET_TYPES.has(node.type) &&
        node.width > 0 &&
        node.height > 0
    )
    .map(({ x, y, width, height, rotation }) => turnedBox({ x, y, width, height }, rotation))
    .filter(
      (bounds) =>
        bounds.x <= view.x + view.width &&
        bounds.x + bounds.width >= view.x &&
        bounds.y <= view.y + view.height &&
        bounds.y + bounds.height >= view.y
    );
}

/** Snap a moved box, dropping keyboard-nudge snaps that halt or reverse the move. */
export function snapMovePosition(
  moving: SnapBox & { rotation?: number },
  targets: SnapBox[],
  zoom: number,
  from?: CanvasPosition
): { position: CanvasPosition; guideX: number | null; guideY: number | null } {
  const { dx, dy, guideX, guideY } = snapBox(turnedBox(moving, moving.rotation), targets, {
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

/** Guide lines for the gesture in progress, in Canvas flow units. Never persisted. */
export const useSnapGuides = create<{
  guideX: number | null;
  guideY: number | null;
  altHeld: boolean;
}>(() => ({ guideX: null, guideY: null, altHeld: false }));

/** Drop both guide lines when a gesture ends without a final line to show. */
export function clearSnapGuides() {
  useSnapGuides.setState({ guideX: null, guideY: null });
}

/** Live move and resize snappers bound to the Canvas currently on screen. */
export function useCanvasSnap(): {
  snapMove(id: string, position: CanvasPosition, from?: CanvasPosition): CanvasPosition;
  snapResize(
    id: string,
    box: SnapBox,
    options: { edgesX?: SnapEdge[]; edgesY?: SnapEdge[]; keepAspectRatio?: boolean }
  ): SnapBox;
} {
  const storeApi = useStoreApi();

  return useMemo(() => {
    const targetsFor = (id: string) => {
      const { transform, width, height, nodeLookup } = storeApi.getState();
      const [tx, ty, zoom] = transform;
      const nodes: SnapNode[] = [...nodeLookup.values()].map((node) => ({
        id: node.id,
        type: node.type,
        x: node.internals.positionAbsolute.x,
        y: node.internals.positionAbsolute.y,
        width: node.measured.width ?? 0,
        height: node.measured.height ?? 0,
        rotation: flowNodeRotation(node),
      }));
      const view = {
        x: -tx / zoom,
        y: -ty / zoom,
        width: width / zoom,
        height: height / zoom,
      };
      return { targets: canvasSnapTargets(nodes, id, view), zoom };
    };

    return {
      snapMove(id, position, from) {
        if (useSnapGuides.getState().altHeld) {
          clearSnapGuides();
          return position;
        }
        const node = storeApi.getState().nodeLookup.get(id);
        const measured = node?.measured;
        if (!measured?.width || !measured.height) return position;
        const { targets, zoom } = targetsFor(id);
        const snapped = snapMovePosition(
          {
            x: position.x,
            y: position.y,
            width: measured.width,
            height: measured.height,
            rotation: flowNodeRotation(node),
          },
          targets,
          zoom,
          from
        );
        if (from) {
          clearSnapGuides();
        } else {
          useSnapGuides.setState({ guideX: snapped.guideX, guideY: snapped.guideY });
        }
        return snapped.position;
      },
      snapResize(id, box, options) {
        if (useSnapGuides.getState().altHeld) {
          clearSnapGuides();
          return box;
        }
        const { targets, zoom } = targetsFor(id);
        const snapped = snapResizeBox(box, targets, zoom, options);
        useSnapGuides.setState({ guideX: snapped.guideX, guideY: snapped.guideY });
        return snapped.box;
      },
    };
  }, [storeApi]);
}
