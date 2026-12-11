import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { SVG_COVER_LAYERS } from "../support/seed/names";
import { expect, test } from "../support/test";
import { touchPinch, touchTwist } from "../support/touch";

test.use({ library: "oneBookSvgCover" });

const layers = (page: Page) => page.getByRole("region", { name: "Layers" });

test("pinch zooms the page, twist rotates the selected Label, and every handle has a 24 px coarse hit target @touch @wf:cover-touch", async ({
  page,
}) => {
  await page.goto("/");
  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/book\/[\w-]+$/);
  await page.getByRole("button", { name: "More", exact: true }).tap();
  await page.getByRole("button", { name: "Design Cover", exact: true }).tap();
  await expect(page).toHaveURL(/\/book\/[\w-]+\/cover$/);
  await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
  await capture(page, "cover-phone-open");

  const viewportWidth = page.viewportSize()?.width ?? 0;
  const topBar = page.getByRole("button", { name: "Back", exact: true }).locator("..");
  const toolBelt = page.getByRole("group", { name: "Cover tools" });
  const zoomBar = page.getByTestId("cover-svg-zoom-percent").locator("..");
  for (const bar of [topBar, toolBelt]) {
    const box = await bar.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= viewportWidth).toBe(true);
  }
  const [belt, zoomBox] = [await toolBelt.boundingBox(), await zoomBar.boundingBox()];
  expect(belt && zoomBox && zoomBox.y + zoomBox.height <= belt.y).toBe(true);

  await page.getByRole("button", { name: "Layers", exact: true }).tap();
  const authorRow = layers(page).getByRole("button", {
    name: `${SVG_COVER_LAYERS.author} Cover Label`,
    exact: true,
  });
  await authorRow.tap();
  await expect(authorRow).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Close Layers", exact: true }).tap();
  await expect(layers(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Minimise Properties", exact: true }).tap();
  await expect(page.getByRole("button", { name: "Restore Properties", exact: true })).toBeVisible();

  const stage = page.getByRole("application", { name: "Cover" });
  const zoom = page.getByTestId("cover-svg-zoom-percent");
  await expect(zoom).toHaveText("100%");
  await touchPinch(page, stage, 1.5);
  await expect(zoom).not.toHaveText("100%");
  await page.keyboard.press("ControlOrMeta+0");
  await expect(zoom).toHaveText("100%");

  const label = page
    .locator(".cover-markup > g[data-layer-id]")
    .filter({ hasText: SVG_COVER_LAYERS.author });
  await expect(label).toHaveCount(1);
  const before = await label.getAttribute("transform");
  await touchTwist(page, label, 30, 30);
  await expect.poll(() => label.getAttribute("transform")).not.toBe(before);
  const turned = Number((await label.getAttribute("transform"))?.match(/rotate\((-?[\d.]+)/)?.[1]);
  const clockwise = ((turned % 360) + 360) % 360;
  expect(clockwise).toBeGreaterThan(25);
  expect(clockwise).toBeLessThan(35);

  const hitTargets = page.locator("[data-cover-surface] rect.cover-transform-hit");
  await expect(hitTargets.first()).toBeAttached();
  for (const rect of await hitTargets.all()) {
    const box = await rect.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(24);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(24);
  }

  await page.getByRole("button", { name: "Open command palette", exact: true }).tap();
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
  await page.getByRole("button", { name: "More controls", exact: true }).tap();
  await expect(page.getByRole("button", { name: /^(Saved|Save Cover)$/ })).toBeVisible();

  await capture(page, "cover-touch-phone");
});
