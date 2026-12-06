// Canvas item stacking: ], [, Mod+] and Mod+[ on a focused, selected React
// Flow node, or Bring to front in its Shift+F10 Item Menu, move it in the
// stacking order (the node list order); Control+z restores the order in one
// undo step. Runs on the seeded `canvasWithNodes` Library. The store reorder
// rules stay with the Vitest canvas-store suite and the keys, the Label's [ ]
// scale yield and the Item Menu with the Vitest CanvasNodeCommands.keyboard
// and LabelNode.keyboard suites (issue #1091).

import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "canvasWithNodes" });

const FIRST_ID = "text-storm";
const LAST_ID = "ref-missing";
const nodes = (page: Page) => page.locator(".react-flow__node");
const edges = (page: Page) => page.locator(".react-flow__edge");
// React Flow's node wrappers carry no accessible name, so the seeded ids on
// `.react-flow__node` are the only stable way to pick a card and read its
// rendered order (which follows the node list order).
const item = (page: Page, id: string) =>
  page.locator(`.react-flow__node[data-testid="rf__node-${id}"]`);
const menu = (page: Page) => page.getByRole("menu", { name: "Node actions" });

/** Opens the Map Canvas from the gallery the way an author would: Tab, arrows, Enter. */
async function openMap(page: Page, count = 4) {
  await page.goto("/canvas");
  const grid = page.getByRole("grid", { name: "Canvases" });
  const row = grid.getByRole("row", { name: /Map/ });
  await expect(row).toBeVisible();
  await tabTo(page, grid.getByRole("row").first(), { max: 40 });
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowRight", row, { max: 12 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
  await expect(nodes(page)).toHaveCount(count);
}

/** Tabs to a node and selects it with Space, unless it is selected already. */
async function selectNode(page: Page, node: Locator) {
  await tabTo(page, node, { max: 60 });
  await expect(node).toBeFocused();
  if (!(await node.getAttribute("class"))?.includes("selected")) {
    await page.keyboard.press(" ");
  }
  await expect(node).toHaveClass(/selected/);
}

/** The node ids in DOM order, with React Flow's `rf__node-` prefix removed. */
async function nodeIds(page: Page): Promise<string[]> {
  const wrappers = nodes(page);
  const count = await wrappers.count();
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const testId = await wrappers.nth(i).getAttribute("data-testid");
    if (testId) ids.push(testId.replace("rf__node-", ""));
  }
  return ids;
}

/** Asserts the full rendered order, retrying each position as React Flow repaints. */
async function expectOrder(page: Page, expected: string[]) {
  await expect(nodes(page)).toHaveCount(expected.length);
  for (let i = 0; i < expected.length; i++) {
    await expect(nodes(page).nth(i)).toHaveAttribute("data-testid", `rf__node-${expected[i]}`);
  }
}

/** Shift+F10 is the keyboard route to the focused node's Item Menu. */
async function openItemMenu(page: Page) {
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
}

test("stacking keys and the Item Menu reorder a Canvas node and the order persists @wf:canvas-item-stacking @sc:canvasNode.bringForward @sc:canvasNode.sendBackward @sc:canvasNode.bringToFront @sc:canvasNode.sendToBack", async ({
  page,
}) => {
  await openMap(page);
  const originalOrder = await nodeIds(page);
  expect(originalOrder).toHaveLength(4);
  const first = originalOrder.indexOf(FIRST_ID);
  const last = originalOrder.indexOf(LAST_ID);
  expect(first).toBe(0);
  expect(last).toBe(originalOrder.length - 1);
  const edgeCount = await edges(page).count();

  await selectNode(page, item(page, FIRST_ID));
  await page.keyboard.press("]");
  await expectOrder(page, [originalOrder[1], originalOrder[0], originalOrder[2], originalOrder[3]]);
  await page.keyboard.press("[");
  await expectOrder(page, originalOrder);

  await page.keyboard.press("Control+]");
  await expectOrder(page, [...originalOrder.slice(1), FIRST_ID]);
  await page.keyboard.press("Control+z");
  await expectOrder(page, originalOrder);

  await selectNode(page, item(page, LAST_ID));
  await page.keyboard.press("Control+[");
  await expectOrder(page, [LAST_ID, ...originalOrder.slice(0, -1)]);
  await page.keyboard.press("Control+z");
  await expectOrder(page, originalOrder);

  await selectNode(page, item(page, FIRST_ID));
  await openItemMenu(page);
  const bringToFront = menu(page).getByRole("menuitem", { name: /^Bring to front/ });
  await pressUntilFocused(page, "ArrowDown", bringToFront, { max: 12 });
  await expect(bringToFront).toBeFocused();
  await capture(page, "canvas-item-menu-stacking", { around: [menu(page), item(page, FIRST_ID)] });
  await page.keyboard.press("Enter");
  const reordered = [...originalOrder.slice(1), FIRST_ID];
  await expectOrder(page, reordered);
  await expect(edges(page)).toHaveCount(edgeCount);
  await capture(page, "canvas-item-stacked");

  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await openMap(page);
  await expectOrder(page, reordered);
  await expect(edges(page)).toHaveCount(edgeCount);
});
