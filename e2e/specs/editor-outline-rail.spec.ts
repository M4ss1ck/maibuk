// Outline rail (issue #1046): the compact heading navigation in the editor
// margin. The rail is a single Tab stop, follows the viewport rather than the
// caret, and never covers text while its labels are closed.

import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { expectFocusWithin, isFocusWithin, pressUntilFocused } from "../support/keyboard";
import { scrollTopAround } from "../support/layout";
import { runPaletteCommand } from "../support/palette";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

const editorText = (page: Page) => page.getByRole("textbox", { name: /^Text of / });
const chapterList = (page: Page) => page.getByRole("complementary", { name: "Chapter list" });
const rail = (page: Page) => page.getByTestId("outline-rail");
const railToolbar = (page: Page) => page.getByRole("toolbar", { name: "Outline rail" });
const railButton = (page: Page, name: string) =>
  railToolbar(page).getByRole("button", { name, exact: true });
const label = (page: Page, name: string) => rail(page).getByText(name, { exact: true });
const scrollBox = (page: Page) => page.locator(".editor-content-surface").locator("..");

/**
 * Tab indents in ProseMirror instead of leaving the text, so Escape hands
 * focus back to the Chapter list first, the way every editor spec does. From
 * there Tab moves forward through the editor toolbar to the rail's one Tab
 * stop, which sits before the text. The Toolbar itself is not that stop: React
 * Aria puts focus on one of its buttons, and which one is remembered from the
 * last visit.
 */
async function focusRail(page: Page) {
  await page.keyboard.press("Escape");
  await expectFocusWithin(chapterList(page));
  for (let i = 0; i < 80; i++) {
    if (await isFocusWithin(rail(page))) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("Tab never reached the outline rail");
}

async function openEditor(page: Page) {
  await seedSettings(page, { toolbarExpanded: true, showOutlineRail: true });
  await page.goto("/");
  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "The Lighthouse Keeper", level: 1 })
  ).toBeVisible();
  await expect(editorText(page)).toBeFocused();
  await expect(editorText(page)).toContainText("The storm came in from the west without warning.");
}

const PARAGRAPH =
  "The keeper watched the storm roll in across the water and wrote a long paragraph about the light, the gulls, and every small change in the weather that the day had brought.";

/** Three headings, each followed by enough paragraphs to scroll the editor. */
async function writeThreeHeadings(page: Page) {
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  for (const [name, level, key] of [
    ["Alpha Section", 1, "Control+Alt+1"],
    ["Beta Section", 2, "Control+Alt+2"],
    ["Gamma Section", 3, "Control+Alt+3"],
  ] as const) {
    await page.keyboard.type(name);
    await page.keyboard.press(key);
    await page.keyboard.press("Enter");
    for (let i = 0; i < 8; i++) {
      await page.keyboard.type(PARAGRAPH);
      await page.keyboard.press("Enter");
    }
    await expect(editorText(page).getByRole("heading", { level })).toHaveText(name);
  }
}

test.describe("outline rail @wf:editor-outline-rail", () => {
  test("shows compact lines beside the text and marks the first heading current", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await openEditor(page);
    await writeThreeHeadings(page);
    await page.keyboard.press("Control+Home");

    // Before/after evidence for the PR: the same editor page on the base (no
    // rail) and on this branch.
    await capture(page, "outline-rail-page", { around: [scrollBox(page)] });

    await expect(rail(page)).toBeVisible();
    await expect(railToolbar(page)).toBeVisible();
    await expect(railButton(page, "Alpha Section")).toHaveAttribute("aria-current", "location");
    await expect(railButton(page, "Beta Section")).toHaveCount(1);
    await expect(railButton(page, "Gamma Section")).toHaveCount(1);

    const railBox = await railToolbar(page).boundingBox();
    const textBox = await editorText(page).boundingBox();
    expect(railBox, "the rail has a box").not.toBeNull();
    expect(textBox, "the editor text has a box").not.toBeNull();
    expect(railBox!.x + railBox!.width).toBeLessThanOrEqual(textBox!.x);
    await capture(page, "outline-rail-unhovered", { around: [rail(page), editorText(page)] });
  });

  test("the current line follows the viewport as the text scrolls", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await openEditor(page);
    await writeThreeHeadings(page);
    await page.keyboard.press("Control+Home");
    await expect(railButton(page, "Alpha Section")).toHaveAttribute("aria-current", "location");

    const heading = editorText(page).getByRole("heading", { level: 3, name: "Gamma Section" });
    for (let i = 0; i < 12; i++) {
      const headingBox = await heading.boundingBox();
      const scrollBoxBox = await scrollBox(page).boundingBox();
      if (headingBox && scrollBoxBox && headingBox.y <= scrollBoxBox.y + 24) break;
      await page.keyboard.press("PageDown");
    }
    expect(await scrollTopAround(editorText(page))).toBeGreaterThan(0);
    await expect(railButton(page, "Gamma Section")).toHaveAttribute("aria-current", "location");
    await expect(railButton(page, "Alpha Section")).not.toHaveAttribute("aria-current", "location");
  });

  test("focus opens every label and leaving the rail hides them again", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await openEditor(page);
    await writeThreeHeadings(page);

    for (const name of ["Alpha Section", "Beta Section", "Gamma Section"]) {
      await expect(label(page, name)).toBeHidden();
    }
    await focusRail(page);
    await expectFocusWithin(rail(page));
    for (const name of ["Alpha Section", "Beta Section", "Gamma Section"]) {
      await expect(label(page, name)).toBeVisible();
    }
    await capture(page, "outline-rail-labels", { around: [rail(page)] });

    await page.keyboard.press("Shift+Tab");
    await expect(label(page, "Alpha Section")).toBeHidden();
  });

  test("arrows and Enter jump the caret, and Escape closes the labels", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await openEditor(page);
    await writeThreeHeadings(page);

    await focusRail(page);
    await expect(label(page, "Alpha Section")).toBeVisible();
    await pressUntilFocused(page, "ArrowUp", railButton(page, "Alpha Section"), { max: 5 });
    await pressUntilFocused(page, "ArrowDown", railButton(page, "Beta Section"), { max: 5 });
    await page.keyboard.press("Enter");

    await expect(editorText(page)).toBeFocused();
    await page.keyboard.type("X");
    await expect(editorText(page).getByRole("heading", { level: 2 })).toHaveText("XBeta Section");
    await expect(label(page, "Beta Section")).toBeHidden();

    await focusRail(page);
    await expect(label(page, "Alpha Section")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(label(page, "Alpha Section")).toBeHidden();
    await expect(editorText(page)).toBeFocused();
  });

  test("one Enter jump puts the heading at the top of the text and makes it current", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await openEditor(page);
    await writeThreeHeadings(page);
    await page.keyboard.press("Control+Home");
    await expect(railButton(page, "Alpha Section")).toHaveAttribute("aria-current", "location");

    await focusRail(page);
    await pressUntilFocused(page, "ArrowDown", railButton(page, "Beta Section"), { max: 5 });
    await page.keyboard.press("Enter");

    await expect(railButton(page, "Beta Section")).toHaveAttribute("aria-current", "location");
    const heading = editorText(page).getByRole("heading", { name: "Beta Section", level: 2 });
    await expect
      .poll(async () => {
        const box = await heading.boundingBox();
        const view = await scrollBox(page).boundingBox();
        return box && view ? Math.round(box.y - view.y) : null;
      })
      .toBeLessThan(40);
  });

  test("a Chapter with fewer than 2 headings has no rail", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await openEditor(page);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await page.keyboard.type("Only Heading");
    await page.keyboard.press("Control+Alt+1");

    await expect(editorText(page).getByRole("heading", { level: 1 })).toHaveText("Only Heading");
    await expect(rail(page)).toHaveCount(0);
  });

  test("a narrow window hides the rail or keeps it beside the text", async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 900 });
    await openEditor(page);
    await writeThreeHeadings(page);

    if ((await rail(page).count()) > 0) {
      const railBox = await rail(page).boundingBox();
      const textBox = await editorText(page).boundingBox();
      expect(railBox, "the rail has a box when it is shown").not.toBeNull();
      expect(textBox, "the editor text has a box").not.toBeNull();
      expect(railBox!.x + railBox!.width).toBeLessThanOrEqual(textBox!.x);
    }
  });

  test("the Toggle outline rail Command hides and restores it @sc:editor.toggleOutlineRail", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await openEditor(page);
    await writeThreeHeadings(page);
    await expect(rail(page)).toBeVisible();

    await runPaletteCommand(page, "Toggle outline rail");
    await expect(rail(page)).toHaveCount(0);

    await runPaletteCommand(page, "Toggle outline rail");
    await expect(rail(page)).toBeVisible();
  });
});
