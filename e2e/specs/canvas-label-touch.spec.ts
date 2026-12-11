import type { Locator, Page } from "@playwright/test";
import { capture } from "../support/capture";
import { expect, test } from "../support/test";
import { touchDrag } from "../support/touch";

test.use({ library: "canvasWithNodes" });

const labels = (page: Page) => page.locator(".react-flow__node-label");
const labelTool = (page: Page) => page.getByRole("button", { name: "Label", exact: true });
const labelText = (page: Page) => page.getByRole("textbox", { name: "Label text" });

async function styledNumber(target: Locator, property: string): Promise<number> {
  const style = (await target.getAttribute("style")) ?? "";
  const match = new RegExp(`${property}:\\s*([\\d.]+)px`).exec(style);
  if (!match) throw new Error(`${property} missing from ${style}`);
  return Number(match[1]);
}

test.describe("phone Canvas Label transforms @touch @wf:canvas-label", () => {
  test("the rotate, side, corner and bend handles turn, fix the width, grow the font and bend by touch @touch", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await page.getByRole("grid", { name: "Canvases" }).getByRole("row", { name: /Map/ }).tap();
    await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
    await expect(labels(page)).toHaveCount(0);

    await labelTool(page).tap();
    await expect(labelTool(page)).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("canvas-placement-overlay").tap({ position: { x: 60, y: 220 } });
    await expect(labelText(page)).toBeFocused();
    await page.keyboard.type("Buoy");
    await page.locator(".react-flow__pane").tap({ position: { x: 8, y: 8 } });
    await expect(labelText(page)).toHaveCount(0);
    const label = labels(page).filter({ hasText: "Buoy" });
    await expect(label).toHaveCount(1);

    await label.tap();
    const drawn = label.locator(":scope > div").first();
    const styledText = label.getByText("Buoy", { exact: true }).locator("xpath=..");

    await capture(page, "canvas-label-selected-phone");
    const startWidth = await styledNumber(drawn, "width");
    const startSize = await styledNumber(styledText, "font-size");
    await touchDrag(page, label.getByTestId("label-handle-e"), { x: 60, y: 0 });
    await expect.poll(async () => styledNumber(drawn, "width")).toBeGreaterThan(startWidth);
    await expect(page.getByRole("button", { name: "Auto width" })).toBeVisible();

    await touchDrag(page, label.getByTestId("label-handle-se"), { x: 16, y: 16 });
    await expect.poll(async () => styledNumber(styledText, "font-size")).toBeGreaterThan(startSize);

    await touchDrag(page, label.getByTestId("label-handle-bend"), { x: 0, y: -30 });
    await expect(label.locator("textPath")).toHaveCount(1);

    await expect(label.getByTestId("label-handle-rotate")).toBeVisible();
    await touchDrag(page, label.getByTestId("label-handle-rotate"), { x: 60, y: 0 });
    await expect(drawn).toHaveAttribute("style", /rotate\((?!0deg)[-\d.]+deg\)/);
    await capture(page, "canvas-label-handles-phone");
  });
});
