// The SVG Cover Designer's Template picker and Export dialog (issue #1112).
// `oneBookTwoChapters` holds a Book with no Cover data, so its Cover opens the
// picker on its own. Every step, from the Books grid to the download, is
// driven by keyboard.

import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { openCoverLayers } from "../support/cover";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { SEED_BOOK } from "../support/seed/names";
import { expect, test } from "../support/test";

test.use({ library: "oneBookTwoChapters" });

const layers = (page: Page) => page.getByRole("region", { name: "Layers" });
const templatesDialog = (page: Page) => page.getByRole("dialog", { name: "Templates" });
const templatesPill = (page: Page) => page.getByRole("button", { name: "Templates", exact: true });
const exportPill = (page: Page) => page.getByRole("button", { name: "Export", exact: true });
const exportDialog = (page: Page) => page.getByRole("dialog", { name: "Export" });

// A Template names its Cover Labels by role; their text is the Book's title and author.
const coverLabelRow = (page: Page, roleName: string) =>
  layers(page).getByRole("button", { name: `${roleName} Cover Label`, exact: true });

const bookLabels = [
  [SEED_BOOK.title, "title"],
  [SEED_BOOK.authorName, "author"],
] as const;

async function openEmptySvgCover(page: Page): Promise<void> {
  await page.goto("/");
  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/book\/[\w-]+$/);
  // The Book opens with its first Chapter focused; Escape before that lands nowhere.
  await expect(page.getByRole("textbox", { name: /^Text of / })).toBeFocused();
  // Escape hands focus to the Chapter list pane, above which the title bar sits.
  await page.keyboard.press("Escape");
  await tabTo(page, page.getByRole("button", { name: "Design Cover", exact: true }), {
    max: 40,
    backwards: true,
  });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/book\/[\w-]+\/cover$/);
  await expect(templatesDialog(page)).toBeVisible();
  await capture(page, "cover-svg-template-picker");
}

/** Focuses a React Aria Select, opens it, arrows to an option, and picks it. */
async function chooseSelectOption(
  page: Page,
  select: Locator,
  optionName: string | RegExp
): Promise<void> {
  await tabTo(page, select, { max: 12 });
  await page.keyboard.press("Enter");
  await pressUntilFocused(page, "ArrowDown", page.getByRole("option", { name: optionName }), {
    max: 8,
  });
  await page.keyboard.press("Enter");
}

test.describe("SVG Cover Designer Templates and Export @wf:cover-svg-templates-export @wf:cover-templates @wf:cover-size-preset @wf:cover-export", () => {
  test("an empty Cover applies a Template and preset, keeps Layers on Cancel, and exports", async ({
    page,
  }) => {
    await openEmptySvgCover(page);

    const preset = templatesDialog(page).getByRole("button", { name: /Cover Size Preset$/ });
    await chooseSelectOption(page, preset, /^5" x 8"/);
    await expect(preset).toContainText('5" x 8"');

    const first = templatesDialog(page).getByRole("radio", { name: "Classic Centered" });
    const second = templatesDialog(page).getByRole("radio", { name: "Bold Gradient" });
    await tabTo(page, first, { max: 12 });
    await expect(first).toBeChecked();
    await page.keyboard.press("ArrowDown");
    await expect(second).toBeFocused();
    await expect(second).toBeChecked();

    const apply = templatesDialog(page).getByRole("button", { name: "Apply", exact: true });
    await tabTo(page, apply, { max: 12 });
    await page.keyboard.press("Enter");
    await expect(templatesDialog(page)).toHaveCount(0);
    await openCoverLayers(page);
    for (const [text, roleName] of bookLabels) {
      // The stage draws each Label's text, wrapped line by line; the Book's values fill them.
      for (const word of text.split(" ")) {
        await expect(page.locator("svg text").filter({ hasText: word }).first()).toBeAttached();
      }
      const row = coverLabelRow(page, roleName);
      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Cover Label");
    }

    await tabTo(page, templatesPill(page), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(templatesDialog(page)).toBeVisible();

    await tabTo(page, templatesDialog(page).getByRole("button", { name: "Apply", exact: true }), {
      max: 12,
    });
    await page.keyboard.press("Enter");
    const replace = page.getByRole("alertdialog", { name: "Replace your Layers?" });
    await expect(replace).toBeVisible();
    await tabTo(page, replace.getByRole("button", { name: "Cancel", exact: true }), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(replace).toHaveCount(0);
    await expect(templatesDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(templatesDialog(page)).toHaveCount(0);
    // The open picker hides the Layers card from assistive tech, so check after it closes.
    for (const [, roleName] of bookLabels) {
      await expect(coverLabelRow(page, roleName)).toHaveCount(1);
    }

    await tabTo(page, exportPill(page), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(exportDialog(page)).toBeVisible();
    await capture(page, "cover-svg-export-dialog");

    await chooseSelectOption(
      page,
      exportDialog(page).getByRole("button", { name: /Format$/ }),
      "PNG image"
    );
    const dpi = exportDialog(page).getByRole("textbox", { name: "Resolution (DPI)" });
    await expect(dpi).toBeVisible();
    await tabTo(page, dpi, { max: 12 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("150");
    await expect(dpi).toHaveValue("150");

    const exportButton = exportDialog(page).getByRole("button", { name: "Export", exact: true });
    await tabTo(page, exportButton, { max: 12 });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.keyboard.press("Enter"),
    ]);
    expect(download.suggestedFilename().endsWith(".png")).toBe(true);
    await expect(exportDialog(page)).toHaveCount(0);

    await tabTo(page, exportPill(page), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(exportDialog(page)).toBeVisible();
    await chooseSelectOption(
      page,
      exportDialog(page).getByRole("button", { name: /Format$/ }),
      "SVG vector"
    );
    await expect(dpi).toHaveCount(0);
  });
});
