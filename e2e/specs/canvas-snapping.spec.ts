// Canvas snapping (@wf:canvas-snapping): a focused, selected React Flow node
// moves on ArrowRight and snaps forward when one of its x lines lands within
// 8 screen px of another on-screen node's x line; holding Alt suspends the
// snap. Keyboard nudges draw no guides. Runs on the seeded `canvasWithNodes`
// Library. Pointer drag guides, resize snapping, the zoom-scaled threshold and
// excluded kinds stay with the Vitest canvas-snap and
// canvas-snap-guides.keyboard suites: pointer input cannot be expressed in a
// spec (issue #1086).

import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "canvasWithNodes" });

const MOVING_ID = "ref-log";
const nodes = (page: Page) => page.locator(".react-flow__node");
// React Flow's node wrappers carry no accessible name, so the seeded ids on
// `.react-flow__node` are the only stable way to pick this card.
const moving = (page: Page) =>
  page.locator(`.react-flow__node[data-testid="rf__node-${MOVING_ID}"]`);
const guides = (page: Page) => page.getByTestId("canvas-snap-guide");

type Rect = NonNullable<Awaited<ReturnType<Locator["boundingBox"]>>>;

/** Opens the Map Canvas from the gallery the way an author would: Tab, arrows, Enter. */
async function openMap(page: Page) {
  await page.goto("/canvas");
  const grid = page.getByRole("grid", { name: "Canvases" });
  const row = grid.getByRole("row", { name: /Map/ });
  await expect(row).toBeVisible();
  await tabTo(page, grid.getByRole("row").first(), { max: 40 });
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowRight", row, { max: 12 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
  await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
  await expect(nodes(page)).toHaveCount(4);
}

/** Tabs to a node and selects it with Space, as the other Canvas specs do. */
async function selectNode(page: Page, node: Locator) {
  await tabTo(page, node, { max: 60 });
  await expect(node).toBeFocused();
  await page.keyboard.press(" ");
  await expect(node).toHaveClass(/selected/);
}

async function xOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("canvas snapping: expected the node to be visible");
  return box.x;
}

async function boxOf(locator: Locator): Promise<Rect> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("canvas snapping: expected the node to be visible");
  return box;
}

/** Left edge, center and right edge of a node, in screen pixels. */
const xLines = (box: Rect) => [box.x, box.x + box.width / 2, box.x + box.width];

// The serial group keeps the second test in the same worker and after the
// first, so it can press exactly the number of nudges that reached the snap.
// The group is still tagged once for the matrix row. The chained call stays on
// one line: the guard's tag scan reads a literal test.describe.serial title.
// biome-ignore format: the guard's tag scan needs the chained call on one line
test.describe.serial("Canvas snapping @wf:canvas-snapping", () => {
  let snapPressCount = 0;

  test("an ArrowRight nudge snaps onto another node's x line and draws no guide", async ({
    page,
  }) => {
    await openMap(page);
    const node = moving(page);
    await selectNode(page, node);

    const xs = [await xOf(node)];
    let firstStep = 0;
    for (let press = 1; press <= 60; press++) {
      await page.keyboard.press("ArrowRight");
      xs.push(await xOf(node));
      const step = xs[press] - xs[press - 1];
      if (press === 1) firstStep = step;
      if (Math.abs(step - firstStep) > 0.5) {
        snapPressCount = press;
        break;
      }
    }

    expect(firstStep, "ArrowRight must move the selected node before a snap").toBeGreaterThan(0);
    expect(snapPressCount, "no ArrowRight nudge jumped onto a target x line").toBeGreaterThan(0);
    await expect(guides(page)).toHaveCount(0);

    const aligned = await boxOf(node);
    const targets: Rect[] = [];
    for (const other of await nodes(page).all()) {
      if ((await other.getAttribute("data-testid")) === `rf__node-${MOVING_ID}`) continue;
      targets.push(await boxOf(other));
    }
    const targetLines = targets.flatMap(xLines);
    const matches = xLines(aligned).some((line) =>
      targetLines.some((target) => Math.abs(line - target) <= 0.5)
    );
    expect(
      matches,
      `snapped x lines ${xLines(aligned)} must meet a target line ${targetLines}`
    ).toBe(true);

    await capture(page, "canvas-snapping-aligned");
  });

  test("Alt holds every ArrowRight nudge to the unsnapped step", async ({ page }) => {
    expect(snapPressCount, "the plain nudge run did not record a snap").toBeGreaterThan(0);

    await openMap(page);
    const node = moving(page);
    await selectNode(page, node);

    const xs = [await xOf(node)];
    await page.keyboard.down("Alt");
    for (let press = 0; press < snapPressCount; press++) {
      await page.keyboard.press("ArrowRight");
      xs.push(await xOf(node));
    }
    await page.keyboard.up("Alt");

    const firstStep = xs[1] - xs[0];
    if (firstStep <= 0) {
      throw new Error("Alt+ArrowRight did not move the node; cannot prove Alt suspends snapping");
    }
    for (let press = 1; press < xs.length; press++) {
      expect(
        Math.abs(xs[press] - xs[press - 1] - firstStep),
        `Alt nudge ${press} changed step from ${firstStep}`
      ).toBeLessThanOrEqual(0.5);
    }
    await expect(guides(page)).toHaveCount(0);
  });
});
