// The Cover Designer's opening path and unsaved-changes guard (issue #1113).
// `oneBookThreeChapters` has no Cover data, so Design Cover opens the Template
// picker; dismissing or applying it is part of the keyboard journey. Every step
// is driven by keys, and the outcomes are the route, the Layers region and the
// dialog the app raises before leaving unsaved work.

import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { openCoverLayers } from "../support/cover";
import { tabTo, tabToEither } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

const layers = (page: Page) => page.getByRole("region", { name: "Layers" });
const designCover = (page: Page) => page.getByRole("button", { name: "Design Cover", exact: true });
const back = (page: Page) => page.getByRole("button", { name: "Back", exact: true });
const templatesDialog = (page: Page) => page.getByRole("dialog", { name: "Templates" });

async function openCover(page: Page): Promise<void> {
  await page.goto("/");
  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/book\/[\w-]+$/);
  // The Book opens with its first Chapter focused; Escape before that lands nowhere.
  await expect(page.getByRole("textbox", { name: /^Text of / })).toBeFocused();
  // Escape hands focus to the Chapter list pane; the title bar sits above it
  // in document order, so Shift+Tab walks back to Design Cover.
  await page.keyboard.press("Escape");
  await tabTo(page, designCover(page), { max: 40, backwards: true });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/book\/[\w-]+\/cover$/);
}

test.describe("Cover lifecycle", () => {
  test("Design Cover opens the designer by keyboard @wf:cover-open", async ({ page }) => {
    await openCover(page);
    // No Cover data yet: the Template picker owns focus until it is dismissed.
    await expect(templatesDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(templatesDialog(page)).toHaveCount(0);

    await openCoverLayers(page);
    await tabToEither(page, back(page), { max: 40 });
    await expect(back(page)).toBeFocused();
    await capture(page, "cover-open");
  });

  test("Back with unsaved changes asks, Cancel keeps the Cover, Discard leaves without saving @wf:cover-back-unsaved", async ({
    page,
  }) => {
    await openCover(page);
    await expect(templatesDialog(page)).toBeVisible();
    const apply = templatesDialog(page).getByRole("button", { name: "Apply", exact: true });
    await tabTo(page, apply, { max: 12 });
    await page.keyboard.press("Enter");
    await expect(templatesDialog(page)).toHaveCount(0);
    await openCoverLayers(page);

    await tabToEither(page, back(page), { max: 40 });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Save your changes?" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Discard", exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Save", exact: true })).toBeVisible();
    await capture(page, "cover-back-unsaved-dialog");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/book\/[\w-]+\/cover$/);
    await expect(layers(page)).toBeVisible();

    await tabToEither(page, back(page), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    const discard = dialog.getByRole("button", { name: "Discard", exact: true });
    await tabTo(page, discard, { max: 6 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/book\/[\w-]+$/);

    // Reopening shows the picker again: the applied Template was never saved.
    await expect(page.getByRole("textbox", { name: /^Text of / })).toBeFocused();
    await page.keyboard.press("Escape");
    await tabTo(page, designCover(page), { max: 40, backwards: true });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/book\/[\w-]+\/cover$/);
    await expect(templatesDialog(page)).toBeVisible();
    await capture(page, "cover-back-unsaved-reopened");
    await page.keyboard.press("Escape");
    await expect(templatesDialog(page)).toHaveCount(0);
    await openCoverLayers(page);
    await expect(page.getByText("No layers yet")).toBeVisible();
  });
});
