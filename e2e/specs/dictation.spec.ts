import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { expectFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { watchPlaceholderUnderPartial } from "../support/layout";
import { seedWebBackups } from "../support/storage";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

const editorText = (page: Page) => page.getByRole("textbox", { name: /^Text of / });

const announcement = (page: Page) => page.getByRole("status").filter({ hasText: /^Dictation/ });

const dictationPicker = (page: Page) => page.getByRole("button", { name: /Dictation language/ });

const dictationBar = (page: Page) =>
  page.getByRole("button", { name: /Start dictation/ }).locator("xpath=..");

async function downloadEnglishFast(page: Page) {
  await page.goto("/settings#dictation");
  const row = page.getByRole("group", { name: "Moonshine Tiny English, Fast" });
  await tabTo(page, row.getByRole("button", { name: "Download" }), { max: 200 });
  await page.keyboard.press("Enter");
  await expect(row.getByText("Used for English")).toBeVisible({
    timeout: 60_000,
  });
  return row;
}

async function openChapter(page: Page) {
  const url = new URL(page.url());
  const onApp = url.hostname === "127.0.0.1" && !url.pathname.startsWith("/__e2e__");
  if (onApp && url.pathname !== "/") {
    await page.keyboard.press("g");
    await page.keyboard.press("b");
  } else {
    await page.goto("/");
  }
  await page.getByRole("grid", { name: "Books" }).getByRole("row").waitFor();
  await page.keyboard.press("1");
  await page.keyboard.press("Enter");
  await expect(editorText(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+End");
}

async function reachControl(page: Page, target: Locator) {
  await page.keyboard.press("Escape");
  await tabTo(page, target, { backwards: true, max: 120 });
}

async function expectDictationSettingsShown(page: Page) {
  await expect(page.getByRole("switch", { name: "Dictation" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Dictation", exact: true })).toBeInViewport();
}

async function bindCycleDictationShortcut(page: Page) {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  const open = page.getByRole("button", { name: "Customize shortcuts" });
  await tabTo(page, open, { max: 90 });
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog", { name: "Customize shortcuts" });
  await expect(dialog).toBeVisible();
  await tabTo(page, dialog.getByRole("searchbox"));
  await page.keyboard.type("Cycle Dictation language");
  const row = dialog.getByRole("row", {
    name: "Cycle Dictation language",
    exact: true,
  });
  await tabTo(page, row);
  await pressUntilFocused(
    page,
    "ArrowRight",
    row.getByRole("button", {
      name: /^Add a shortcut to Cycle Dictation language/,
    }),
    { max: 8 }
  );
  await page.keyboard.press("Enter");

  const recorder = dialog.getByRole("textbox", { name: /Press the new shortcut/ });
  await expect(recorder).toBeFocused();
  await page.keyboard.press("Alt+l");
  await page.keyboard.press("Enter");
  await expect(row).toContainText("L");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}

test.describe("@wf:dictation-settings @chromium-only", () => {
  test("downloads and removes a model by keyboard", async ({ page }) => {
    const row = await downloadEnglishFast(page);
    await capture(page, "settings-dictation");
    await tabTo(page, row.getByRole("button", { name: "Remove" }), { max: 200 });
    await page.keyboard.press("Enter");
    await expect(row.getByRole("button", { name: "Download" })).toBeVisible();
  });

  test("the Dictation Language tab scopes the models and the language editors", async ({
    page,
  }) => {
    await page.goto("/settings#dictation");
    await expect(page.getByRole("group", { name: "Moonshine Tiny English, Fast" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Moonshine Tiny Spanish, Fast" })).toHaveCount(0);

    const englishTab = page.getByRole("tab", { name: "English" });
    await tabTo(page, englishTab, { max: 200 });
    await pressUntilFocused(page, "ArrowRight", page.getByRole("tab", { name: "Spanish" }));
    await expect(page.getByRole("tab", { name: "Spanish" })).toHaveAttribute(
      "aria-selected",
      "true"
    );

    await expect(page.getByRole("group", { name: "Moonshine Tiny Spanish, Fast" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Moonshine Tiny English, Fast" })).toHaveCount(0);
    await expect(
      page.getByRole("switch", { name: "Spoken punctuation for Spanish" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Spoken punctuation entries for Spanish" })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Dictation vocabulary" })).toBeVisible();
  });

  test("Cancel during download leaves the model not downloaded", async ({ page }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((r) => {
      release = r;
    });
    await page.route(/^https:\/\/download\.moonshine\.ai\//, async (route) => {
      await held;
      await route.abort().catch(() => {});
    });
    await page.goto("/settings#dictation");
    const row = page.getByRole("group", { name: "Moonshine Tiny English, Fast" });
    await tabTo(page, row.getByRole("button", { name: "Download" }), { max: 200 });
    await page.keyboard.press("Enter");
    const cancel = row.getByRole("button", { name: "Cancel" });
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Enter");
    release();
    await expect(row.getByRole("button", { name: "Download" })).toBeVisible();
    await expect(row.getByText("Downloaded")).toHaveCount(0);
  });

  test("a failed download shows the error and a Download button again", async ({ page }) => {
    await page.route(/^https:\/\/download\.moonshine\.ai\//, (route) =>
      route.fulfill({ status: 404 })
    );
    await page.goto("/settings#dictation");
    const row = page.getByRole("group", { name: "Moonshine Tiny English, Fast" });
    await tabTo(page, row.getByRole("button", { name: "Download" }), { max: 200 });
    await page.keyboard.press("Enter");
    await expect(page.getByText(/The download failed|no longer available/).first()).toBeVisible();
    await expect(row.getByRole("button", { name: "Download" })).toBeVisible();
  });

  test("TinyASR comes first, tagged Recommended, in both languages", async ({ page }) => {
    await page.goto("/settings#dictation");
    const names = page.locator('[data-tutorial="dictation.models"]').getByRole("heading", {
      level: 4,
    });
    const tinyAsr = page.getByRole("group", { name: "TinyASR, Accurate, Recommended" });
    await names.first().waitFor();
    await capture(page, "settings-dictation-recommended", {
      around: [page.locator("#dictation")],
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await names.first().scrollIntoViewIfNeeded();
    await capture(page, "settings-dictation-recommended-narrow");
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(names).toHaveText([
      "TinyASR",
      "Moonshine Tiny English",
      "Moonshine Small English",
    ]);
    await expect(tinyAsr.getByText("Recommended")).toBeVisible();

    await tabTo(page, page.getByRole("tab", { name: "English" }), { max: 200 });
    await pressUntilFocused(page, "ArrowRight", page.getByRole("tab", { name: "Spanish" }));
    await expect(names).toHaveText([
      "TinyASR",
      "Moonshine Tiny Spanish",
      "Moonshine Small Spanish",
    ]);
    await expect(tinyAsr.getByText("Recommended")).toBeVisible();
  });

  test("downloading TinyASR leaves the model in use alone until the author picks it", async ({
    page,
  }) => {
    const moonshine = await downloadEnglishFast(page);
    const tinyAsr = page.getByRole("group", { name: "TinyASR, Accurate, Recommended" });
    await tabTo(page, tinyAsr.getByRole("button", { name: "Download" }), {
      backwards: true,
      max: 200,
    });
    await page.keyboard.press("Enter");
    const useIt = tinyAsr.getByRole("button", { name: "Use for English" });
    await expect(useIt).toBeVisible({ timeout: 60_000 });
    await expect(moonshine.getByText("Used for English")).toBeVisible();
    await page.reload();
    await expect(moonshine.getByText("Used for English")).toBeVisible();

    await tabTo(page, useIt, { max: 200 });
    await page.keyboard.press("Enter");
    await expect(tinyAsr.getByText("Used for English")).toBeVisible();
    await expect(moonshine.getByRole("button", { name: "Use for English" })).toBeVisible();
  });

  test("TinyASR types punctuated English into a Chapter", async ({ page }) => {
    await page.goto("/settings#dictation");
    const tinyAsr = page.getByRole("group", { name: "TinyASR, Accurate, Recommended" });
    await tabTo(page, tinyAsr.getByRole("button", { name: "Download" }), { max: 200 });
    await page.keyboard.press("Enter");
    await expect(tinyAsr.getByText("Used for English")).toBeVisible({ timeout: 60_000 });
    await openChapter(page);
    await page.keyboard.press("ControlOrMeta+Shift+Space");
    await expect(announcement(page)).toHaveText(/Dictation on, English/);
    await expect(editorText(page)).toContainText(/worst of times\./, {
      timeout: 30_000,
    });
    await page.keyboard.press("Escape");
    await expect(announcement(page)).toHaveText("Dictation off");
    await expect(editorText(page)).toContainText(/worst of times\./);
  });

  test("turning Dictation off removes the bar and the toggle does nothing; turning it on restores both", async ({
    page,
  }) => {
    const row = await downloadEnglishFast(page);
    await capture(page, "settings-dictation-switch", {
      around: [page.locator("#dictation")],
    });

    const dictationSwitch = page.getByRole("switch", { name: "Dictation" });
    await tabTo(page, dictationSwitch, { backwards: true, max: 200 });
    await page.keyboard.press("Space");
    await expect(dictationSwitch).not.toBeChecked();
    await expect(row.getByText("Used for English")).toBeVisible();

    await page.keyboard.press("Tab");

    await openChapter(page);
    await expect(page.getByRole("button", { name: /dictation/i })).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+Shift+Space");
    await expect(announcement(page)).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expectFocusWithin(page.getByRole("complementary", { name: "Chapter list" }));
    await page.keyboard.press("?");
    const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(help).toBeVisible();
    await capture(page, "shortcut-help");
    await expect(
      help.getByRole("region", { name: "On this screen" }).getByText("Start or stop dictation")
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(help).toBeHidden();

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    const backOn = page.getByRole("switch", { name: "Dictation" });
    await tabTo(page, backOn, { max: 200 });
    await page.keyboard.press("Space");
    await expect(backOn).toBeChecked();
    await expect(
      page
        .getByRole("group", { name: "Moonshine Tiny English, Fast" })
        .getByText("Used for English")
    ).toBeVisible();

    await page.keyboard.press("Tab");
    await expect(
      page
        .getByRole("radiogroup", { name: "Dictation bar size" })
        .getByRole("radio", { name: "Full" })
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await openChapter(page);
    await expect(page.getByRole("button", { name: /Start dictation/ })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+Shift+Space");
    await expect(announcement(page)).toHaveText(/Dictation on, English/);
    await page.keyboard.press("Escape");
    await expect(announcement(page)).toHaveText("Dictation off");
  });
});

test.describe("@wf:dictation-toggle @wf:dictation-interpreter-stats @sc:dictation.toggle @sc:dictation.stop @sc:dictation.cycleLanguage @chromium-only", () => {
  test("dictates into a Chapter, Escape stops, undo removes the line", async ({ page }) => {
    await downloadEnglishFast(page);
    await openChapter(page);
    await capture(page, "dictation-idle");

    await page.keyboard.press("ControlOrMeta+Shift+Space");
    await expect(announcement(page)).toHaveText(/Dictation on, English/);
    await expect(editorText(page)).toContainText("best of times", {
      timeout: 20_000,
    });
    await capture(page, "dictation-listening");

    await page.keyboard.press("Escape");
    await expect(announcement(page)).toHaveText("Dictation off");
    await expect(editorText(page)).toBeFocused();
    await expect(editorText(page)).toContainText("best of times");

    await page.keyboard.press("ControlOrMeta+z");
    await expect(editorText(page)).not.toContainText("worst of times");

    await page.keyboard.press("Escape");
    await tabTo(page, page.getByRole("button", { name: "Back to Home" }), {
      backwards: true,
      max: 120,
    });
    await page.keyboard.press("Enter");
    await page.keyboard.press("g");
    await page.keyboard.press("s");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await page.locator("#dictation").scrollIntoViewIfNeeded();
    await capture(page, "settings-dictation-interpreter", {
      around: [page.locator("#dictation")],
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#dictation p").last().scrollIntoViewIfNeeded();
    await capture(page, "settings-dictation-interpreter-narrow");
    await expect(page.getByText(/Interpreter: typical delay/)).toBeVisible();
  });

  test("on an empty Chapter the placeholder steps aside while the spoken line shows", async ({
    page,
  }) => {
    await downloadEnglishFast(page);
    await openChapter(page);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    await expect(editorText(page).locator("p.is-editor-empty")).toHaveCount(1);
    const placeholderUnderPartial = await watchPlaceholderUnderPartial(editorText(page));

    await page.keyboard.press("ControlOrMeta+Shift+Space");
    await expect(editorText(page)).toContainText("best of times", { timeout: 20_000 });
    await page.keyboard.press("Escape");
    await expect(announcement(page)).toHaveText("Dictation off");

    const seen = await placeholderUnderPartial();
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(["none"]));
  });

  test("the floating mic button toggles the same session by Enter", async ({ page }) => {
    await downloadEnglishFast(page);
    await openChapter(page);

    await reachControl(page, page.getByRole("button", { name: /Start dictation/ }));
    await page.keyboard.press("Enter");
    await expect(announcement(page)).toHaveText(/Dictation on, English/);

    await page.keyboard.press("Enter");
    await expect(announcement(page)).toHaveText("Dictation off");
    await expect(page.getByRole("button", { name: /Start dictation/ })).toBeFocused();
  });

  test("the language picker switches language with arrow keys", async ({ page }) => {
    await downloadEnglishFast(page);
    await openChapter(page);

    const picker = dictationPicker(page);
    await expect(picker).toContainText("auto");
    await reachControl(page, picker);
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");

    await expect(picker).toContainText("en");
    await expect(picker).not.toContainText("auto");
  });

  test("Cycle Dictation language, bound in the Shortcut Editor, cycles the picker and announces", async ({
    page,
  }) => {
    await downloadEnglishFast(page);
    await bindCycleDictationShortcut(page);

    await openChapter(page);
    const picker = dictationPicker(page);
    await expect(picker).toContainText("auto");

    await page.keyboard.press("Alt+l");
    await expect(announcement(page)).toHaveText("Dictation language: English");
    await expect(picker).toContainText("en");

    await page.keyboard.press("Alt+l");
    await expect(announcement(page)).toHaveText("Dictation language: Auto");
    await expect(picker).toContainText("auto");
  });

  test("the bar keeps the same width across picker values", async ({ page }) => {
    await downloadEnglishFast(page);
    await openChapter(page);

    const bar = dictationBar(page);
    await expect(bar).toBeVisible();
    await capture(page, "dictation-bar-wide", { around: [bar] });

    const picker = dictationPicker(page);
    const autoBarWidth = (await bar.boundingBox())?.width ?? 0;
    const autoPickerWidth = (await picker.boundingBox())?.width ?? 0;
    expect(autoBarWidth).toBeGreaterThan(0);

    await reachControl(page, picker);
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(picker).toContainText("en");

    const enBarWidth = (await bar.boundingBox())?.width ?? 0;
    const enPickerWidth = (await picker.boundingBox())?.width ?? 0;
    expect(enBarWidth).toBeCloseTo(autoBarWidth, 1);
    expect(enPickerWidth).toBeCloseTo(autoPickerWidth, 1);
  });

  test("with no model downloaded, the shortcut hints and the mic leads to Settings", async ({
    page,
  }) => {
    await openChapter(page);
    await capture(page, "dictation-no-model");

    await page.keyboard.press("ControlOrMeta+Shift+Space");
    await expect(page.getByText(/No English dictation model is downloaded/).first()).toBeVisible();

    const mic = page.getByRole("button", { name: /Download a dictation model/ });
    await expect(mic).toBeVisible();
    await reachControl(page, mic);
    await page.keyboard.press("Enter");
    await expectDictationSettingsShown(page);
  });

  test("the bar's settings button lands on the Dictation section", async ({ page }) => {
    await page.goto("/");
    await seedWebBackups(page, 20);
    await openChapter(page);

    await reachControl(page, page.getByRole("button", { name: "Dictation settings" }));
    await page.keyboard.press("Enter");
    await expectDictationSettingsShown(page);
    const heading = await page
      .getByRole("heading", { name: "Dictation", exact: true })
      .boundingBox();
    const viewport = page.viewportSize();
    expect(heading && viewport && heading.y < viewport.height / 4).toBe(true);
    await capture(page, "dictation-settings-from-bar");
  });
});

test.describe("@wf:dictation-toggle @chromium-only at phone width", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the bar fits a phone width", async ({ page }) => {
    await downloadEnglishFast(page);
    await openChapter(page);

    const bar = dictationBar(page);
    await expect(bar).toBeVisible();
    await capture(page, "dictation-bar-narrow", { around: [bar] });

    const box = await bar.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
    const pickerBox = await dictationPicker(page).boundingBox();
    expect(pickerBox?.width ?? 0).toBeGreaterThan(0);
    expect((pickerBox?.x ?? 0) + (pickerBox?.width ?? 0)).toBeLessThanOrEqual(390);
  });
});

test.describe("@wf:dictation-toggle @webkit-only", () => {
  test("shows no dictation control", async ({ page }) => {
    await openChapter(page);
    await expect(page.getByRole("button", { name: /dictation/i })).toHaveCount(0);
  });
});
