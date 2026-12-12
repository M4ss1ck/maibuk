import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { expectFocusWithin, isFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { PORTUGUESE_BOOK } from "../support/seed/names";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

const editorText = (page: Page) => page.getByRole("textbox", { name: /^Text of / });
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Toolbar" });
const spellCheckLanguage = (page: Page) =>
  toolbar(page).getByRole("button", { name: /^Spell check language/ });

const CHAPTER_TEXT = "The storm came in from the west without warning.";

async function openEditor(page: Page, chapterText = CHAPTER_TEXT) {
  await seedSettings(page, { toolbarExpanded: true });
  await page.goto("/");
  await page.getByRole("grid", { name: "Books" }).getByRole("row").waitFor();
  await page.keyboard.press("1");
  await page.keyboard.press("Enter");
  await expect(editorText(page)).toContainText(chapterText);
  await expect(editorText(page)).toBeFocused();
  return chapterText;
}

async function selectSeededWord(page: Page, word: string, chapterText: string) {
  const start = chapterText.indexOf(word);
  if (start < 0) throw new Error(`"${word}" is not in the seeded chapter text`);
  await page.keyboard.press("Home");
  for (let i = 0; i < start; i++) await page.keyboard.press("ArrowRight");
  for (let i = 0; i < word.length; i++) await page.keyboard.press("Shift+ArrowRight");
}

async function focusToolbarControl(page: Page, target: Locator) {
  await page.keyboard.press("Escape");
  await expectFocusWithin(page.getByRole("complementary", { name: "Chapter list" }));
  for (let i = 0; i < 40; i++) {
    if (await isFocusWithin(toolbar(page))) break;
    await page.keyboard.press("Tab");
  }
  if (!(await isFocusWithin(toolbar(page)))) throw new Error("Tab never reached the toolbar");
  await pressUntilFocused(page, "ArrowRight", target, { max: 120 });
}

async function stubWiktionary(page: Page, definition: string) {
  await page.route("https://en.wiktionary.org/**", (route) =>
    route.fulfill({
      json: {
        parse: {
          text: `<div class="mw-parser-output"><p>${definition}</p></div>`,
        },
      },
    })
  );
}

async function openContextMenuOnMisspelling(page: Page, word: string) {
  await expect(editorText(page).locator(".spellcheck-error")).toContainText(word);
  await page.keyboard.press("End");
  for (let i = 0; i < word.length; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Shift+F10");
  const menu = page.getByRole("menu", { name: "Editor options" });
  await expect(menu).toBeVisible();
  return menu;
}

test.describe("spell check @wf:editor-spell-check", () => {
  test("a misspelled word is marked and the context menu replaces it", async ({ page }) => {
    await openEditor(page);
    await page.keyboard.press("End");
    await page.keyboard.type(" recieve");
    await expect(editorText(page).locator(".spellcheck-error")).toContainText("recieve");

    const menu = await openContextMenuOnMisspelling(page, "recieve");
    const suggestion = menu.getByRole("menuitem", { name: "receive", exact: true });
    await pressUntilFocused(page, "ArrowDown", suggestion, { max: 12 });
    await page.keyboard.press("Enter");

    await expect(editorText(page)).toContainText("receive");
    await expect(editorText(page).locator(".spellcheck-error")).toHaveCount(0);
  });

  test("Add to Dictionary unmarks the word and the Custom Dictionary keeps it", async ({
    page,
  }) => {
    await openEditor(page);
    await page.keyboard.press("End");
    await page.keyboard.type(" teh");
    const menu = await openContextMenuOnMisspelling(page, "teh");
    await pressUntilFocused(
      page,
      "ArrowDown",
      menu.getByRole("menuitem", { name: "Add to Dictionary" }),
      {
        max: 12,
      }
    );
    await page.keyboard.press("Enter");

    await expect(editorText(page).locator(".spellcheck-error")).toHaveCount(0);

    await page.reload();
    await expect(editorText(page)).toBeVisible();
    await page.goto("/settings");
    await expect(page.getByText("1 words")).toBeVisible();
    const edit = page.getByRole("button", { name: "Edit", exact: true });
    await expect(edit).toBeVisible();
    await tabTo(page, edit, { max: 200 });
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Custom Dictionary" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("teh");

    await tabTo(page, dialog.getByRole("button", { name: "Remove" }));
    await page.keyboard.press("Enter");
    await expect(dialog).not.toContainText("teh");
  });
});

test.describe("a Writing Language outside the picker @wf:editor-spell-check", () => {
  test.use({ library: "portugueseBook" });

  test("a Book in a language outside the picker keeps its tag", async ({ page }) => {
    await openEditor(page, PORTUGUESE_BOOK.text);

    await expect.soft(editorText(page)).toHaveAttribute("lang", PORTUGUESE_BOOK.language);
    await expect.soft(spellCheckLanguage(page)).toContainText(PORTUGUESE_BOOK.language);

    await focusToolbarControl(page, spellCheckLanguage(page));
    await page.keyboard.press("Enter");
    const picker = page.getByRole("menu", { name: "Spell check language" });
    await expect(picker.getByRole("menuitemradio", { name: /English/ })).toBeVisible();
    await expect(picker.getByRole("menuitemradio", { name: /Español/ })).toBeVisible();
    await expect
      .soft(picker.getByRole("menuitemradio", { name: /português \(brasil\)/i }))
      .toBeVisible();
    await capture(page, "spell-check-language-picker");
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();

    await page.keyboard.press("Escape");
    await expect(editorText(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expectFocusWithin(page.getByRole("complementary", { name: "Chapter list" }));
    const settings = page.getByRole("button", { name: "Book Settings" });
    await tabTo(page, settings, { max: 80, backwards: true });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Book Settings" });
    await expect
      .soft(dialog.getByRole("button", { name: /Language/ }))
      .toContainText("português (Brasil)", { ignoreCase: true });
    await capture(page, "book-language-select");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await page.reload();
    await expect(editorText(page)).toHaveAttribute("lang", PORTUGUESE_BOOK.language);
    await expect(spellCheckLanguage(page)).toContainText(PORTUGUESE_BOOK.language);
  });
});

test.describe("custom dictionary and word lookup @wf:editor-custom-dictionary @wf:editor-word-lookup @sc:editor.dictionary", () => {
  test("Mod+Shift+D prompts for a word and shows its definition", async ({ page }) => {
    await stubWiktionary(page, "A gentle wind.");
    await openEditor(page);
    await page.keyboard.press("Control+Shift+d");

    const prompt = page.getByRole("dialog", { name: "Look up a word" });
    await expect(prompt).toBeVisible();
    const word = prompt.getByRole("textbox", { name: "Word" });
    await expect(word).toBeFocused();
    await page.keyboard.type("breeze");
    await tabTo(page, prompt.getByRole("button", { name: "Look up", exact: true }));
    await page.keyboard.press("Enter");

    const definition = page.getByRole("dialog", { name: "breeze" });
    await expect(definition).toContainText("A gentle wind.");
    await page.keyboard.press("Escape");
    await expect(definition).toBeHidden();
    await expect(editorText(page)).toBeFocused();
  });

  test("Look up a selected word shows its definition", async ({ page }) => {
    await stubWiktionary(page, "A violent disturbance of the atmosphere.");
    const chapterText = await openEditor(page);
    await selectSeededWord(page, "storm", chapterText);
    await page.keyboard.press("Control+Shift+d");

    const definition = page.getByRole("dialog", { name: "storm" });
    await expect(definition).toContainText("A violent disturbance of the atmosphere.");
  });

  test("an unavailable dictionary says so instead of failing", async ({ page }) => {
    const chapterText = await openEditor(page);
    await selectSeededWord(page, "storm", chapterText);
    await page.keyboard.press("Control+Shift+d");

    const definition = page.getByRole("dialog", { name: "storm" });
    await expect(definition).toContainText("No definition found");
  });
});
