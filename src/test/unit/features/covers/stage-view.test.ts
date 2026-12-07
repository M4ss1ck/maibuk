/**
 * The Cover Designer stage view is pure screen maths: document pixels to stage
 * pixels and back, fitting a page into a viewport, zooming about a pointer, and
 * the pan/zoom/twist a two-finger gesture asks for. No React and no DOM here, so
 * every fact below is a value the editor can rely on.
 */

import { describe, expect, it } from "vitest";
import {
  FIT_PADDING_PX,
  MAX_ZOOM_FACTOR,
  MIN_ZOOM_FACTOR,
  PAN_STEP_PX,
  ZOOM_STEP,
  type StageView,
  type Viewport,
  clampZoom,
  docToScreen,
  fitView,
  fitZoom,
  panBy,
  pinchView,
  screenToDoc,
  twoFingerTransform,
  wheelZoomFactor,
  zoomAt,
  zoomBy,
} from "@/features/covers/editor/stage-view";
import type { CoverDoc } from "@/features/covers/scene/schema";

/** A portrait cover: 600 by 900 design pixels. */
const doc: CoverDoc = { width: 600, height: 900, dpi: 300, bleed: 0, safeMargin: 24 };
const portrait: Viewport = { width: 400, height: 600 };
const landscape: Viewport = { width: 600, height: 400 };

type Point = readonly [number, number];

function expectPoint(actual: Point, expected: Point): void {
  expect(actual[0]).toBeCloseTo(expected[0], 9);
  expect(actual[1]).toBeCloseTo(expected[1], 9);
}

function midpoint(a: Point, b: Point): [number, number] {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

describe("fitZoom and fitView", () => {
  it("fits the page's width in a portrait viewport and its height in a landscape one", () => {
    expect(fitZoom(doc, portrait)).toBeCloseTo(
      (portrait.width - 2 * FIT_PADDING_PX) / doc.width,
      10
    );
    expect(fitZoom(doc, landscape)).toBeCloseTo(
      (landscape.height - 2 * FIT_PADDING_PX) / doc.height,
      10
    );
  });

  it("never returns a zero or negative zoom", () => {
    expect(fitZoom(doc, { width: 8, height: 8 })).toBeGreaterThan(0);
    expect(fitZoom({ ...doc, width: 0, height: 0 }, portrait)).toBeGreaterThan(0);
  });

  it("centres the whole page for both portrait and landscape viewports", () => {
    for (const viewport of [portrait, landscape]) {
      const view = fitView(doc, viewport);
      expect(view.zoom).toBeCloseTo(fitZoom(doc, viewport), 10);
      expectPoint(docToScreen(view, [doc.width / 2, doc.height / 2]), [
        viewport.width / 2,
        viewport.height / 2,
      ]);
      expectPoint(docToScreen(view, [0, 0]), [
        (viewport.width - doc.width * view.zoom) / 2,
        (viewport.height - doc.height * view.zoom) / 2,
      ]);
      expectPoint(docToScreen(view, [doc.width, doc.height]), [
        (viewport.width + doc.width * view.zoom) / 2,
        (viewport.height + doc.height * view.zoom) / 2,
      ]);
    }
  });

  it("uses the documented step and pan constants", () => {
    expect(FIT_PADDING_PX).toBe(32);
    expect(ZOOM_STEP).toBe(1.25);
    expect(PAN_STEP_PX).toBe(80);
    expect(MIN_ZOOM_FACTOR).toBe(0.25);
    expect(MAX_ZOOM_FACTOR).toBe(8);
  });
});

describe("screen and document coordinates", () => {
  it("round trips a document point through the screen", () => {
    const view: StageView = { zoom: 0.75, panX: -30, panY: 120 };
    const point: Point = [137.5, 42.25];
    expectPoint(screenToDoc(view, docToScreen(view, point)), point);
    const screen: Point = [201, 88];
    expectPoint(docToScreen(view, screenToDoc(view, screen)), screen);
  });
});

describe("zoomAt and clamping", () => {
  it("keeps the document point under the screen point fixed while zooming in and out", () => {
    const view: StageView = { zoom: 0.5, panX: 100, panY: -40 };
    const screenPoint: Point = [180, 260];
    const docPoint = screenToDoc(view, screenPoint);
    for (const nextZoom of [2, 0.25]) {
      const zoomed = zoomAt(view, nextZoom, screenPoint, doc, portrait);
      expectPoint(docToScreen(zoomed, docPoint), screenPoint);
    }
  });

  it("clamps at both ends and keeps the point fixed at the limit", () => {
    const fit = fitZoom(doc, portrait);
    expect(clampZoom(1000, doc, portrait)).toBeCloseTo(fit * MAX_ZOOM_FACTOR, 10);
    expect(clampZoom(0.00001, doc, portrait)).toBeCloseTo(fit * MIN_ZOOM_FACTOR, 10);
    expect(clampZoom(fit * 2, doc, portrait)).toBeCloseTo(fit * 2, 10);

    const start = fitView(doc, portrait);
    const screenPoint: Point = [100, 100];
    const docPoint = screenToDoc(start, screenPoint);
    const zoomed = zoomAt(start, 1000, screenPoint, doc, portrait);
    expect(zoomed.zoom).toBeCloseTo(fit * MAX_ZOOM_FACTOR, 10);
    expectPoint(docToScreen(zoomed, docPoint), screenPoint);
  });
});

describe("zoomBy", () => {
  it("zooms about the viewport centre", () => {
    const start = fitView(doc, landscape);
    const centre: Point = [landscape.width / 2, landscape.height / 2];
    const docCentre = screenToDoc(start, centre);
    const stepped = zoomBy(start, ZOOM_STEP, doc, landscape);
    expect(stepped).toEqual(zoomAt(start, start.zoom * ZOOM_STEP, centre, doc, landscape));
    expect(stepped.zoom).toBeCloseTo(start.zoom * ZOOM_STEP, 10);
    expectPoint(docToScreen(stepped, docCentre), centre);
  });
});

describe("panBy", () => {
  it("moves only the pan and shifts every screen point by the same offset", () => {
    const start = fitView(doc, portrait);
    const panned = panBy(start, PAN_STEP_PX, -PAN_STEP_PX / 2);
    expect(panned.zoom).toBe(start.zoom);
    expect(panned.panX).toBeCloseTo(start.panX + 80, 10);
    expect(panned.panY).toBeCloseTo(start.panY - 40, 10);
    expectPoint([panned.panX, panned.panY], [start.panX + 80, start.panY - 40]);
  });
});

describe("wheelZoomFactor", () => {
  it("zooms in on a negative delta and out on a positive one", () => {
    expect(wheelZoomFactor(-100)).toBeCloseTo(Math.exp(0.2), 12);
    expect(wheelZoomFactor(100)).toBeCloseTo(Math.exp(-0.2), 12);
    expect(wheelZoomFactor(0)).toBe(1);
    expect(wheelZoomFactor(-100)).toBeGreaterThan(1);
    expect(wheelZoomFactor(100)).toBeLessThan(1);
  });
});

describe("pinchView", () => {
  it("scales by the touch distance ratio about the start midpoint", () => {
    const start = fitView(doc, portrait);
    const a: Point = [100, 200];
    const b: Point = [300, 200];
    const nowA: Point = [80, 180];
    const nowB: Point = [320, 180];
    const pinched = pinchView(start, a, b, nowA, nowB, doc, portrait);
    expect(pinched.zoom).toBeCloseTo(clampZoom(start.zoom * 1.2, doc, portrait), 10);
    expectPoint(docToScreen(pinched, screenToDoc(start, midpoint(a, b))), midpoint(nowA, nowB));
  });

  it("translates by the midpoint move when the distance stays the same", () => {
    const start = fitView(doc, portrait);
    const a: Point = [100, 200];
    const b: Point = [300, 200];
    const pinched = pinchView(start, a, b, [110, 190], [310, 190], doc, portrait);
    expect(pinched.zoom).toBeCloseTo(start.zoom, 10);
    expectPoint([pinched.panX, pinched.panY], [start.panX + 10, start.panY - 10]);
  });

  it("clamps a huge ratio and still puts the start midpoint at the new midpoint", () => {
    const start = fitView(doc, portrait);
    const a: Point = [100, 200];
    const b: Point = [110, 200];
    const pinched = pinchView(start, a, b, [0, 0], [2000, 0], doc, portrait);
    expect(pinched.zoom).toBeCloseTo(fitZoom(doc, portrait) * MAX_ZOOM_FACTOR, 10);
    expectPoint(docToScreen(pinched, screenToDoc(start, midpoint(a, b))), [1000, 0]);
  });
});

describe("twoFingerTransform", () => {
  it("scales without rotating or translating when the midpoint holds still", () => {
    const result = twoFingerTransform([-50, 0], [50, 0], [-100, 0], [100, 0]);
    expect(result.scale).toBeCloseTo(2, 10);
    expect(result.rotation).toBeCloseTo(0, 10);
    expectPoint([result.dx, result.dy], [0, 0]);
  });

  it("reads a clockwise twist as positive and a counter-clockwise one as negative", () => {
    const clockwise = twoFingerTransform([-50, 0], [50, 0], [0, -50], [0, 50]);
    expect(clockwise.scale).toBeCloseTo(1, 10);
    expect(clockwise.rotation).toBeCloseTo(90, 10);

    const counter = twoFingerTransform([0, -50], [0, 50], [-50, 0], [50, 0]);
    expect(counter.rotation).toBeCloseTo(-90, 10);
  });

  it("translates by the midpoint move with no scale or twist", () => {
    const result = twoFingerTransform([10, 10], [30, 10], [20, 40], [40, 40]);
    expect(result.scale).toBeCloseTo(1, 10);
    expect(result.rotation).toBeCloseTo(0, 10);
    expectPoint([result.dx, result.dy], [10, 30]);
  });

  it("reports scale, twist, and translation together", () => {
    const result = twoFingerTransform([0, 0], [100, 0], [10, 10], [10, 210]);
    expect(result.scale).toBeCloseTo(2, 10);
    expect(result.rotation).toBeCloseTo(90, 10);
    expectPoint([result.dx, result.dy], [-40, 110]);
  });

  it("does not produce NaN when the fingers start together", () => {
    const result = twoFingerTransform([50, 50], [50, 50], [60, 40], [80, 40]);
    expect(result.scale).toBe(1);
    expect(result.rotation).toBe(0);
    expectPoint([result.dx, result.dy], [20, -10]);
  });
});
