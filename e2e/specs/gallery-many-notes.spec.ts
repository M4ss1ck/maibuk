import type { Page } from "@playwright/test";
import { galleryCollection } from "../support/gallery-layout";
import { expectFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

const grid = (page: Page) => page.getByRole("grid", { name: "Notes", exact: true });
const bodyRows = (page: Page) => grid(page).getByRole("rowgroup").getByRole("row");
const noteRow = (page: Page, title: string) =>
  grid(page).getByRole("row", { name: new RegExp(`^${title}`) });
const titleHeader = (page: Page) => grid(page).getByRole("columnheader", { name: /^Title/ });

test.describe("the Notes List with 1,000 Notes @wf:gallery-many-notes", () => {
  test.use({ library: "thousandNotes" });

  test("the List renders a window of rows, the Title header reorders all of them, and Ctrl+End and PageDown reach the last Note", async ({
    page,
  }) => {
    await page.goto("/notes");
    await tabTo(page, page.getByRole("button", { name: "List", exact: true }), { max: 60 });
    await page.keyboard.press("Enter");
    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
    await expect(grid(page)).toBeVisible();

    await test.step("the DOM holds a window of rows, not all 1,000", async () => {
      await expect(bodyRows(page).first()).toBeVisible();
      const rendered = await bodyRows(page).count();
      expect(rendered).toBeGreaterThan(0);
      expect(rendered).toBeLessThan(60);
    });

    await test.step("the Title header sorts all 1,000 Notes A to Z", async () => {
      await tabTo(page, grid(page).getByRole("gridcell").first(), { max: 10 });
      await pressUntilFocused(page, "ArrowUp", titleHeader(page), { max: 3 });
      const started = Date.now();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: /^Sort notes: Title/ })).toBeVisible();
      await page.keyboard.press("Control+Home");
      await expectFocusWithin(noteRow(page, "Note 0001"));
      console.log(
        `[gallery-many-notes] Title sort of 1,000 Notes shown after ${Date.now() - started} ms`
      );
    });

    await test.step("Ctrl+End reaches the last Note", async () => {
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Control+End");
      await expectFocusWithin(noteRow(page, "Note 1000"));
    });

    await test.step("PageDown moves a page down from the first Note, and Ctrl+End reaches the last", async () => {
      await page.keyboard.press("Control+Home");
      await expectFocusWithin(noteRow(page, "Note 0001"));
      await page.keyboard.press("PageDown");
      await expect(page.locator(":focus")).not.toContainText("Note 0001");
      await page.keyboard.press("Control+End");
      await expectFocusWithin(noteRow(page, "Note 1000"));
    });
  });
});
