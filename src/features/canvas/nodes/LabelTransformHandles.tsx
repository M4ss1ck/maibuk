import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { useReactFlow } from "@xyflow/react";
import { useCanvasStore } from "@/features/canvas/store";
import type { CanvasLabelSizing, LabelCanvasNode } from "@/features/canvas/types";
import { MIN_LABEL_WIDTH } from "@/lib/label-layout";
import {
  transformBox,
  type Point,
  type TransformBox,
  type TransformHandle,
} from "@/lib/label-transform";

interface Gesture {
  handle: TransformHandle;
  box: TransformBox;
  start: Point;
  /** Label values at the press, read again on every move so scaling stays steady. */
  size: number;
  width: number;
  sizing: CanvasLabelSizing;
}

const CORNERS = ["nw", "ne", "se", "sw"] as const;
const HANDLE_CLASS = "nodrag nopan touch-none absolute bg-primary";

export function LabelTransformHandles({
  label,
  width,
  height,
}: {
  label: LabelCanvasNode;
  /** The unturned box size from LabelLayout, in Canvas units. */
  width: number;
  height: number;
}) {
  const { screenToFlowPosition } = useReactFlow();
  const beginLiveChange = useCanvasStore((state) => state.beginLiveChange);
  const transformLabelLive = useCanvasStore((state) => state.transformLabelLive);
  const endLiveChange = useCanvasStore((state) => state.endLiveChange);
  const gesture = useRef<Gesture | null>(null);

  const toPoint = (event: ReactPointerEvent<HTMLDivElement>): Point => {
    const flow = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    return [flow.x, flow.y];
  };

  const onPointerDown = (handle: TransformHandle) => (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      handle,
      box: {
        x: label.position.x + width / 2,
        y: label.position.y + height / 2,
        width,
        height,
        rotation: label.rotation,
      },
      start: toPoint(event),
      size: label.size,
      width: label.width,
      sizing: label.sizing,
    };
    beginLiveChange();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = gesture.current;
    if (!active) return;
    event.stopPropagation();
    const { box, handle } = active;
    const result = transformBox({
      box,
      handle,
      start: active.start,
      point: toPoint(event),
      snap: event.shiftKey,
      aspect: (CORNERS as readonly string[]).includes(handle),
      minWidth: MIN_LABEL_WIDTH,
    });
    if (handle === "rotate") {
      transformLabelLive(label.id, { rotation: result.rotation });
    } else if (handle === "w" || handle === "e") {
      transformLabelLive(label.id, {
        width: result.width,
        position: { x: result.x - result.width / 2, y: result.y - box.height / 2 },
      });
    } else {
      const factor = result.width / box.width;
      transformLabelLive(label.id, {
        size: active.size * factor,
        ...(active.sizing === "fixed" ? { width: active.width * factor } : {}),
        position: { x: result.x - result.width / 2, y: result.y - result.height / 2 },
      });
    }
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!gesture.current) return;
    event.stopPropagation();
    gesture.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    endLiveChange();
  };

  const handleProps = (name: TransformHandle, className: string, style: CSSProperties) => ({
    "data-testid": `label-handle-${name}`,
    "aria-hidden": true,
    className: `${HANDLE_CLASS} ${className}`,
    style: { touchAction: "none", ...style },
    onPointerDown: onPointerDown(name),
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
  });

  const sides = [
    {
      name: "w" as const,
      cursor: "cursor-ew-resize",
      style: { left: 0, top: 0, width: 6, height: "100%", transform: "translateX(-50%)" },
      coarse: "pointer-coarse:w-6!",
    },
    {
      name: "e" as const,
      cursor: "cursor-ew-resize",
      style: { right: 0, top: 0, width: 6, height: "100%", transform: "translateX(50%)" },
      coarse: "pointer-coarse:w-6!",
    },
  ];
  const corners = [
    { name: "nw" as const, cursor: "cursor-nwse-resize", left: 0, top: 0 },
    { name: "ne" as const, cursor: "cursor-nesw-resize", left: "100%", top: 0 },
    { name: "se" as const, cursor: "cursor-nwse-resize", left: "100%", top: "100%" },
    { name: "sw" as const, cursor: "cursor-nesw-resize", left: 0, top: "100%" },
  ];

  return (
    <>
      {sides.map((side) => (
        <div
          key={side.name}
          // Below the Connection handles (z-10) at the middle of each side.
          {...handleProps(side.name, `z-[5] ${side.cursor} ${side.coarse}`, side.style)}
        />
      ))}
      {corners.map((corner) => (
        <div
          key={corner.name}
          {...handleProps(
            corner.name,
            `z-20 ${corner.cursor} pointer-coarse:h-6! pointer-coarse:w-6!`,
            {
              left: corner.left,
              top: corner.top,
              width: 10,
              height: 10,
              transform: "translate(-50%, -50%)",
            }
          )}
        />
      ))}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bg-primary"
        style={{ left: "50%", top: -19, width: 1, height: 19, transform: "translateX(-50%)" }}
      />
      <div
        {...handleProps(
          "rotate",
          "z-20 cursor-grab active:cursor-grabbing rounded-full pointer-coarse:h-6! pointer-coarse:w-6!",
          { left: "50%", top: -24, width: 10, height: 10, transform: "translate(-50%, -50%)" }
        )}
      />
    </>
  );
}
