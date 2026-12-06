/**
 * Copied from plugins/maibuk-maps/geometry.ts, because the host cannot import
 * Plugin code. These are the geometry rules for turning, scaling, and resizing
 * a Canvas Label.
 */

/** A point in Canvas units. */
export type Point = [number, number];

/** A corner or side a transform handle grips, or the handle above the box that turns it. */
export type TransformHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rotate";

/**
 * A box a transform handle resizes or turns: its centre and size in Canvas
 * units, and its turn in degrees clockwise about that centre.
 */
export interface TransformBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

/** How far a turn sticks to a right angle, in degrees. */
export const RIGHT_ANGLE_STICK_DEGREES = 2;

/** The step a Shift turn snaps to, in degrees. */
export const TURN_SNAP_DEGREES = 15;

/** The step a turn key press snaps to, in degrees. */
export const TURN_STEP_DEGREES = 15;

/** The step a fine turn key press snaps to, in degrees. */
export const TURN_FINE_STEP_DEGREES = 1;

/** How much one `]`/`[` press scales a Canvas Label, up or down. */
export const SCALE_STEP = 0.1;

/** The smallest side a handle leaves when a caller names no minimum, in Canvas units. */
const MIN_TRANSFORM_SIZE = 0.01;

/** One handle gesture: the box it starts on, where the pointer started and sits, and its modifiers. */
export interface TransformGesture {
  box: TransformBox;
  handle: TransformHandle;
  /** Where the press landed, in Canvas units. */
  start: Point;
  /** Where the pointer sits now, in Canvas units. */
  point: Point;
  /** Keep the box's aspect: always for a Canvas Label. */
  aspect?: boolean;
  /** Resize about the centre (Alt) rather than anchor the opposite corner or side. */
  fromCentre?: boolean;
  /** Snap the turn to 15° steps (Shift). */
  snap?: boolean;
  /** The narrowest and shortest the box may become, in Canvas units. */
  minWidth?: number;
  minHeight?: number;
}

/** A turn inside one circle, in degrees. */
export function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

/** The shortest way round from one angle to another, in degrees, between -180 and 180. */
function turnedBy(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

/** The angle from a centre to a point, in degrees. */
function angleAt(point: Point, center: Point): number {
  return (Math.atan2(point[1] - center[1], point[0] - center[0]) * 180) / Math.PI;
}

/**
 * The box a rotate-handle drag asks for: the angle the pointer sweeps about
 * the box's centre added to the turn it already had. With `snap` (Shift) the
 * turn lands on a 15° step; without it, a turn within 2° of a right angle
 * sticks to it, so straightening a Canvas Label needs no modifier. The centre
 * and the size never change.
 */
function turnBox(gesture: TransformGesture): TransformBox {
  const { box } = gesture;
  const center: Point = [box.x, box.y];
  let rotation = normalizeDegrees(
    box.rotation + turnedBy(angleAt(gesture.start, center), angleAt(gesture.point, center))
  );
  if (gesture.snap === true) {
    rotation = normalizeDegrees(Math.round(rotation / TURN_SNAP_DEGREES) * TURN_SNAP_DEGREES);
  } else {
    const right = Math.round(rotation / 90) * 90;
    if (Math.abs(turnedBy(rotation, right)) <= RIGHT_ANGLE_STICK_DEGREES) {
      rotation = normalizeDegrees(right);
    }
  }
  return { ...box, rotation };
}

/**
 * The box a corner or side drag asks for. The drag works in the box's own
 * turned frame, so a turned Canvas Label's handles move along its sides. A
 * corner anchors the opposite corner, a side the opposite side, and Alt
 * anchors the centre. `aspect` keeps the box's proportions; a side handle
 * always moves one axis. A drag can never reach zero or cross over its anchor:
 * the side it grows stops at `minWidth`/`minHeight` instead of flipping.
 */
function resizeBox(gesture: TransformGesture): TransformBox {
  const { box, handle } = gesture;
  const angle = (box.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const toLocal = (point: Point): Point => [
    (point[0] - box.x) * cos + (point[1] - box.y) * sin,
    -(point[0] - box.x) * sin + (point[1] - box.y) * cos,
  ];
  const signX = handle.includes("w") ? -1 : handle.includes("e") ? 1 : 0;
  const signY = handle.includes("n") ? -1 : handle.includes("s") ? 1 : 0;
  const halfWidth = Math.max(MIN_TRANSFORM_SIZE, box.width) / 2;
  const halfHeight = Math.max(MIN_TRANSFORM_SIZE, box.height) / 2;
  const startLocal = toLocal(gesture.start);
  const pointLocal = toLocal(gesture.point);
  // Where the grabbed corner, or the middle of the grabbed side, sits now.
  const grabbed: Point = [signX * halfWidth, signY * halfHeight];
  const reached: Point = [
    grabbed[0] + pointLocal[0] - startLocal[0],
    grabbed[1] + pointLocal[1] - startLocal[1],
  ];
  const minWidth = Math.max(MIN_TRANSFORM_SIZE, gesture.minWidth ?? MIN_TRANSFORM_SIZE);
  const minHeight = Math.max(MIN_TRANSFORM_SIZE, gesture.minHeight ?? MIN_TRANSFORM_SIZE);
  const anchor: Point = [-signX * halfWidth, -signY * halfHeight];
  // An axis no handle grips keeps the size it had.
  let width =
    signX === 0
      ? halfWidth * 2
      : Math.max(
          minWidth,
          gesture.fromCentre === true ? 2 * Math.abs(reached[0]) : signX * (reached[0] - anchor[0])
        );
  let height =
    signY === 0
      ? halfHeight * 2
      : Math.max(
          minHeight,
          gesture.fromCentre === true ? 2 * Math.abs(reached[1]) : signY * (reached[1] - anchor[1])
        );
  if (gesture.aspect === true) {
    // A side scales from the one axis it drags; a corner from whichever grew more.
    const widthScale = width / (halfWidth * 2);
    const heightScale = height / (halfHeight * 2);
    const scale =
      signX === 0 ? heightScale : signY === 0 ? widthScale : Math.max(widthScale, heightScale);
    width = halfWidth * 2 * scale;
    height = halfHeight * 2 * scale;
  }
  const center: Point =
    gesture.fromCentre === true
      ? [0, 0]
      : [anchor[0] + (signX * width) / 2, anchor[1] + (signY * height) / 2];
  return {
    x: box.x + center[0] * cos - center[1] * sin,
    y: box.y + center[0] * sin + center[1] * cos,
    width,
    height,
    rotation: box.rotation,
  };
}

/**
 * The box one handle gesture draws: a corner or side resized in the box's own
 * frame, or the whole box turned about its centre. Pure, so the Canvas editor,
 * the live preview, and the tests share one set of rules.
 */
export function transformBox(gesture: TransformGesture): TransformBox {
  if (gesture.handle === "rotate") return turnBox(gesture);
  return resizeBox(gesture);
}

/**
 * The axis-aligned bounds of a box turned clockwise about its centre, with the
 * returned point as the top-left corner. Right angles land on exact bounds,
 * without a rounding sliver from the trigonometry.
 */
export function rotatedBounds(box: TransformBox): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const angle = (normalizeDegrees(box.rotation) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const across = Math.abs(Math.abs(cos) < 1e-12 ? 0 : cos);
  const down = Math.abs(Math.abs(sin) < 1e-12 ? 0 : sin);
  const reachX = (box.width / 2) * across + (box.height / 2) * down;
  const reachY = (box.width / 2) * down + (box.height / 2) * across;
  return { x: box.x - reachX, y: box.y - reachY, width: reachX * 2, height: reachY * 2 };
}
