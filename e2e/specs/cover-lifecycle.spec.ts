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
  await expect(page.getByRole("textbox", { name: /^Text of / })).toBeFocused();
  await page.keyboard.press("Escape");
  await tabTo(page, designCover(page), { max: 40, backwards: true });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/book\/[\w-]+\/cover$/);
}

test.describe("Cover lifecycle", () => {
  test("Design Cover opens the designer by keyboard @wf:cover-open", async ({ page }) => {
    await openCover(page);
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
