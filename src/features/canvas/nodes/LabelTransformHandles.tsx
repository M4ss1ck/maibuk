import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { useReactFlow } from "@xyflow/react";
import { useCanvasStore } from "@/features/canvas/store";
import type { CanvasLabelSizing, LabelCanvasNode } from "@/features/canvas/types";
import { bendFromPoint, LABEL_LINE_HEIGHT, MIN_LABEL_WIDTH } from "@/lib/label-layout";
import {
  transformBox,
  type Point,
  type TransformBox,
  type TransformHandle,
} from "@/lib/label-transform";

type HandleName = TransformHandle | "bend";

interface Gesture {
  handle: HandleName;
  box: TransformBox;
  start: Point;
  /** Label values at the press, read again on every move so scaling stays steady. */
  size: number;
  width: number;
  sizing: CanvasLabelSizing;
  /** The unturned x of the bent line's middle, for the bend handle's chord. */
  bendX: number | null;
}

const CORNERS = ["nw", "ne", "se", "sw"] as const;
/**
 * CSS has no turn cursor, so the turn handle draws a clockwise arrow (Lucide's
 * rotate-cw), dark with a light outline to read on both themes; grab if the
 * browser refuses the image.
 */
const TURN_ARROW =
  "<path d='M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8'/><path d='M21 3v5h-5'/>";
const TURN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='-2 -2 28 28' fill='none' stroke-linecap='round' stroke-linejoin='round'><g stroke='white' stroke-width='5'>${TURN_ARROW}</g><g stroke='black' stroke-width='2'>${TURN_ARROW}</g></svg>`
)}") 12 12, grab`;
/**
 * CSS has no bend cursor, so the bend handle draws an up-and-down arrow (two
 * stacked heads), dark with a light outline to read on both themes; fall back
 * to the native vertical resize where the image is refused.
 */
const BEND_ARROWS =
  "<path d='M12 2v19'/><path d='m7.5 6.5 4.5-4.5 4.5 4.5'/><path d='m7.5 16.5 4.5 4.5 4.5-4.5'/>";
const BEND_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='-2 -2 28 28' fill='none' stroke-linecap='round' stroke-linejoin='round'><g stroke='white' stroke-width='5'>${BEND_ARROWS}</g><g stroke='black' stroke-width='2'>${BEND_ARROWS}</g></svg>`
)}") 12 12, ns-resize`;
// The drawn mark is the content box (bg-clip-content); the padding around it
// widens the hit area, most on coarse pointers, without covering the text.
const HANDLE_CLASS = "nodrag nopan touch-none absolute bg-primary bg-clip-content";

export function LabelTransformHandles({
  label,
  width,
  height,
  bendX,
}: {
  label: LabelCanvasNode;
  /** The unturned box size from LabelLayout, in Canvas units. */
  width: number;
  height: number;
  /** The unturned x of the one line's middle, or null when the Label cannot bend. */
  bendX: number | null;
}) {
  const { screenToFlowPosition } = useReactFlow();
  const beginLiveChange = useCanvasStore((state) => state.beginLiveChange);
  const transformLabelLive = useCanvasStore((state) => state.transformLabelLive);
  const endLiveChange = useCanvasStore((state) => state.endLiveChange);
  const gesture = useRef<Gesture | null>(null);
  // The middle of a one-line Label's drawn line, where its chord runs.
  const lineMiddle = (label.size * LABEL_LINE_HEIGHT) / 2;

  const toPoint = (event: ReactPointerEvent<HTMLDivElement>): Point => {
    const flow = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    return [flow.x, flow.y];
  };

  const onPointerDown = (handle: HandleName) => (event: ReactPointerEvent<HTMLDivElement>) => {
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
      bendX,
    };
    beginLiveChange();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = gesture.current;
    if (!active) return;
    event.stopPropagation();
    const { box, handle } = active;
    if (handle === "bend") {
      // The chord runs through the middle of the line, not the box: an aligned
      // line's apex is off-centre, and a turn carries that offset with it.
      // The drawn line is one line height tall, taller than the cap-size box,
      // and it turns about its own centre, which is where the chord runs.
      const angle = (box.rotation * Math.PI) / 180;
      const offset = (active.bendX ?? width / 2) - width / 2;
      const middleY = label.position.y + lineMiddle;
      transformLabelLive(label.id, {
        bend: bendFromPoint(
          {
            x: box.x + offset * Math.cos(angle),
            y: middleY + offset * Math.sin(angle),
            rotation: box.rotation,
          },
          toPoint(event)
        ),
      });
      return;
    }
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

  const handleProps = (name: HandleName, className: string, style: CSSProperties) => ({
    "data-testid": `label-handle-${name}`,
    "aria-hidden": true,
    // Focusable by pointer only: Chrome moves a touch to the nearest element it
    // thinks takes taps, and without this that is the Connection handle beside it.
    tabIndex: -1,
    className: `${HANDLE_CLASS} ${className}`,
    style: { touchAction: "none", ...style },
    onPointerDown: onPointerDown(name),
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
  });

  // A fine pointer grabs a thin bar along the whole side. On a coarse pointer
  // a finger-sized corner and the Connection handle cover the side between
  // them, so the grip is a short pill just outside it instead.
  const SIDE_CLASS =
    "top-0 h-full w-1.5 px-0.5 pointer-coarse:top-1/2 pointer-coarse:h-6 pointer-coarse:w-6 pointer-coarse:-translate-y-1/2 pointer-coarse:rounded-full pointer-coarse:px-[9px]";
  const sides = [
    {
      name: "w" as const,
      cursor: "cursor-ew-resize",
      className: `${SIDE_CLASS} left-[-3px] pointer-coarse:left-[-34px]`,
    },
    {
      name: "e" as const,
      cursor: "cursor-ew-resize",
      className: `${SIDE_CLASS} right-[-3px] pointer-coarse:right-[-34px]`,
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
          {...handleProps(side.name, `z-[5] ${side.cursor} ${side.className}`, {})}
        />
      ))}
      {corners.map((corner) => (
        <div
          key={corner.name}
          {...handleProps(
            corner.name,
            `z-20 ${corner.cursor} pointer-coarse:h-6! pointer-coarse:w-6! pointer-coarse:p-[7px]`,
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
          "z-20 rounded-full pointer-coarse:h-6! pointer-coarse:w-6! pointer-coarse:p-[7px]",
          {
            left: "50%",
            top: -24,
            width: 10,
            height: 10,
            transform: "translate(-50%, -50%)",
            cursor: TURN_CURSOR,
          }
        )}
      />
      {bendX !== null && (
        <div
          {...handleProps(
            "bend",
            "z-30 rounded-full pointer-coarse:h-6! pointer-coarse:w-6! pointer-coarse:p-[7px]",
            {
              left: bendX,
              // The chord runs through the middle of the drawn line; the apex
              // is one bend above it.
              top: lineMiddle - label.bend,
              width: 10,
              height: 10,
              transform: "translate(-50%, -50%)",
              cursor: BEND_CURSOR,
            }
          )}
        />
      )}
    </>
  );
}
