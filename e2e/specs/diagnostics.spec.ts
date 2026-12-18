import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import {
  expectFocusWithin,
  expectTabContained,
  isFocusWithin,
  pressUntilFocused,
  tabTo,
} from "../support/keyboard";
import { SEED_BOOK, SEED_CHAPTERS } from "../support/seed/names";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

const outline = (page: Page) => page.getByRole("navigation", { name: "Settings sections" });
const tree = (page: Page) => outline(page).getByRole("treegrid", { name: "Settings sections" });
const diagnosticsEntry = (page: Page) =>
  tree(page).getByRole("row", { name: /^Diagnostics(, current)?$/ });
const previewButton = (page: Page) => page.getByRole("button", { name: "Preview", exact: true });
const clearButton = (page: Page) => page.getByRole("button", { name: "Clear", exact: true });
const reportDialog = (page: Page) => page.getByRole("dialog", { name: "Problem report" });

async function openDiagnostics(page: Page): Promise<void> {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await expect(tree(page)).toBeVisible();
  for (let i = 0; i < 12 && !(await isFocusWithin(tree(page))); i++) {
    await page.keyboard.press("Shift+Tab");
  }
  await expectFocusWithin(tree(page));
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", diagnosticsEntry(page), { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Diagnostics", level: 2 })).toBeFocused();
}

async function openPreview(page: Page): Promise<Locator> {
  await tabTo(page, previewButton(page), { max: 20 });
  await expect(previewButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = reportDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("Diagnostics @wf:settings-diagnostics", () => {
  test("Preview shows the Problem Report with focus inside and no Library titles", async ({
    page,
  }) => {
    await openDiagnostics(page);
    const dialog = await openPreview(page);

    await expectFocusWithin(dialog);
    const report = dialog.locator("pre");
    await expect(report).toBeVisible();
    const text = (await report.textContent()) ?? "";
    expect(text).toContain('"schemaVersion": 1');
    expect(text).toContain('"versions"');
    expect(text).toContain('"events"');
    expect(text).toContain('"syncState"');
    expect(text).toContain('"tombstones"');
    expect(text).not.toContain(SEED_BOOK.title);
    expect(text).not.toContain(SEED_BOOK.authorName);
    for (const chapter of SEED_CHAPTERS) {
      expect(text).not.toContain(chapter.title);
      expect(text).not.toContain(chapter.text);
    }

    await expectTabContained(page, dialog);
    await capture(page, "settings-diagnostics-report");
  });

  test("Escape closes the Problem Report and returns focus to Preview", async ({ page }) => {
    await openDiagnostics(page);
    const dialog = await openPreview(page);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(previewButton(page)).toBeFocused();
  });

  test("Clear runs by keyboard and shows its confirmation toast", async ({ page }) => {
    await openDiagnostics(page);
    const clear = clearButton(page);
    await tabTo(page, clear, { max: 20 });
    await expect(clear).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("status").filter({ hasText: "Diagnostic log cleared" })
    ).toBeVisible();
  });
});
