import { expect, type Locator, type Page } from "@playwright/test";

export async function tabTo(
  page: Page,
  target: Locator,
  { max = 40, backwards = false }: { max?: number; backwards?: boolean } = {}
): Promise<void> {
  await expect
    .poll(() => target.count(), { message: `${target} is in the page before Tab walks to it` })
    .toBeGreaterThan(0);
  const visited: string[] = [];
  for (let i = 0; i < max; i++) {
    if (await isFocused(target)) return;
    await page.keyboard.press(backwards ? "Shift+Tab" : "Tab");
    visited.push(await describeFocus(page));
  }
  if (await isFocused(target)) return;
  throw new Error(`Tab never reached ${target}. Visited:\n  ${visited.join("\n  ")}`);
}

export async function tabToEither(
  page: Page,
  target: Locator,
  { max = 40 }: { max?: number } = {}
): Promise<void> {
  try {
    await tabTo(page, target, { max });
  } catch {
    await tabTo(page, target, { max: max * 2, backwards: true });
  }
}

export async function pressUntilFocused(
  page: Page,
  key: string,
  target: Locator,
  { max = 20 }: { max?: number } = {}
): Promise<void> {
  const visited: string[] = [];
  for (let i = 0; i < max; i++) {
    if (await isFocused(target)) return;
    await page.keyboard.press(key);
    visited.push(await describeFocus(page));
  }
  if (await isFocused(target)) return;
  throw new Error(`${key} never reached ${target}. Visited:\n  ${visited.join("\n  ")}`);
}

export async function isFocusWithin(region: Locator): Promise<boolean> {
  return region.evaluate((el) => el.contains(document.activeElement)).catch(() => false);
}

export async function fieldCaret(target: Locator): Promise<{ start: number; end: number }> {
  return target.evaluate((el) => {
    const field = el as HTMLInputElement | HTMLTextAreaElement;
    return { start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0 };
  });
}

export async function expectRowFieldKeepsArrows(
  page: Page,
  field: Locator,
  value: string
): Promise<void> {
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(value);
  const end = value.length;

  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  expect(await fieldCaret(field)).toEqual({ start: end - 1, end: end - 1 });

  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  expect(await fieldCaret(field)).toEqual({ start: end - 3, end: end - 1 });

  await page.keyboard.press("ArrowUp");
  expect(await fieldCaret(field)).toEqual({ start: 0, end: 0 });
  await page.keyboard.press("Shift+ArrowDown");
  expect(await fieldCaret(field)).toEqual({ start: 0, end });
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+ArrowUp");
  expect(await fieldCaret(field)).toEqual({ start: 0, end });

  await expect(field).toBeFocused();
  await expect(field).toHaveValue(value);
}

export async function leaveFrame(
  page: Page,
  frameElement: Locator,
  { max = 20 }: { max?: number } = {}
): Promise<void> {
  const visited: string[] = [];
  for (let i = 0; i < max; i++) {
    if (!(await isFrameFocused(frameElement))) return;
    await page.keyboard.press("Shift+Tab");
    visited.push(await describeFocus(page));
  }
  if (!(await isFrameFocused(frameElement))) return;
  throw new Error(`Shift+Tab never left the Frame. Visited:\n  ${visited.join("\n  ")}`);
}

async function isFrameFocused(frameElement: Locator): Promise<boolean> {
  return frameElement.evaluate((el) => el === document.activeElement).catch(() => false);
}

export async function expectFocusWithin(region: Locator): Promise<void> {
  await expect.poll(() => isFocusWithin(region), { message: `focus within ${region}` }).toBe(true);
}

async function isFocused(target: Locator): Promise<boolean> {
  const count = await target.count();
  if (count === 0) return false;
  if (count > 1) {
    throw new Error(
      `${target} matches ${count} elements: the keyboard helper cannot tell which one should hold focus. Narrow the locator.`
    );
  }
  return target.evaluate((el) => el === document.activeElement);
}

export async function describeFocus(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "<body>";
    const name =
      el.getAttribute("aria-label") ??
      (el as HTMLInputElement).placeholder ??
      el.textContent?.trim().slice(0, 40) ??
      "";
    const role = el.getAttribute("role");
    return `${el.tagName.toLowerCase()}${role ? `[role=${role}]` : ""} "${name}"`;
  });
}

export async function expectTabContained(page: Page, dialog: Locator): Promise<void> {
  const focusables = await dialog
    .locator(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    )
    .count();
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < focusables + 1; i++) {
      await page.keyboard.press(key);
      await expect(dialog.locator(":focus")).toHaveCount(1);
    }
  }
}

export async function selectedText(page: Page): Promise<string> {
  return page.evaluate(() => document.getSelection()?.toString() ?? "");
}

export async function expectCaretWithin(target: Locator): Promise<void> {
  await expect
    .poll(
      async () => {
        if ((await target.count()) === 0) return false;
        return target.evaluate((el) => {
          const selection = document.getSelection();
          if (selection === null || selection.rangeCount === 0) return false;
          const node = selection.anchorNode;
          return node !== null && el.contains(node);
        });
      },
      { message: `the caret sits inside ${target}` }
    )
    .toBe(true);
}

export async function caretText(page: Page): Promise<string> {
  return page.evaluate(() => {
    function nextTextBox(node: Node): Text | null {
      const doc = node.ownerDocument;
      if (doc === null) return null;
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      walker.currentNode = node;
      const next = walker.nextNode();
      return next instanceof Text ? next : null;
    }

    const selection = document.getSelection();
    if (selection === null || selection.rangeCount === 0) return "";
    if (!selection.isCollapsed) return selection.toString();
    const node = selection.anchorNode;
    if (node === null) return "";
    if (node.nodeType === Node.TEXT_NODE) {
      const data = (node as Text).data;
      if (selection.anchorOffset >= data.length) return nextTextBox(node)?.data ?? "";
      return data.slice(selection.anchorOffset);
    }
    const text = Array.from(node.childNodes)
      .slice(selection.anchorOffset)
      .map((child) => child.textContent ?? "")
      .join("");
    return text !== "" ? text : (nextTextBox(node)?.data ?? "");
  });
}
