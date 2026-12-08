// Touch gestures Playwright has no API for, for the `phone` project only.
// `locator.tap()` covers a tap; a long-press and a swipe need touch points
// held and moved, which Chromium accepts over CDP (Input.dispatchTouchEvent).
// The coverage guard lets only @touch specs import this file.

import type { CDPSession, Locator, Page } from "@playwright/test";

/** React Aria's long-press threshold is 500 ms; hold past it with margin. */
const LONG_PRESS_MS = 800;

const sessions = new WeakMap<Page, CDPSession>();

async function cdp(page: Page): Promise<CDPSession> {
  const existing = sessions.get(page);
  if (existing) return existing;
  const browser = page.context().browser()?.browserType().name();
  if (browser !== "chromium") {
    throw new Error(`touch gestures need Chromium (CDP); this project runs ${browser}`);
  }
  const session = await page.context().newCDPSession(page);
  sessions.set(page, session);
  return session;
}

async function center(target: Locator): Promise<{ x: number; y: number }> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error(`touch target is not visible: ${target}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function point(at: { x: number; y: number }, id = 1) {
  // A finger has an area and pressure; React Aria reads a 0x0 pointer with no
  // pressure as a virtual (screen reader) press. Two-finger gestures need
  // distinct ids, hence the optional one (ids 1 and 2 below).
  return { x: at.x, y: at.y, id, radiusX: 8, radiusY: 8, force: 1 };
}

/** Centre and a spread that keeps both fingers near the middle of `target`. */
async function twoPointCentre(
  target: Locator
): Promise<{ at: { x: number; y: number }; radius: number }> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error(`touch target is not visible: ${target}`);
  return {
    at: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    radius: Math.max(12, Math.min(48, Math.min(box.width, box.height) / 4)),
  };
}

/**
 * Holds a finger on `target` past the long-press threshold, then lifts it the
 * way a phone ends a long-press. Chromium's desktop touch emulation has no
 * long-press gesture: a finger lifted after any hold still becomes a tap, with
 * a compatibility mousedown and click that a phone never sends after a
 * long-press. The touch is cancelled instead, so no such tap follows.
 */
export async function longPress(page: Page, target: Locator): Promise<void> {
  const session = await cdp(page);
  const at = await center(target);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [point(at)],
  });
  await page.waitForTimeout(LONG_PRESS_MS);
  await session.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
}

/** A quick finger swipe from `from` to `to`, without a hold first. */
export async function swipe(page: Page, from: Locator, to: Locator): Promise<void> {
  const session = await cdp(page);
  const start = await center(from);
  const end = await center(to);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [point(start)],
  });
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        point({
          x: start.x + ((end.x - start.x) * i) / steps,
          y: start.y + ((end.y - start.y) * i) / steps,
        }),
      ],
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** Drags `target` by `by` screen pixels with one finger, in `steps` moves */
export async function touchDrag(
  page: Page,
  target: Locator,
  by: { x: number; y: number },
  steps = 8
): Promise<void> {
  const session = await cdp(page);
  const start = await center(target);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [point(start)],
  });
  for (let i = 1; i <= steps; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        point({
          x: start.x + (by.x * i) / steps,
          y: start.y + (by.y * i) / steps,
        }),
      ],
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/**
 * Spreads (`factor > 1`) or closes (`factor < 1`) two fingers on `target`, then
 * lifts them. The Cover stage reads the change in distance as a zoom.
 */
export async function touchPinch(page: Page, target: Locator, factor: number): Promise<void> {
  const session = await cdp(page);
  const { at, radius } = await twoPointCentre(target);
  // Above and below the centre: the Cover's title Label runs across the middle
  // of the stage, so vertical fingers stay off it and the stage reads a pinch
  // rather than a two-finger turn of the selected Layer.
  const start = [
    { x: at.x, y: at.y - radius },
    { x: at.x, y: at.y + radius },
  ];
  const end = [
    { x: at.x, y: at.y - radius * factor },
    { x: at.x, y: at.y + radius * factor },
  ];
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [point(start[0], 1), point(start[1], 2)],
  });
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    const atStep = (from: { x: number; y: number }, to: { x: number; y: number }, id: number) =>
      point(
        {
          x: from.x + ((to.x - from.x) * i) / steps,
          y: from.y + ((to.y - from.y) * i) / steps,
        },
        id
      );
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [atStep(start[0], end[0], 1), atStep(start[1], end[1], 2)],
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/**
 * Turns two fingers around `target`'s centre by `degrees` (clockwise on
 * screen) and lifts them. The Cover stage reads the turn of the line between
 * fingers as a rotation of the selected Layer.
 */
export async function touchTwist(
  page: Page,
  target: Locator,
  degrees: number,
  /**
   * How far each finger sits from the target's centre, in px. By default a
   * quarter of the target's shorter side, which on a short Label puts two
   * fingers closer than real ones ever land, onto the Label's own grips.
   */
  fingerRadius?: number
): Promise<void> {
  const session = await cdp(page);
  const centre = await twoPointCentre(target);
  const at = centre.at;
  const radius = fingerRadius ?? centre.radius;
  const radians = (degrees * Math.PI) / 180;
  const along = (angle: number, id: number) =>
    point({ x: at.x + Math.cos(angle) * radius, y: at.y + Math.sin(angle) * radius }, id);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [along(0, 1), along(Math.PI, 2)],
  });
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    const turn = (radians * i) / steps;
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [along(turn, 1), along(Math.PI + turn, 2)],
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
