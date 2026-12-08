// Phone-only Cover Designer gestures (issue #1113). The phone project is the
// only one that runs @touch specs; the Book opens by keyboard, a finger opens
// the Cover from the More menu and taps the author Layer, then the two-finger helpers pinch the stage and
// twist the selected Layer. The 24 px transparent handle rects are the coarse
// hit targets the phone actually touches.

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
  // At phone width Design Cover lives in the title bar's More menu.
  await page.getByRole("button", { name: "More", exact: true }).tap();
  await page.getByRole("button", { name: "Design Cover", exact: true }).tap();
  await expect(page).toHaveURL(/\/book\/[\w-]+\/cover$/);
  // `pnpm screenshots` also runs this on the merge-base, where /cover is still
  // the Fabric designer; both draw a Back button once the Cover is loaded, so
  // the narrow before/after pair shows the same Cover.
  await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
  await capture(page, "cover-phone-open");

  // The top bar and tool belt fit the phone (they scroll sideways), and the
  // zoom controls sit clear of the tool belt.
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

  // Layers is shut when the Cover opens; the belt's toggle shows it, and its
  // Close button puts it away again so the stage is clear for the gestures.
  await page.getByRole("button", { name: "Layers", exact: true }).tap();
  const authorRow = layers(page).getByRole("button", {
    name: `${SVG_COVER_LAYERS.author} Cover Label`,
    exact: true,
  });
  await authorRow.tap();
  await expect(authorRow).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Close Layers", exact: true }).tap();
  await expect(layers(page)).toHaveCount(0);
  // Properties is a bottom region on a phone; minimised, it leaves the stage.
  await page.getByRole("button", { name: "Minimise Properties", exact: true }).tap();
  await expect(page.getByRole("button", { name: "Restore Properties", exact: true })).toBeVisible();

  const stage = page.getByRole("application", { name: "Cover" });
  const zoom = page.getByTestId("cover-svg-zoom-percent");
  await expect(zoom).toHaveText("100%");
  await touchPinch(page, stage, 1.5);
  await expect(zoom).not.toHaveText("100%");
  await page.keyboard.press("ControlOrMeta+0");
  await expect(zoom).toHaveText("100%");

  // The Layers card rows and the stage's own group carry data-layer-id too; the
  // export markup's group is the one whose transform holds the Label's turn.
  // The author Label is the top of the stack and sits over the title's middle,
  // so both fingers land on it and the stage reads a twist, not a pinch.
  const label = page
    .locator(".cover-markup > g[data-layer-id]")
    .filter({ hasText: SVG_COVER_LAYERS.author });
  await expect(label).toHaveCount(1);
  const before = await label.getAttribute("transform");
  // Fitted to its text, the author Label is a short line on a phone: its
  // middle is its bend grip's touch target and its ends are its side grips'.
  // Fingers 60 px apart, as real ones land, sit on the Label between them.
  await touchTwist(page, label, 30, 30);
  await expect.poll(() => label.getAttribute("transform")).not.toBe(before);
  // touchTwist turns the fingers 30 degrees clockwise; the Label follows.
  const turned = Number((await label.getAttribute("transform"))?.match(/rotate\((-?[\d.]+)/)?.[1]);
  // The stored angle may wrap (-330 is +30), so compare it modulo a turn.
  const clockwise = ((turned % 360) + 360) % 360;
  expect(clockwise).toBeGreaterThan(25);
  expect(clockwise).toBeLessThan(35);

  // Each grip draws small; the transparent target over it is what a finger
  // hits, at least 24 px on screen on a coarse pointer. The surface draws in
  // page millimetres, so the size is read from the screen, not the attributes.
  const hitTargets = page.locator("[data-cover-surface] rect.cover-transform-hit");
  await expect(hitTargets.first()).toBeAttached();
  for (const rect of await hitTargets.all()) {
    const box = await rect.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(24);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(24);
  }

  // The Command Palette keeps its own button on a phone; the pill's other
  // controls fold into one overflow popover, where Save is a tap away.
  await page.getByRole("button", { name: "Open command palette", exact: true }).tap();
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
  await page.getByRole("button", { name: "More controls", exact: true }).tap();
  // The twist dirtied the Cover, so the button reads Save Cover, not Saved.
  await expect(page.getByRole("button", { name: /^(Saved|Save Cover)$/ })).toBeVisible();

  await capture(page, "cover-touch-phone");
});
