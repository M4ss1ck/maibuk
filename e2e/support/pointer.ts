import { expect, type Locator, type Page } from "@playwright/test";

export type StagePoint = readonly [number, number];

export interface ScreenBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const coverStage = (page: Page): Locator =>
  page.getByRole("application", { name: "Cover", exact: true });

const pageRect = (page: Page): Locator =>
  coverStage(page).locator('[data-testid="cover-page"], [data-testid="cover-page-border"]').first();

async function boxOf(target: Locator): Promise<ScreenBox> {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  if (box === null) throw new Error("the element has no box on screen");
  return box;
}

export async function stagePoint(page: Page, at: StagePoint): Promise<[number, number]> {
  const box = await boxOf(pageRect(page));
  return [box.x + box.width * at[0], box.y + box.height * at[1]];
}

export async function pageBox(page: Page): Promise<ScreenBox> {
  return boxOf(pageRect(page));
}

export async function clickStage(page: Page, at: StagePoint): Promise<void> {
  const [x, y] = await stagePoint(page, at);
  await page.mouse.click(x, y);
}

export async function dblclickStage(page: Page, at: StagePoint): Promise<void> {
  const [x, y] = await stagePoint(page, at);
  await page.mouse.dblclick(x, y);
}

export async function clickBox(page: Page, box: ScreenBox): Promise<void> {
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

export async function rightClickBox(page: Page, box: ScreenBox): Promise<void> {
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
}

export async function dblclickBox(page: Page, box: ScreenBox): Promise<void> {
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
}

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
  if (options.alt === true) await page.keyboard.down("Alt");
  await page.mouse.move(x + dx, y + dy, { steps: 16 });
  if (during !== undefined) await during();
  await page.mouse.up();
  if (options.alt === true) await page.keyboard.up("Alt");
}

export const coverHandle = (page: Page, name: string): Locator =>
  coverStage(page).getByTestId(`cover-handle-${name}`);

export async function dragHandle(page: Page, name: string, dx: number, dy: number): Promise<void> {
  await dragBoxBy(page, await boxOf(coverHandle(page, name)), dx, dy);
}

export async function selectionBox(page: Page): Promise<ScreenBox> {
  return boxOf(coverStage(page).getByTestId("cover-selection").first());
}

export async function pictureBox(page: Page): Promise<ScreenBox> {
  return boxOf(coverStage(page).locator("[data-layer-id] image").last());
}

export async function labelInkBox(page: Page, text: string): Promise<ScreenBox> {
  const drawn = coverStage(page).locator("[data-layer-id] text").filter({ hasText: text }).first();
  const box = await boxOf(drawn);
  const ink = await drawn.evaluate((node) => {
    const element = node as SVGTextElement;
    const context = document.createElement("canvas").getContext("2d");
    const matrix = element.getScreenCTM();
    if (context === null || matrix === null) throw new Error("the Label cannot be measured");
    const style = getComputedStyle(element);
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const metrics = context.measureText(element.textContent ?? "");
    const baseline = element.getStartPositionOfChar(0).y;
    const top = matrix.f + matrix.d * (baseline - metrics.actualBoundingBoxAscent);
    const bottom = matrix.f + matrix.d * (baseline + metrics.actualBoundingBoxDescent);
    return { top, height: bottom - top };
  });
  return { x: box.x, y: ink.top, width: box.width, height: ink.height };
}

export async function pageFill(page: Page): Promise<string> {
  return pageRect(page).evaluate((node) => getComputedStyle(node).fill);
}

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

export async function dragColumnResizeHandle(
  page: Page,
  header: Locator,
  dx: number,
  during?: () => Promise<void>
): Promise<void> {
  await header.hover();
  const handle = header.locator("[data-resize-handle]");
  await dragBoxBy(page, await boxOf(handle), dx, 0, during);
}

export async function columnHeaderWidth(header: Locator): Promise<number> {
  return (await boxOf(header)).width;
}

export async function rightClick(
  page: Page,
  target: Locator,
  at: { x: number; y: number } = { x: 0.5, y: 0.5 }
): Promise<void> {
  const box = await boxOf(target);
  await page.mouse.click(box.x + box.width * at.x, box.y + box.height * at.y, { button: "right" });
}

export async function dragOnto(page: Page, source: Locator, target: Locator): Promise<void> {
  const from = await boxOf(source);
  const to = await boxOf(target);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.move(to.x + to.width / 2, to.y + 4, { steps: 4 });
  await page.mouse.up();
}

export async function ctrlWheelNotches(page: Page, target: Locator, count: number): Promise<void> {
  const box = await target.boundingBox();
  if (box === null) throw new Error("the wheel target has no box on screen");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down("Control");
  try {
    for (let index = 0; index < count; index += 1) {
      await page.mouse.wheel(0, 100);
    }
  } finally {
    await page.keyboard.up("Control");
  }
}
