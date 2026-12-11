import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "canvasWithNodes" });

const NODE_ID = "text-second";
const nodes = (page: Page) => page.locator(".react-flow__node");
const item = (page: Page) => page.locator(`.react-flow__node[data-testid="rf__node-${NODE_ID}"]`);
const badge = (page: Page) => item(page).getByRole("img", { name: "Locked", exact: true });
const menu = (page: Page) => page.getByRole("menu", { name: "Node actions" });
const tools = (page: Page) => page.getByRole("toolbar", { name: "Tools" });
const interactivityButton = (page: Page, locked: boolean) =>
  page.getByRole("button", {
    name: locked ? "Unlock interactivity" : "Lock interactivity",
    exact: true,
  });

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
  await expect(tools(page)).toBeVisible();
  await expect(nodes(page)).toHaveCount(4);
}

async function selectNode(page: Page, node: Locator) {
  await tabTo(page, node, { max: 60 });
  await expect(node).toBeFocused();
  if (!(await node.getAttribute("class"))?.includes("selected")) {
    await page.keyboard.press(" ");
  }
  await expect(node).toHaveClass(/selected/);
}

async function xOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("canvas item lock: expected the node to be visible");
  return box.x;
}

async function openItemMenu(page: Page) {
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
}

async function focusInteractivity(page: Page, locked: boolean) {
  await tabTo(page, tools(page).getByRole("button", { name: "Select", exact: true }), { max: 60 });
  const button = interactivityButton(page, locked);
  await pressUntilFocused(page, "ArrowDown", button, { max: 20 });
  await expect(button).toBeFocused();
}

test("Shift+F10 locks a Canvas node and it survives the toolbar lock and a reload @wf:canvas-item-lock @sc:canvasNode.toggleLock", async ({
  page,
}) => {
  await openMap(page);
  const node = item(page);
  await selectNode(page, node);

  await openItemMenu(page);
  const lockItem = menu(page).getByRole("menuitem", { name: "Lock", exact: true });
  await pressUntilFocused(page, "ArrowDown", lockItem, { max: 8 });
  await expect(lockItem).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(badge(page)).toBeVisible();
  await capture(page, "canvas-item-locked");

  await selectNode(page, node);
  await expect(page.getByRole("button", { name: "Node colors", exact: true })).toBeDisabled();
  await capture(page, "canvas-item-locked-selected");
  const lockedX = await xOf(node);
  await page.keyboard.press("ArrowRight");
  expect(
    Math.abs((await xOf(node)) - lockedX),
    "a locked node must refuse an ArrowRight nudge"
  ).toBeLessThanOrEqual(0.5);

  await openItemMenu(page);
  await expect(menu(page).getByRole("menuitem", { name: "Unlock", exact: true })).toBeVisible();
  await expect(menu(page).getByRole("menuitem", { name: "Delete", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);

  await focusInteractivity(page, false);
  await page.keyboard.press("Enter");
  await expect(interactivityButton(page, true)).toHaveAttribute("aria-pressed", "true");
  await expect(badge(page)).toBeVisible();
  await expect(interactivityButton(page, true)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(interactivityButton(page, false)).toHaveAttribute("aria-pressed", "false");
  await expect(badge(page)).toBeVisible();

  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await openMap(page);
  await selectNode(page, item(page));
  await expect(badge(page)).toBeVisible();

  await openItemMenu(page);
  const unlockItem = menu(page).getByRole("menuitem", { name: "Unlock", exact: true });
  await pressUntilFocused(page, "ArrowDown", unlockItem, { max: 8 });
  await expect(unlockItem).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(badge(page)).toHaveCount(0);

  await selectNode(page, item(page));
  const unlockedX = await xOf(item(page));
  await page.keyboard.press("ArrowRight");
  expect(await xOf(item(page)), "an unlocked node must move on ArrowRight").toBeGreaterThan(
    unlockedX + 0.5
  );
});
