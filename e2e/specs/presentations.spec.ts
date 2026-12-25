import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { openCoverLayers } from "../support/cover";
import { tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

const slides = (page: Page) => page.getByRole("grid", { name: "Slides" }).getByRole("row");
const createDialog = (page: Page) => page.getByRole("dialog", { name: "New Presentation" });
const position = (page: Page, number: number, count: number) =>
  page.getByText(`Slide ${number} of ${count}`, { exact: true });

async function createByKeyboard(page: Page, name: string): Promise<void> {
  await page.goto("/presentations");
  await tabTo(page, page.getByRole("button", { name: "New Presentation" }), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(createDialog(page)).toBeVisible();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/presentations\/[\w-]+$/);
  await expect(slides(page)).toHaveCount(1);
}

test.describe("Presentations", () => {
  test("go to Presentations and create one by keyboard @wf:presentations-create @sc:global.gotoPresentations", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("grid", { name: "Books" })).toBeVisible();
    await capture(page, "presentations-sidebar");
    await page.keyboard.press("g");
    await page.keyboard.press("p");
    await expect(page).toHaveURL(/\/presentations$/);
    await capture(page, "presentations-empty");

    await createByKeyboard(page, "Harbor talk");
    await capture(page, "presentations-editor");

    await page.goto("/presentations");
    await expect(page.getByRole("grid", { name: "Presentations" })).toContainText("Harbor talk");
    await capture(page, "presentations-gallery");
  });

  test("Slides are added, reordered and deleted by shortcut and kept after a reload @wf:presentations-edit @sc:presentationEditor.addSlide @sc:presentationEditor.duplicateSlide @sc:presentationEditor.moveSlideUp @sc:presentationEditor.moveSlideDown @sc:presentationEditor.previousSlide @sc:presentationEditor.nextSlide", async ({
    page,
    mod,
  }) => {
    await createByKeyboard(page, "Deck");
    const selected = (number: number) =>
      expect(slides(page).nth(number - 1)).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press(`${mod}+m`);
    await expect(slides(page)).toHaveCount(2);
    await selected(2);
    await page.keyboard.press(`${mod}+Shift+d`);
    await expect(slides(page)).toHaveCount(3);
    await selected(3);
    await page.keyboard.press("Alt+PageUp");
    await selected(2);
    await page.keyboard.press("Alt+PageDown");
    await selected(3);
    await page.keyboard.press("PageUp");
    await selected(2);
    await page.keyboard.press("PageDown");
    await selected(3);

    await tabTo(page, page.getByRole("button", { name: "Delete Slide" }), {
      max: 40,
      backwards: true,
    });
    await page.keyboard.press("Enter");
    await expect(slides(page)).toHaveCount(2);

    const notes = page.getByRole("textbox", { name: "Speaker notes" });
    await tabTo(page, notes, { max: 60 });
    await page.keyboard.type("Open with the storm.");
    await tabTo(page, page.getByRole("button", { name: "Back", exact: true }), {
      max: 60,
      backwards: true,
    });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/presentations$/);
    await expect(page.getByRole("grid", { name: "Presentations" })).toContainText("2 Slides");
    await page.reload();
    const card = page.getByRole("grid", { name: "Presentations" }).getByRole("row");
    await tabTo(page, card, { max: 20 });
    await page.keyboard.press("Enter");
    await expect(slides(page)).toHaveCount(2);
    await tabTo(page, slides(page).nth(0), { max: 60 });
    await page.keyboard.press("ArrowDown");
    await expect(notes).toHaveValue("Open with the storm.");
  });

  test("arrows nudge the selected Label on a Slide @wf:presentations-edit", async ({ page }) => {
    await createByKeyboard(page, "Nudge");
    await openCoverLayers(page);
    const row = page
      .getByRole("region", { name: "Layers" })
      .getByRole("button", { name: "Title Label", exact: true });
    await tabTo(page, row, { max: 30 });
    await page.keyboard.press("Enter");
    const x = page.getByRole("spinbutton", { name: "X", exact: true });
    const before = Number(await x.inputValue());

    await page.keyboard.press("Shift+ArrowRight");
    await expect(x).toHaveValue(String(before + 10));
    await page.keyboard.press("ArrowRight");
    await expect(x).toHaveValue(String(before + 11));
  });

  test("Slide menus, keyboard reorder and panels kept after a reload @wf:presentations-menus", async ({
    page,
    mod,
  }) => {
    await createByKeyboard(page, "Menus");
    await page.keyboard.press(`${mod}+m`);
    await expect(slides(page)).toHaveCount(2);
    await tabTo(page, slides(page).nth(1), { max: 60 });
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Actions for Slide 2" });
    await expect(menu).toBeFocused();
    await capture(page, "presentations-slide-menu");
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "New Slide" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Transition" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    const transitions = page.getByRole("menu", { name: "Transition" });
    await expect(transitions.getByRole("menuitem", { name: "None" })).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(slides(page).nth(1)).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: /^Insert/ }).first()).toBeAttached();
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await expect(slides(page).nth(0)).toHaveAttribute("aria-selected", "true");

    const list = page.getByRole("navigation", { name: "Slides" });
    await tabTo(page, page.getByRole("separator", { name: "Resize the Slides list" }), { max: 60 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(list).toHaveCSS("width", "224px");
    await tabTo(page, page.getByRole("button", { name: "Minimise Properties" }), { max: 60 });
    await page.keyboard.press("Enter");
    await tabTo(page, page.getByRole("button", { name: "Hide Slide details" }), { max: 60 });
    await page.keyboard.press("Enter");

    await tabTo(page, page.getByRole("button", { name: "Back", exact: true }), {
      max: 60,
      backwards: true,
    });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("grid", { name: "Presentations" })).toContainText("2 Slides");
    await page.reload();
    await tabTo(page, page.getByRole("grid", { name: "Presentations" }).getByRole("row"), {
      max: 20,
    });
    await page.keyboard.press("Enter");
    await expect(slides(page)).toHaveCount(2);
    await expect(list).toHaveCSS("width", "224px");
    await expect(page.getByRole("button", { name: "Restore Properties" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Show Slide details" })).toBeVisible();
    await tabTo(page, slides(page).nth(0), { max: 60 });
    await page.keyboard.press("Shift+F10");
    await expect(page.getByRole("menu", { name: "Actions for Slide 1" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await expect(transitions).toBeVisible();
    await capture(page, "presentations-panels-collapsed");
  });

  test("present full screen by keyboard with Speaker View in step @wf:presentations-present @sc:presentationEditor.present @sc:presenting.next @sc:presenting.previous @sc:presenting.speakerView @sc:presenting.notes @sc:presenting.first @sc:presenting.last @sc:presenting.exit @sc:presenting.fullscreen", async ({
    page,
    mod,
  }) => {
    await createByKeyboard(page, "Stage");
    await page.keyboard.press(`${mod}+m`);
    await page.keyboard.press("PageUp");
    await page.keyboard.press(`${mod}+Enter`);
    await expect(page).toHaveURL(/\/present\?slide=0$/);
    await expect(position(page, 1, 2)).toBeAttached();

    const opened = page.waitForEvent("popup");
    await page.keyboard.press("s");
    const speaker = await opened;
    await expect(position(speaker, 1, 2)).toBeVisible();

    await page.keyboard.press("PageDown");
    await expect(position(page, 2, 2)).toBeAttached();
    await expect(position(speaker, 2, 2)).toBeVisible();
    await speaker.keyboard.press("PageUp");
    await expect(position(page, 1, 2)).toBeAttached();
    await capture(speaker, "presentations-speaker-view");

    await page.keyboard.press("n");
    await expect(page.getByRole("timer")).toBeVisible();
    await capture(page, "presentations-present");

    await page.keyboard.press("n");
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Actions for this Slide" });
    await expect(menu.getByRole("menuitem", { name: "Transition" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    const transitions = page.getByRole("menu", { name: "Transition" });
    await expect(transitions.getByRole("menuitem", { name: "None" })).toBeFocused();
    await capture(page, "presentations-present-menu");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.keyboard.press("Shift+F10");
    await expect(menu.getByRole("menuitem", { name: "Transition" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(position(page, 1, 2)).toBeAttached();

    await page.keyboard.press("End");
    await expect(position(page, 2, 2)).toBeAttached();
    await page.keyboard.press("Home");
    await expect(position(page, 1, 2)).toBeAttached();
    await page.keyboard.press("f");
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/presentations\/[\w-]+$/);
  });

  test("export every Slide to PDF by shortcut @wf:presentations-export @sc:presentationEditor.export", async ({
    page,
    mod,
  }) => {
    await createByKeyboard(page, "Handout");
    await page.keyboard.press(`${mod}+Shift+e`);
    await expect(page.getByRole("dialog", { name: "Export Slides" })).toBeVisible();
    const download = page.waitForEvent("download");
    await page.keyboard.press("Enter");
    expect((await download).suggestedFilename()).toBe("Handout.pdf");
  });
});
