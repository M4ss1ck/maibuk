import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo, tabToEither } from "../support/keyboard";
import { expect, test } from "../support/test";
import {
  dictationStatus,
  downloadEnglishFast,
  openChapter,
  startDictation,
  stopDictation,
} from "../support/voice-focus";

// The Dictation Bar's size (Settings → Dictation) and its collapse. Chromium
// only, like every Dictation spec: WebKit is not cross-origin isolated.
test.use({ library: "oneBookThreeChapters" });

const mic = (page: Page) => page.getByRole("button", { name: /(Start|Stop) dictation/ });
const bar = (page: Page) => mic(page).locator("xpath=..");
const picker = (page: Page) => page.getByRole("button", { name: /Dictation language/ });
const sizeGroup = (page: Page) => page.getByRole("radiogroup", { name: "Dictation bar size" });

const SIZES = ["Hidden", "Compact", "Full"] as const;

/** Settings → Dictation; Tab reaches the checked size and the arrows step to `size`. */
async function pickSize(page: Page, size: (typeof SIZES)[number]) {
  // A model download leaves the page here already; a goto to the same URL
  // would not navigate.
  if (!page.url().endsWith("/settings#dictation")) await page.goto("/settings#dictation");
  const radio = (name: string) => sizeGroup(page).getByRole("radio", { name });
  let current = -1;
  for (const [i, name] of SIZES.entries()) if (await radio(name).isChecked()) current = i;
  await tabTo(page, radio(SIZES[current]), { max: 200 });
  const target = SIZES.indexOf(size);
  for (let i = current; i !== target; i += target > current ? 1 : -1) {
    await page.keyboard.press(target > current ? "ArrowRight" : "ArrowLeft");
  }
  await expect(radio(size)).toBeChecked();
  // A radio is a typing target; leave it so the "g b" Shortcut reaches Home.
  await page.keyboard.press("Tab");
}

/** The bar's controls sit after the Tab-trapping editor; wrap to them from the top. */
async function reachBar(page: Page, target: ReturnType<Page["getByRole"]>) {
  await page.keyboard.press("Escape");
  await tabTo(page, target, { backwards: true, max: 120 });
}

// Canvas Label helpers, as in canvas-label.spec.ts: keyboard only, on the
// seeded `canvasWithNodes` Library.
const canvasLabels = (page: Page) => page.locator(".react-flow__node-label");
const labelTool = (page: Page) => page.getByRole("button", { name: "Label", exact: true });
const labelText = (page: Page) => page.getByRole("textbox", { name: "Label text" });

async function openMap(page: Page) {
  await page.goto("/canvas");
  const grid = page.getByRole("grid", { name: "Canvases" });
  const row = grid.getByRole("row", { name: /Map/ });
  await expect(row).toBeVisible();
  await tabTo(page, grid.getByRole("row").first(), { max: 40 });
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowRight", row, { max: 12 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
  await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
  await expect(canvasLabels(page)).toHaveCount(0);
}

async function placeLabel(page: Page, text: string) {
  await tabTo(page, page.getByRole("button", { name: "Select", exact: true }), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", labelTool(page), { max: 12 });
  await expect(labelTool(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(labelTool(page)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect(labelText(page)).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  const label = canvasLabels(page).filter({ hasText: text });
  await expect(label).toHaveCount(1);
  return label;
}

/** Space on the focused node selects it, which shows its inspector card. */
async function selectLabel(page: Page, label: Locator) {
  const heading = page.getByRole("heading", { name: "Label", exact: true });
  if ((await heading.count()) === 0) {
    await tabTo(page, label, { max: 120 });
    await page.keyboard.press(" ");
  }
  await expect(heading).toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };
const intersects = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`No bounding box for ${locator}`);
  return box;
}

test.describe("@wf:dictation-bar-size @sc:dictation.toggleBar @chromium-only", () => {
  test("Compact in Settings draws the editor's bar at its preview's size", async ({ page }) => {
    await downloadEnglishFast(page);
    await pickSize(page, "Compact");
    await capture(page, "dictation-bar-size-setting", { around: [sizeGroup(page)] });
    const previews = sizeGroup(page).locator("[data-dictation-bar-preview] > [data-bar-part]");
    const compactPreview = await previews.nth(0).boundingBox();
    const fullPreview = await previews.nth(1).boundingBox();

    await openChapter(page);
    await expect(picker(page)).toHaveText(/auto/);
    await capture(page, "dictation-bar-compact", { around: [bar(page)] });
    const compactBar = await bar(page).boundingBox();
    expect(compactBar?.width).toBeCloseTo(compactPreview?.width ?? -1, 0);
    expect(compactBar?.height).toBeCloseTo(compactPreview?.height ?? -1, 0);
    // Compact takes markedly less room than Full.
    expect(compactBar?.width ?? 0).toBeLessThan((fullPreview?.width ?? 0) * 0.75);

    await pickSize(page, "Full");
    await openChapter(page);
    await capture(page, "dictation-bar-full", { around: [bar(page)] });
    const fullBar = await bar(page).boundingBox();
    expect(fullBar?.width).toBeCloseTo(fullPreview?.width ?? -1, 0);
  });

  test("collapses to the microphone, stays collapsed across screens, and expands", async ({
    page,
  }) => {
    await downloadEnglishFast(page);
    await openChapter(page);

    const collapse = page.getByRole("button", { name: "Collapse dictation bar" });
    await reachBar(page, collapse);
    await page.keyboard.press("Enter");
    const expand = page.getByRole("button", { name: "Expand dictation bar" });
    await expect(expand).toBeFocused();
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    await expect(picker(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Dictation settings" })).toHaveCount(0);
    await expect(mic(page)).toBeVisible();
    await capture(page, "dictation-bar-collapsed", { around: [bar(page)] });

    // The microphone still starts and stops the Session while collapsed.
    await startDictation(page);
    await stopDictation(page);

    // Ephemeral has its own bar; the collapse is the same.
    await page.keyboard.press("Escape");
    await page.keyboard.press("g");
    await page.keyboard.press("e");
    await expect(page.getByRole("button", { name: "Expand dictation bar" })).toBeVisible();

    await openChapter(page);
    await reachBar(page, page.getByRole("button", { name: "Expand dictation bar" }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Collapse dictation bar" })).toBeFocused();
    await expect(picker(page)).toBeVisible();
  });

  test("Hidden shows only a microphone while a Session runs", async ({ page }) => {
    await downloadEnglishFast(page);
    await pickSize(page, "Hidden");
    await openChapter(page);
    await expect(mic(page)).toHaveCount(0);

    await startDictation(page);
    await expect(page.getByRole("button", { name: /Stop dictation/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Collapse|Expand/ })).toHaveCount(0);
    await expect(picker(page)).toHaveCount(0);
    await capture(page, "dictation-bar-hidden-listening", { around: [bar(page)] });

    await page.keyboard.press("Escape");
    await expect(dictationStatus(page)).toHaveText("Dictation off");
    await expect(mic(page)).toHaveCount(0);
  });
});

test.describe("@wf:dictation-bar-size @chromium-only", () => {
  test.use({ library: "canvasWithNodes" });

  const VIEWPORTS = [
    { width: 1280, height: 800 },
    { width: 900, height: 480 },
    { width: 390, height: 844 },
  ];
  const VISIBLE_SIZES = ["Full", "Compact"] as const;
  const TEXT = "Beacon";

  test("on the Canvas the Label card stays clear of the bar at every size, collapsed or expanded", async ({
    page,
  }) => {
    await downloadEnglishFast(page);
    await openMap(page);
    const canvasUrl = page.url();
    await placeLabel(page, TEXT);
    await selectLabel(page, canvasLabels(page).filter({ hasText: TEXT }));
    // The Edit Session saves on a debounce; leaving for Settings before it lands
    // would drop the new Label, so wait for the app's own saved signal.
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    const collapse = page.getByRole("button", { name: "Collapse dictation bar" });
    const expand = page.getByRole("button", { name: "Expand dictation bar" });

    for (const size of VISIBLE_SIZES) {
      await pickSize(page, size);
      await page.goto(canvasUrl);
      await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
      const label = canvasLabels(page).filter({ hasText: TEXT });
      await expect(label).toHaveCount(1);
      await selectLabel(page, label);

      const heading = page.getByRole("heading", { name: "Label", exact: true });
      const card = heading.locator("xpath=../..");
      const deleteButton = card.getByRole("button", { name: "Delete", exact: true });
      // The card's slot in the right column scrolls when the card is taller than the room left.
      const slot = card.locator("xpath=..");
      const frame = page.locator('[data-bar-part="frame"]');

      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        for (const isCollapsed of [false, true]) {
          if (isCollapsed) {
            await tabToEither(page, collapse, { max: 120 });
            await page.keyboard.press("Enter");
            await expect(expand).toBeVisible();
          } else if ((await expand.count()) > 0) {
            await tabToEither(page, expand, { max: 120 });
            await page.keyboard.press("Enter");
            await expect(collapse).toBeVisible();
          }

          await expect(card).toBeVisible();
          // Captured before the checks, so the base's failing run still shows the overlap.
          if (size === "Full" && viewport.width === 1280 && !isCollapsed) {
            await capture(page, "canvas-label-card-dictation-bar", { around: [card, frame] });
          }
          await deleteButton.scrollIntoViewIfNeeded();
          const slotBox = await boxOf(slot);
          const frameBox = await boxOf(frame);
          const deleteBox = await boxOf(deleteButton);
          const detail = `${size} ${viewport.width}x${viewport.height} collapsed=${isCollapsed} slot=${JSON.stringify(slotBox)} frame=${JSON.stringify(frameBox)} delete=${JSON.stringify(deleteBox)}`;
          expect(intersects(slotBox, frameBox), detail).toBe(false);
          expect(slotBox.y >= 0 && slotBox.y + slotBox.height <= viewport.height, detail).toBe(
            true
          );
          expect(intersects(deleteBox, frameBox), detail).toBe(false);
          expect(
            deleteBox.y >= slotBox.y &&
              deleteBox.y + deleteBox.height <= slotBox.y + slotBox.height &&
              deleteBox.x + deleteBox.width <= viewport.width,
            detail
          ).toBe(true);
        }
      }
    }
  });
});
