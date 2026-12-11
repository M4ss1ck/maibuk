import type { FrameLocator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import {
  dragPan,
  drawStroke,
  fractionOfPagePoint,
  millimetresPerPixel,
  pagePointAt,
  wheelAt,
} from "../support/frame-stroke";
import { tabTo } from "../support/keyboard";
import { createMap, openMap, openMaps } from "../support/maps-layers";
import { expect, test } from "../support/test";

const mapFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="embedded"] iframe');
const frameElement = (page: Page) => page.locator('[data-plugin-frame="embedded"] iframe');
const surface = (page: Page) => mapFrame(page).locator("#surface svg");

const drawnElements = (page: Page) => mapFrame(page).locator("[data-element-id]");

const POINTER: readonly [number, number] = [0.7, 0.3];
const PAN_FROM: readonly [number, number] = [0.4, 0.45];
const PAN_TO: readonly [number, number] = [0.6, 0.55];
const HAND_FROM: readonly [number, number] = [0.45, 0.45];
const HAND_TO: readonly [number, number] = [0.6, 0.6];

async function openCoastline(page: Page): Promise<void> {
  await page.goto("/");
  await openMaps(page);
  await createMap(page, "Coastline");
  await openMap(page, "Coastline");
  await expect(surface(page)).toBeVisible();
}

async function pickPencil(page: Page): Promise<void> {
  await page.keyboard.press("p");
  await expect(page.getByRole("button", { name: "Pencil", pressed: true })).toBeVisible();
  await expect(mapFrame(page).locator('svg[data-tool="pencil"]')).toBeVisible();
}

async function readoutPercent(page: Page): Promise<number> {
  const text = (await zoomReadout(page).textContent()) ?? "";
  return Number(text.replace(/[^\d]/g, ""));
}

async function focusFrame(page: Page): Promise<void> {
  await tabTo(page, frameElement(page), { max: 60 });
  await expect(frameElement(page)).toBeFocused();
}

const zoomReadout = (page: Page) => page.getByRole("button", { name: /^\d+\s?%$/ });

async function viewBox(page: Page): Promise<number[]> {
  const value = await surface(page).getAttribute("viewBox");
  if (value === null) throw new Error("the Frame drew no viewBox");
  return value.split(" ").map(Number);
}

test.use({
  library: "empty",
  plugins: ["maibuk-maps"],
  pluginApprovals: [
    {
      pluginId: "maibuk-maps",
      granted: ["library:read", "editor:write", "files:pick", "files:save"],
    },
  ],
  builtInPlugins: [{ id: "maibuk-maps" }],
});

test.describe("Maps pointer view @pointer @wf:plugins-maps-pointer-view @sc:plugin.maibuk-maps.pencilTool @sc:plugin.maibuk-maps.handTool @sandbox", () => {
  test("zooms around the pointer on a Ctrl+wheel", async ({ page }) => {
    await openCoastline(page);
    await focusFrame(page);

    const before = await viewBox(page);
    const anchor = await pagePointAt(surface(page), POINTER);
    const across = await fractionOfPagePoint(surface(page), anchor);
    await wheelAt(page, surface(page), POINTER, { notches: 2 });

    await expect.poll(async () => (await viewBox(page))[2]).toBeLessThan(before[2] * 0.8);
    await capture(page, "maps-pointer-zoom", { around: [frameElement(page)] });

    await expect
      .poll(async () => (await fractionOfPagePoint(surface(page), anchor))[0])
      .toBeCloseTo(across[0], 2);
    await expect
      .poll(async () => (await fractionOfPagePoint(surface(page), anchor))[1])
      .toBeCloseTo(across[1], 2);

    await expect.poll(async () => readoutPercent(page)).toBeGreaterThan(100);
    const zoomed = await viewBox(page);
    expect(await readoutPercent(page)).toBeCloseTo((before[2] / zoomed[2]) * 100, -1);
  });

  test("leaves the view alone on a plain wheel", async ({ page }) => {
    await openCoastline(page);
    await focusFrame(page);

    const before = await viewBox(page);
    await wheelAt(page, surface(page), POINTER, { ctrl: false, notches: 2 });
    expect(await viewBox(page)).toEqual(before);
  });

  test("pans on Space+drag without drawing, and the Pencil draws once Space is lifted", async ({
    page,
  }) => {
    await openCoastline(page);
    await pickPencil(page);
    await focusFrame(page);

    const pressed = await pagePointAt(surface(page), PAN_FROM);
    const pixel = await millimetresPerPixel(surface(page));

    await dragPan(page, surface(page), PAN_FROM, PAN_TO);

    await expect
      .poll(async () => Math.abs((await pagePointAt(surface(page), PAN_TO))[0] - pressed[0]))
      .toBeLessThan(2 * pixel);
    await expect
      .poll(async () => Math.abs((await pagePointAt(surface(page), PAN_TO))[1] - pressed[1]))
      .toBeLessThan(2 * pixel);
    await capture(page, "maps-pointer-pan", { around: [frameElement(page)] });
    await expect(drawnElements(page)).toHaveCount(0);

    await drawStroke(page, surface(page));
    await expect(drawnElements(page)).toHaveCount(1);
  });

  test("pans on a plain drag with the Hand, over a Map Line it never picks or moves", async ({
    page,
  }) => {
    await openCoastline(page);
    await pickPencil(page);
    await drawStroke(page, surface(page));
    await expect(drawnElements(page)).toHaveCount(1);
    const selected = mapFrame(page).locator('[data-element-id][data-selected="true"]');

    await page.keyboard.press("h");
    await expect(page.getByRole("button", { name: "Hand", pressed: true })).toBeVisible();
    await expect(mapFrame(page).locator('svg[data-tool="hand"]')).toBeVisible();
    await expect(selected).toHaveCount(0);
    const lineBefore = await drawnElements(page).first().innerHTML();

    const pressed = await pagePointAt(surface(page), HAND_FROM);
    const pixel = await millimetresPerPixel(surface(page));
    await dragPan(page, surface(page), HAND_FROM, HAND_TO, { space: false });

    await expect
      .poll(async () => Math.abs((await pagePointAt(surface(page), HAND_TO))[0] - pressed[0]))
      .toBeLessThan(2 * pixel);
    await expect
      .poll(async () => Math.abs((await pagePointAt(surface(page), HAND_TO))[1] - pressed[1]))
      .toBeLessThan(2 * pixel);
    await capture(page, "maps-hand-pan", { around: [frameElement(page)] });

    await expect(drawnElements(page)).toHaveCount(1);
    await expect(selected).toHaveCount(0);
    expect(await drawnElements(page).first().innerHTML()).toBe(lineBefore);
  });
});
