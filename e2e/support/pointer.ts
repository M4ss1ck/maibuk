// Mouse gestures on the Cover Designer's stage, and the geometry reads that
// prove what they did (#1113). The keyboard specs drive every Cover action, but
// never reach hit testing, pointer capture, or what the browser paints, so a
// stage could pass all of them and still fail with a mouse. Only a test tagged
// @pointer may call these (CODING_STANDARDS.md "E2E", e2e/README.md "Driving a
// drawing surface with the mouse"); the guard enforces it.
//
// Every read is the browser's own layout (getBoundingClientRect through
// Playwright's boundingBox), never a component attribute, so an assertion
// compares what the author sees: the outline against the ink it marks, a
// dragged Layer against the pointer's travel.

import { expect, type Locator, type Page } from "@playwright/test";

/** A place on the Cover's page, as fractions of the drawn page box. */
export type StagePoint = readonly [number, number];

/** A box on screen, in CSS pixels. */
export interface ScreenBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The Cover's stage: the application region named "Cover". */
export const coverStage = (page: Page): Locator =>
  page.getByRole("application", { name: "Cover", exact: true });

/** The Cover's drawn page: the rect the stage paints the page with. */
const pageRect = (page: Page): Locator =>
  coverStage(page).locator('[data-testid="cover-page"], [data-testid="cover-page-border"]').first();

async function boxOf(target: Locator): Promise<ScreenBox> {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  if (box === null) throw new Error("the element has no box on screen");
  return box;
}

/** The screen point at `at`, as fractions of the drawn page. */
export async function stagePoint(page: Page, at: StagePoint): Promise<[number, number]> {
  const box = await boxOf(pageRect(page));
  return [box.x + box.width * at[0], box.y + box.height * at[1]];
}

/** The drawn page's box on screen. */
export async function pageBox(page: Page): Promise<ScreenBox> {
  return boxOf(pageRect(page));
}

/** A primary click on the page at `at`. */
export async function clickStage(page: Page, at: StagePoint): Promise<void> {
  const [x, y] = await stagePoint(page, at);
  await page.mouse.click(x, y);
}

/** A double click on the page at `at`. */
export async function dblclickStage(page: Page, at: StagePoint): Promise<void> {
  const [x, y] = await stagePoint(page, at);
  await page.mouse.dblclick(x, y);
}

/** A primary click on the middle of a screen box. */
export async function clickBox(page: Page, box: ScreenBox): Promise<void> {
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** A double click on the middle of a screen box. */
export async function dblclickBox(page: Page, box: ScreenBox): Promise<void> {
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
}

/** A press at `from`, a drag in `steps` moves to `to`, and a release, both on the page. */
export async function dragStage(
  page: Page,
  from: StagePoint,
  to: StagePoint,
  steps = 12
): Promise<void> {
  const start = await stagePoint(page, from);
  const end = await stagePoint(page, to);
  await page.mouse.move(start[0], start[1]);
  await page.mouse.down();
  await page.mouse.move(end[0], end[1], { steps });
  await page.mouse.up();
}

/**
 * Presses the middle of `box`, drags by `dx`, `dy` screen pixels, and releases.
 * `during` runs while the button is still down, after the last move, so a test
 * can read the live preview.
 */
export async function dragBoxBy(
  page: Page,
  box: ScreenBox,
  dx: number,
  dy: number,
  during?: () => Promise<void>,
  options: { alt?: boolean } = {}
): Promise<void> {
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Alt is the drag's own bypass for snapping, as it is in the Maps editor.
  if (options.alt === true) await page.keyboard.down("Alt");
  await page.mouse.move(x + dx, y + dy, { steps: 16 });
  if (during !== undefined) await during();
  await page.mouse.up();
  if (options.alt === true) await page.keyboard.up("Alt");
}

/** A transform grip of the selected Layer, by name: nw, n, ne, e, se, s, sw, w, rotate, bend. */
export const coverHandle = (page: Page, name: string): Locator =>
  coverStage(page).getByTestId(`cover-handle-${name}`);

/** Pulls one transform grip by `dx`, `dy` screen pixels. */
export async function dragHandle(page: Page, name: string, dx: number, dy: number): Promise<void> {
  await dragBoxBy(page, await boxOf(coverHandle(page, name)), dx, dy);
}

/** The selection outline the stage draws around the selected Layer. */
export async function selectionBox(page: Page): Promise<ScreenBox> {
  return boxOf(coverStage(page).getByTestId("cover-selection").first());
}

/** The last Cover Picture's drawn image. */
export async function pictureBox(page: Page): Promise<ScreenBox> {
  return boxOf(coverStage(page).locator("[data-layer-id] image").last());
}

/** The drawn text of the Cover Label that reads `text`. */
export async function labelInkBox(page: Page, text: string): Promise<ScreenBox> {
  return boxOf(coverStage(page).locator("[data-layer-id] text").filter({ hasText: text }).first());
}

/** The fill the drawn page shows, as the browser computes it. */
export async function pageFill(page: Page): Promise<string> {
  return pageRect(page).evaluate((node) => getComputedStyle(node).fill);
}

/**
 * How many `<image>` elements the document gained while `gesture` ran: a stage
 * that re-creates a picture on every frame blinks (#1113), one that moves it
 * in place adds none.
 */
export async function imagesAddedDuring(page: Page, gesture: () => Promise<void>): Promise<number> {
  await page.evaluate(() => {
    const scope = window as unknown as {
      __coverImagesAdded: number;
      __coverObserver?: MutationObserver;
    };
    scope.__coverImagesAdded = 0;
    scope.__coverObserver?.disconnect();
    scope.__coverObserver = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.localName === "image") scope.__coverImagesAdded += 1;
          scope.__coverImagesAdded += node.querySelectorAll("image").length;
        }
      }
    });
    scope.__coverObserver.observe(document.body, { subtree: true, childList: true });
  });
  await gesture();
  return page.evaluate(() => {
    const scope = window as unknown as {
      __coverImagesAdded: number;
      __coverObserver?: MutationObserver;
    };
    scope.__coverObserver?.disconnect();
    return scope.__coverImagesAdded;
  });
}

/**
 * Rests the mouse on `button` and returns the tooltip it shows, or null after a
 * wait. The tooltip is matched by the button's own name: a focused control
 * elsewhere on the page keeps its tooltip open too, so there can be two.
 */
export async function tooltipFor(page: Page, button: Locator): Promise<string | null> {
  const label = (await button.getAttribute("aria-label")) ?? "";
  await button.hover();
  const tooltip = page.getByRole("tooltip").filter({ hasText: label });
  try {
    await expect(tooltip).toBeVisible({ timeout: 3_000 });
  } catch {
    return null;
  }
  const text = (await tooltip.innerText()).trim();
  await page.mouse.move(0, 0);
  await expect(tooltip).toBeHidden();
  return text;
}
