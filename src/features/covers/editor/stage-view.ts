/**
 * Pure view maths for the SVG Cover Designer stage. A view maps document pixels
 * to stage pixels with `screen = doc * zoom + pan`, relative to the stage's
 * top-left. No React and no DOM: every gesture and fit is a function of a view,
 * a document size, and a viewport alone, so the editor can test them directly.
 */

import type { CoverDoc } from "@/features/covers/scene/schema";

/** The stage's scale and offset, in screen pixels relative to its top-left. */
export interface StageView {
  zoom: number;
  panX: number;
  panY: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export const FIT_PADDING_PX = 32;
export const ZOOM_STEP = 1.25;
export const PAN_STEP_PX = 80;
/** Zoom limits relative to the fit zoom, not absolute screen scales. */
export const MIN_ZOOM_FACTOR = 0.25;
export const MAX_ZOOM_FACTOR = 8;

type Point = readonly [number, number];

export interface TwoFingerTransform {
  scale: number;
  /** Degrees, clockwise positive in screen coordinates (y grows downwards). */
  rotation: number;
  dx: number;
  dy: number;
}

function midpoint(a: Point, b: Point): [number, number] {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** The scale that puts the whole page inside the padded viewport. */
export function fitZoom(doc: CoverDoc, viewport: Viewport): number {
  if (!(doc.width > 0) || !(doc.height > 0)) return Number.MIN_VALUE;
  const width = viewport.width - FIT_PADDING_PX * 2;
  const height = viewport.height - FIT_PADDING_PX * 2;
  const zoom = Math.min(
    width > 0 ? width / doc.width : Number.MIN_VALUE,
    height > 0 ? height / doc.height : Number.MIN_VALUE
  );
  return zoom > 0 && Number.isFinite(zoom) ? zoom : Number.MIN_VALUE;
}

/** The fitted view with the page centred in the viewport. */
export function fitView(doc: CoverDoc, viewport: Viewport): StageView {
  const zoom = fitZoom(doc, viewport);
  return {
    zoom,
    panX: (viewport.width - doc.width * zoom) / 2,
    panY: (viewport.height - doc.height * zoom) / 2,
  };
}

export function clampZoom(zoom: number, doc: CoverDoc, viewport: Viewport): number {
  const fit = fitZoom(doc, viewport);
  return Math.min(fit * MAX_ZOOM_FACTOR, Math.max(fit * MIN_ZOOM_FACTOR, zoom));
}

/** Zooms to `nextZoom` while keeping the document point under `screenPoint` fixed. */
export function zoomAt(
  view: StageView,
  nextZoom: number,
  screenPoint: Point,
  doc: CoverDoc,
  viewport: Viewport
): StageView {
  const zoom = clampZoom(nextZoom, doc, viewport);
  const point = screenToDoc(view, screenPoint);
  return {
    zoom,
    panX: screenPoint[0] - point[0] * zoom,
    panY: screenPoint[1] - point[1] * zoom,
  };
}

/** Zooms about the viewport centre, where keyboard and zoom-button steps land. */
export function zoomBy(
  view: StageView,
  factor: number,
  doc: CoverDoc,
  viewport: Viewport
): StageView {
  return zoomAt(view, view.zoom * factor, [viewport.width / 2, viewport.height / 2], doc, viewport);
}

/** A wheel notch: scrolling down (`deltaY > 0`) zooms out, up zooms in. */
export function wheelZoomFactor(deltaY: number): number {
  return Math.exp(-deltaY * 0.002);
}

export function panBy(view: StageView, dx: number, dy: number): StageView {
  return { zoom: view.zoom, panX: view.panX + dx, panY: view.panY + dy };
}

export function screenToDoc(view: StageView, [x, y]: Point): [number, number] {
  return [(x - view.panX) / view.zoom, (y - view.panY) / view.zoom];
}

export function docToScreen(view: StageView, [x, y]: Point): [number, number] {
  return [x * view.zoom + view.panX, y * view.zoom + view.panY];
}

/**
 * Two-finger pan and zoom: the touch distance ratio scales the view about the
 * start midpoint, and the midpoint's move translates it. The document point
 * between the fingers therefore stays under their current midpoint.
 */
export function pinchView(
  start: StageView,
  startA: Point,
  startB: Point,
  nowA: Point,
  nowB: Point,
  doc: CoverDoc,
  viewport: Viewport
): StageView {
  const startDistance = Math.hypot(startB[0] - startA[0], startB[1] - startA[1]);
  const nowDistance = Math.hypot(nowB[0] - nowA[0], nowB[1] - nowA[1]);
  const ratio = startDistance > 0 ? nowDistance / startDistance : 1;
  const zoom = clampZoom(start.zoom * ratio, doc, viewport);
  const point = screenToDoc(start, midpoint(startA, startB));
  const nowMid = midpoint(nowA, nowB);
  return { zoom, panX: nowMid[0] - point[0] * zoom, panY: nowMid[1] - point[1] * zoom };
}

/**
 * The scale, twist, and translation a two-finger gesture applies to a selected
 * Layer. The twist comes from the turn of the vector between the fingers: screen
 * y grows downwards, so `atan2`'s positive difference is a clockwise turn.
 */
export function twoFingerTransform(
  startA: Point,
  startB: Point,
  nowA: Point,
  nowB: Point
): TwoFingerTransform {
  const startDx = startB[0] - startA[0];
  const startDy = startB[1] - startA[1];
  const nowDx = nowB[0] - nowA[0];
  const nowDy = nowB[1] - nowA[1];
  const startLength = Math.hypot(startDx, startDy);
  const nowLength = Math.hypot(nowDx, nowDy);
  const startMid = midpoint(startA, startB);
  const nowMid = midpoint(nowA, nowB);
  return {
    scale: startLength > 0 ? nowLength / startLength : 1,
    rotation:
      startLength > 0 && nowLength > 0
        ? ((Math.atan2(nowDy, nowDx) - Math.atan2(startDy, startDx)) * 180) / Math.PI
        : 0,
    dx: nowMid[0] - startMid[0],
    dy: nowMid[1] - startMid[1],
  };
}
