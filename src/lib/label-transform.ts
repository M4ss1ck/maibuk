export type Point = [number, number];

export type TransformHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rotate";

export interface TransformBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export const RIGHT_ANGLE_STICK_DEGREES = 2;

export const TURN_SNAP_DEGREES = 15;

export const TURN_STEP_DEGREES = 15;

export const TURN_FINE_STEP_DEGREES = 1;

export const SCALE_STEP = 0.1;

const MIN_TRANSFORM_SIZE = 0.01;

export interface TransformGesture {
  box: TransformBox;
  handle: TransformHandle;
  start: Point;
  point: Point;
  aspect?: boolean;
  fromCentre?: boolean;
  snap?: boolean;
  minWidth?: number;
  minHeight?: number;
}

export function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

function turnedBy(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

function angleAt(point: Point, center: Point): number {
  return (Math.atan2(point[1] - center[1], point[0] - center[0]) * 180) / Math.PI;
}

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
  const grabbed: Point = [signX * halfWidth, signY * halfHeight];
  const reached: Point = [
    grabbed[0] + pointLocal[0] - startLocal[0],
    grabbed[1] + pointLocal[1] - startLocal[1],
  ];
  const minWidth = Math.max(MIN_TRANSFORM_SIZE, gesture.minWidth ?? MIN_TRANSFORM_SIZE);
  const minHeight = Math.max(MIN_TRANSFORM_SIZE, gesture.minHeight ?? MIN_TRANSFORM_SIZE);
  const anchor: Point = [-signX * halfWidth, -signY * halfHeight];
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

export function transformBox(gesture: TransformGesture): TransformBox {
  if (gesture.handle === "rotate") return turnBox(gesture);
  return resizeBox(gesture);
}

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
