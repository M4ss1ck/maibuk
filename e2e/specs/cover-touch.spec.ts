// Phone-only Cover Designer gestures (issue #1113). The phone project is the
// only one that runs @touch specs; a finger opens the Cover from the More menu
// and taps the author Layer, then the two-finger helpers pinch the stage and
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
  // Both designers draw a Back button once the Cover is loaded, so the narrow
  // capture shows the same Cover on the base (Fabric) and this branch (SVG).
  await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
  await capture(page, "cover-phone-open");

  const authorRow = layers(page).getByRole("button", {
    name: `${SVG_COVER_LAYERS.author} Cover Label`,
    exact: true,
  });
  await authorRow.tap();
  await expect(authorRow).toHaveAttribute("aria-current", "true");

  const stage = page.getByRole("application", { name: "Cover" });
  const zoom = page.getByTestId("cover-svg-zoom-percent");
  await expect(zoom).toHaveText("100%");
  await touchPinch(page, stage, 1.5);
  await expect(zoom).not.toHaveText("100%");
  await page.keyboard.press("ControlOrMeta+0");
  await expect(zoom).toHaveText("100%");

  // The Layers card's rows carry data-layer-id too; scope to the drawn SVG group.
  // The author Label is the top of the stack and sits over the title's middle,
  // so both fingers land on it and the stage reads a twist, not a pinch.
  const label = page.locator("svg g[data-layer-id]").filter({ hasText: SVG_COVER_LAYERS.author });
  await expect(label).toHaveCount(1);
  const before = await label.getAttribute("transform");
  await touchTwist(page, label, 30);
  await expect.poll(() => label.getAttribute("transform")).not.toBe(before);
  await expect.poll(() => label.getAttribute("transform")).toMatch(/rotate\(-?[1-9]/);

  // The visible handle is 10 px; the transparent rect beside it is the 24 px
  // coarse hit target (HIT_SIZE in src/components/cover-designer/CoverStage.tsx).
  const hitTargets = page.locator('[data-cover-handle][class*="pointer-coarse"]');
  await expect(hitTargets.first()).toBeAttached();
  for (const rect of await hitTargets.all()) {
    expect(Number(await rect.getAttribute("width"))).toBeGreaterThanOrEqual(24);
    expect(Number(await rect.getAttribute("height"))).toBeGreaterThanOrEqual(24);
  }

  await capture(page, "cover-touch-phone");
});
