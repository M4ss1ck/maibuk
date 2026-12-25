import type { CDPSession, Locator, Page } from "@playwright/test";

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
  return { x: at.x, y: at.y, id, radiusX: 8, radiusY: 8, force: 1 };
}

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

export async function swipe(page: Page, from: Locator, to: Locator): Promise<void> {
  await swipeBetween(page, await center(from), await center(to));
}

export async function swipeBetween(
  page: Page,
  start: { x: number; y: number },
  end: { x: number; y: number }
): Promise<void> {
  const session = await cdp(page);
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

export async function touchPinch(page: Page, target: Locator, factor: number): Promise<void> {
  const session = await cdp(page);
  const { at, radius } = await twoPointCentre(target);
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

export async function touchTwist(
  page: Page,
  target: Locator,
  degrees: number,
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
