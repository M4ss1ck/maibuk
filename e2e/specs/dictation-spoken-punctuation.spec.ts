import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

const languageTab = (page: Page, name: "English" | "Spanish") => page.getByRole("tab", { name });

const languageTrigger = (page: Page, name: "English" | "Spanish") =>
  page.getByRole("button", { name: `Spoken punctuation entries for ${name}` });

async function openTabs(page: Page) {
  await tabTo(page, languageTab(page, "English"), { max: 260 });
}

async function expandList(page: Page, name: "English" | "Spanish") {
  await tabTo(page, languageTrigger(page, name), { max: 260 });
  await page.keyboard.press("Enter");
}

async function chooseLanguage(
  page: Page,
  current: "English" | "Spanish",
  wanted: "English" | "Spanish"
) {
  await tabTo(page, languageTab(page, current), { backwards: true, max: 60 });
  const target = languageTab(page, wanted);
  await pressUntilFocused(page, wanted === "Spanish" ? "ArrowRight" : "ArrowLeft", target);
  await expect(target).toHaveAttribute("aria-selected", "true");
}

test.describe("@wf:dictation-spoken-punctuation @chromium-only", () => {
  test("lists each entry's phrases and what it inserts, per Dictation Language", async ({
    page,
  }) => {
    await page.goto("/settings#dictation");
    await expandList(page, "English");

    const comma = page.getByRole("group", { name: "comma", exact: true });
    await expect(comma.getByText("comma", { exact: true }).first()).toBeVisible();
    await capture(page, "record-phrase-spoken-punctuation", { around: [comma] });
    await expect(comma.getByText(",", { exact: true })).toBeVisible();
    await expect(page.getByRole("group", { name: "question mark", exact: true })).toBeVisible();
    await expect(
      page
        .getByRole("group", { name: "new paragraph", exact: true })
        .getByText("New paragraph", { exact: true })
    ).toBeVisible();
    await expect(
      page
        .getByRole("group", { name: "scratch that", exact: true })
        .getByText("Removes the last dictated sentence")
    ).toBeVisible();

    await page.locator("#dictation").scrollIntoViewIfNeeded();
    await capture(page, "settings-dictation-spoken-punctuation", {
      around: [page.locator("#dictation")],
    });

    await chooseLanguage(page, "English", "Spanish");
    await expandList(page, "Spanish");
    await expect(page.getByRole("group", { name: "coma", exact: true })).toBeVisible();
    await expect(
      page.getByRole("group", { name: "punto", exact: true }).getByText("punto y seguido")
    ).toBeVisible();
    await expect(
      page
        .getByRole("group", { name: "nuevo párrafo", exact: true })
        .getByText("New paragraph", { exact: true })
    ).toBeVisible();
    await expect(page.getByRole("group", { name: "comma", exact: true })).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("group", { name: "coma", exact: true }).scrollIntoViewIfNeeded();
    await capture(page, "settings-dictation-spoken-punctuation-narrow", {
      around: [page.locator("#dictation")],
    });
  });

  test("the list starts collapsed and expands and collapses by keyboard", async ({ page }) => {
    await page.goto("/settings#dictation");

    const comma = page.getByRole("group", { name: "comma", exact: true });
    await expect(comma).toHaveCount(0);
    await page.locator("#dictation").scrollIntoViewIfNeeded();
    await capture(page, "settings-dictation-collapsed", { around: [page.locator("#dictation")] });

    const trigger = languageTrigger(page, "English");
    await tabTo(page, trigger, { max: 260 });
    await page.keyboard.press("Enter");
    await expect(comma).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(comma).toHaveCount(0);
  });

  test("switches one entry and the whole layer off by keyboard", async ({ page }) => {
    await page.goto("/settings#dictation");
    await expandList(page, "English");
    const comma = page.getByRole("group", { name: "comma", exact: true });
    const commaSwitch = comma.getByRole("switch", { name: "comma", exact: true });

    await tabTo(page, commaSwitch, { max: 240 });
    await expect(commaSwitch).not.toBeChecked();
    await page.keyboard.press("Space");
    await expect(commaSwitch).toBeChecked();

    const master = page.getByRole("switch", { name: "Spoken punctuation for English" });
    await tabTo(page, master, { backwards: true, max: 20 });
    await page.keyboard.press("Space");
    await expect(master).not.toBeChecked();
    await expect(commaSwitch).toBeDisabled();

    await page.keyboard.press("Space");
    await expect(master).toBeChecked();
    await expect(commaSwitch).toBeEnabled();
    await expect(commaSwitch).toBeChecked();
  });

  test("adds and removes an extra phrase by keyboard", async ({ page }) => {
    await page.goto("/settings#dictation");
    await expandList(page, "English");
    const comma = page.getByRole("group", { name: "comma", exact: true });
    const field = comma.getByRole("textbox", { name: "Add a phrase to comma" });

    await tabTo(page, field, { max: 240 });
    await page.keyboard.type("komma");
    await page.keyboard.press("Enter");
    await expect(comma.getByText("komma", { exact: true })).toBeVisible();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("");

    const remove = comma.getByRole("button", { name: "Remove komma from comma" });
    await tabTo(page, remove, { backwards: true, max: 20 });
    await page.keyboard.press("Enter");
    await expect(comma.getByText("komma", { exact: true })).toHaveCount(0);
    await expect(field).toBeFocused();
  });

  test("refuses a phrase that is already a phrase, or starts with the escape word", async ({
    page,
  }) => {
    await page.goto("/settings#dictation");
    await expandList(page, "English");
    const comma = page.getByRole("group", { name: "comma", exact: true });
    const field = comma.getByRole("textbox", { name: "Add a phrase to comma" });

    await tabTo(page, field, { max: 240 });
    await page.keyboard.type("komma");
    await page.keyboard.press("Enter");
    await expect(comma.getByText("komma", { exact: true })).toBeVisible();
    await page.keyboard.type("komma");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alert")).toHaveText("komma is already used by comma.");

    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("period");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alert")).toHaveText("period is already used by period.");
    await expect(field).toHaveValue("period");

    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("literal comma");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alert")).toHaveText(
      "literal comma starts with the escape word, literal."
    );
    await expect(comma.getByText("literal comma", { exact: true })).toHaveCount(0);
  });

  test("resets one entry's switch and phrases to the defaults", async ({ page }) => {
    await page.goto("/settings#dictation");
    await expandList(page, "English");
    const comma = page.getByRole("group", { name: "comma", exact: true });
    const commaSwitch = comma.getByRole("switch", { name: "comma", exact: true });
    const field = comma.getByRole("textbox", { name: "Add a phrase to comma" });

    await tabTo(page, commaSwitch, { max: 240 });
    await page.keyboard.press("Space");
    await expect(commaSwitch).toBeChecked();
    await tabTo(page, field, { max: 20 });
    await page.keyboard.type("komma");
    await page.keyboard.press("Enter");
    await expect(comma.getByText("komma", { exact: true })).toBeVisible();

    const reset = comma.getByRole("button", {
      name: "Reset comma to its default switch and phrases",
    });
    await tabTo(page, reset, { max: 20 });
    await page.keyboard.press("Enter");
    await expect(comma.getByText("komma", { exact: true })).toHaveCount(0);
    await expect(commaSwitch).not.toBeChecked();
    await expect(field).toBeFocused();
  });

  test("keeps the settings per language and across a reload", async ({ page }) => {
    await page.goto("/settings#dictation");
    await expandList(page, "English");
    await chooseLanguage(page, "English", "Spanish");
    await expandList(page, "Spanish");

    const coma = page.getByRole("group", { name: "coma", exact: true });
    const comaSwitch = coma.getByRole("switch", { name: "coma", exact: true });
    await expect(comaSwitch).toBeChecked();
    await tabTo(page, comaSwitch, { max: 20 });
    await page.keyboard.press("Space");
    await expect(comaSwitch).not.toBeChecked();

    await chooseLanguage(page, "Spanish", "English");
    await expect(page.getByRole("group", { name: "comma", exact: true })).toHaveCount(0);
    await expandList(page, "English");
    await expect(
      page
        .getByRole("group", { name: "comma", exact: true })
        .getByRole("switch", { name: "comma", exact: true })
    ).not.toBeChecked();

    await page.reload();
    await openTabs(page);
    await chooseLanguage(page, "English", "Spanish");
    await expect(page.getByRole("group", { name: "coma", exact: true })).toHaveCount(0);
    await expandList(page, "Spanish");
    await expect(
      page
        .getByRole("group", { name: "coma", exact: true })
        .getByRole("switch", { name: "coma", exact: true })
    ).not.toBeChecked();
  });
});
