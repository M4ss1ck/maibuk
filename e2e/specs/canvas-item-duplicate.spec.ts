// Canvas item duplicate: Mod+d on a focused, selected React Flow node, or
// Duplicate in its Shift+F10 Item Menu, copies it with a new id 20 Canvas units
// down and right, selects the copy and keeps the original and its connections
// untouched. One Control+z removes the copy. Runs on the seeded
// `canvasWithNodes` Library. The copy rules stay with the Vitest canvas-store
// suite and the keyboard action paths with the Vitest
// CanvasNodeCommands.keyboard and ImageNode.keyboard suites (issue #1090).

import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "canvasWithNodes" });

const NODE_ID = "text-second";
const nodes = (page: Page) => page.locator(".react-flow__node");
const edges = (page: Page) => page.locator(".react-flow__edge");
// React Flow's node wrappers carry no accessible name, so the seeded ids on
// `.react-flow__node` are the only stable way to pick this card.
const item = (page: Page) => page.locator(`.react-flow__node[data-testid="rf__node-${NODE_ID}"]`);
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

/** The wrappers already on the Canvas, read before the duplicate is made. */
async function seededTestIds(page: Page): Promise<string[]> {
  const wrappers = nodes(page);
  const count = await wrappers.count();
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const id = await wrappers.nth(i).getAttribute("data-testid");
    if (id) ids.push(id);
  }
  return ids;
}

/** The only node whose test id was not on the Canvas before the duplicate. */
const copy = (page: Page, seeded: string[]) =>
  page.locator(`.react-flow__node${seeded.map((id) => `:not([data-testid="${id}"])`).join("")}`);

async function boxOf(locator: Locator, name: string) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`canvas item duplicate: expected ${name} to be visible`);
  return box;
}

/** Shift+F10 is the keyboard route to the focused node's Item Menu. */
async function openItemMenu(page: Page) {
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
}

test("Mod+d and the Item Menu entry duplicate a Canvas node and the copy persists @wf:canvas-item-duplicate @sc:canvasNode.duplicate", async ({
  page,
}) => {
  await openMap(page);
  const seeded = await seededTestIds(page);
  const edgeCount = await edges(page).count();
  const original = item(page);
  await selectNode(page, original);
  const originalBox = await boxOf(original, "the original node");

  await page.keyboard.press("ControlOrMeta+d");
  await expect(nodes(page)).toHaveCount(5);
  const duplicated = copy(page, seeded);
  await expect(duplicated).toHaveCount(1);
  await expect(duplicated).toHaveClass(/selected/);
  const duplicatedBox = await boxOf(duplicated, "the duplicated node");
  expect(duplicatedBox.x, "the copy sits to the right of the original").toBeGreaterThan(
    originalBox.x
  );
  expect(duplicatedBox.y, "the copy sits below the original").toBeGreaterThan(originalBox.y);
  await expect(edges(page)).toHaveCount(edgeCount);

  await page.keyboard.press("Control+z");
  await expect(nodes(page)).toHaveCount(4);
  await expect(edges(page)).toHaveCount(edgeCount);

  await selectNode(page, original);
  await openItemMenu(page);
  const duplicateItem = menu(page).getByRole("menuitem", { name: /^Duplicate/ });
  await pressUntilFocused(page, "ArrowDown", duplicateItem, { max: 8 });
  await expect(duplicateItem).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(nodes(page)).toHaveCount(5);
  await expect(edges(page)).toHaveCount(edgeCount);
  await capture(page, "canvas-item-duplicated");

  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await openMap(page, 5);
  await expect(edges(page)).toHaveCount(edgeCount);
});
