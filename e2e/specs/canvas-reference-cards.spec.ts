import { pressUntilFocused, tabTo } from "../support/keyboard";
import { croppedText } from "../support/layout";
import { expect, test } from "../support/test";
import { SEED_LONG_CARDS } from "../support/seed/names";

// A Canvas Reference card holds a clamped title and preview above its Book and
// tags. The card's box is a floor, not a ceiling: a long title, preview, Book,
// and tags must each show whole lines instead of being squeezed or clipped by
// the card (a fixed height cut text mid-line, worse in taller fonts).

test.use({ library: "canvasLongCards" });

test.describe("Canvas Reference cards @wf:canvas-note-ref", () => {
  test("a long Note and Chapter card show every line whole", async ({ page }) => {
    await page.goto("/canvas");
    const grid = page.getByRole("grid", { name: "Canvases" });
    const row = grid.getByRole("row", { name: /Long cards/ });
    await expect(row).toBeVisible();
    await tabTo(page, grid.getByRole("row").first(), { max: 40 });
    await page.keyboard.press("Home");
    await pressUntilFocused(page, "ArrowRight", row, { max: 12 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();

    for (const id of ["ref-long-note", "ref-long-chapter"]) {
      const card = page.getByTestId(`rf__node-${id}`).locator(":scope > div").first();
      await expect(card.getByRole("heading")).toBeVisible();
      // The preview resolves after the card mounts; wait for its text.
      await expect(card.getByText(/The keeper trims the wick/)).toBeVisible();
      expect(await croppedText(card), id).toEqual([]);
    }
    // The Note card still shows its Book and tags beneath the text.
    const note = page.getByTestId("rf__node-ref-long-note");
    await expect(note.getByText(SEED_LONG_CARDS.book)).toBeVisible();
    for (const tag of SEED_LONG_CARDS.tags)
      await expect(note.getByText(tag, { exact: true }).filter({ visible: true })).toBeVisible();
  });
});
