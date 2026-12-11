import type { Locator, Page } from "@playwright/test";
import { expect } from "./test";

export function paletteDialog(page: Page, name = "Command palette"): Locator {
  return page.getByRole("dialog", { name });
}

export async function selectPaletteCommand(
  page: Page,
  dialog: Locator,
  label: string,
  options: { timeout?: number } = {}
): Promise<Locator> {
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(`>${label}`);
  const option = dialog.getByRole("option", { name: label, exact: true });
  await expect(option).toBeVisible({ timeout: options.timeout });
  await expectActiveOption(dialog, option);
  return option;
}

export async function expectActiveOption(dialog: Locator, option: Locator): Promise<void> {
  const id = await option.getAttribute("id");
  expect(id, "the option has no id to be the active descendant").toBeTruthy();
  await expect(dialog.getByRole("searchbox")).toHaveAttribute("aria-activedescendant", id!);
}

export async function arrowToOption(page: Page, dialog: Locator, option: Locator): Promise<void> {
  const key = await option.getAttribute("data-key");
  expect(key, "the option has no data-key to arrow to").toBeTruthy();
  await arrowToKey(page, dialog, key!);
}

export async function arrowToKey(
  page: Page,
  dialog: Locator,
  key: string,
  { max = 30 } = {}
): Promise<void> {
  const searchbox = dialog.getByRole("searchbox");
  let arrow: "ArrowDown" | "ArrowUp" = "ArrowDown";
  let previous: string | null = null;
  let unmoved = 0;
  let presses = 0;
  let hit = false;
  await expect
    .poll(
      async () => {
        const active = await searchbox.getAttribute("aria-activedescendant");
        const keys = await dialog
          .getByRole("option")
          .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-key")));
        const activeKey = active ? (keyOfOptionId(active, keys) ?? null) : null;
        if (activeKey === key) {
          if (hit) return key;
          hit = true;
          return "settling";
        }
        hit = false;
        if (presses >= max) return activeKey;
        const target = keys.indexOf(key);
        if (!active) {
          arrow = "ArrowDown";
        } else if (activeKey !== null && target >= 0) {
          arrow = keys.indexOf(activeKey) < target ? "ArrowDown" : "ArrowUp";
        } else {
          unmoved = active === previous ? unmoved + 1 : 0;
          if (unmoved >= 2) {
            arrow = arrow === "ArrowDown" ? "ArrowUp" : "ArrowDown";
            unmoved = 0;
          }
        }
        previous = active;
        presses++;
        await page.keyboard.press(arrow);
        return activeKey;
      },
      { message: `arrow to the ${key} row`, intervals: [250], timeout: max * 400 }
    )
    .toBe(key);
}

function keyOfOptionId(active: string, keys: readonly (string | null)[]): string | undefined {
  return keys.find((key): key is string => key !== null && active.endsWith(`-option-${key}`));
}

export async function openPalette(page: Page, dialogName?: string): Promise<Locator> {
  await page.keyboard.press("F1");
  const dialog = paletteDialog(page, dialogName);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("searchbox")).toBeFocused();
  return dialog;
}

export async function runPaletteCommand(
  page: Page,
  label: string,
  options: { dialogName?: string } = {}
): Promise<void> {
  const dialog = await openPalette(page, options.dialogName);
  await selectPaletteCommand(page, dialog, label);
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
}
