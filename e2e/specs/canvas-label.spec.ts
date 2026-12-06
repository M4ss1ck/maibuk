// Canvas Label (@wf:canvas-label): the Label tool, keyboard placement and text
// entry, reopening with F2, the style card, and the phone tap path. Runs on the
// seeded `canvasWithNodes` Library. Pointer gestures the keyboard cannot make
// (a double click on the empty Canvas) stay with the Vitest Canvas page suite.

import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "canvasWithNodes" });

const labels = (page: Page) => page.locator(".react-flow__node-label");
const labelTool = (page: Page) => page.getByRole("button", { name: "Label", exact: true });
const labelText = (page: Page) => page.getByRole("textbox", { name: "Label text" });

/** Opens the Map Canvas from the gallery the way an author would: Tab, arrows, Enter. */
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
  await expect(labels(page)).toHaveCount(0);
}

/** Arms Label with a keyboard activation, which leaves the button focused. */
async function armLabel(page: Page) {
  await tabTo(page, page.getByRole("button", { name: "Select", exact: true }), { max: 60 });
  // The tool column is a roving-focus toolbar, so arrows reach Label from Select.
  await pressUntilFocused(page, "ArrowDown", labelTool(page), { max: 12 });
  await expect(labelTool(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(labelTool(page)).toHaveAttribute("aria-pressed", "true");
}

/** Arms Label, places it at the view center, writes text and commits with Escape. */
async function placeLabel(page: Page, text: string) {
  await armLabel(page);
  await page.keyboard.press("Enter");
  await expect(labelText(page)).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  const label = labels(page).filter({ hasText: text });
  await expect(label).toHaveCount(1);
  return label;
}

test.describe("Canvas Label @wf:canvas-label @sc:canvas.addLabel @sc:canvas.placeArmedTool", () => {
  test("the Label tool arms, Enter places at the view center, and typed lines survive a reload", async ({
    page,
  }) => {
    await openMap(page);
    await armLabel(page);
    await page.keyboard.press("Enter");
    await expect(labelText(page)).toBeFocused();

    await page.keyboard.type("Gulf");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Coast");
    await expect(labelText(page)).toHaveValue("Gulf\nCoast");
    await capture(page, "canvas-label-writing");
    await page.keyboard.press("Escape");

    const label = labels(page).filter({ hasText: "Gulf" });
    await expect(label).toHaveCount(1);
    await expect(label).toContainText("Gulf");
    await expect(label).toContainText("Coast");

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
    await expect(labels(page)).toHaveCount(1);
    await expect(labels(page).first()).toContainText("Gulf");
    await expect(labels(page).first()).toContainText("Coast");
  });

  test("Escape with no text removes the empty Label and stores nothing", async ({ page }) => {
    await openMap(page);
    await armLabel(page);
    await page.keyboard.press("Enter");
    await expect(labelText(page)).toBeFocused();
    await expect(labels(page)).toHaveCount(1);

    await page.keyboard.press("Escape");
    await expect(labels(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  test("F2 on the focused Label reopens it with its text, and Escape keeps more typing", async ({
    page,
  }) => {
    await openMap(page);
    const label = await placeLabel(page, "Harbor");
    // Escape commits the text and leaves focus on the React Flow node wrapper.
    await expect(label).toBeFocused();
    await expect(labelText(page)).toHaveCount(0);

    await page.keyboard.press("F2");
    await expect(labelText(page)).toBeFocused();
    await expect(labelText(page)).toHaveValue("Harbor");
    await page.keyboard.type(" view");
    await page.keyboard.press("Escape");

    await expect(labels(page)).toHaveCount(1);
    await expect(label).toContainText("Harbor view");
  });

  test("the Label card sets size, Bold and Center, and one undo reverts only the size", async ({
    page,
  }) => {
    await openMap(page);
    const label = await placeLabel(page, "Beacon");
    await tabTo(page, label, { max: 60 });
    await page.keyboard.press(" ");

    const heading = page.getByRole("heading", { name: "Label", exact: true });
    await expect(heading).toBeVisible();

    const weight = page.getByRole("radiogroup", { name: "Weight" });
    await tabTo(page, weight.getByRole("radio", { name: "Normal" }), { max: 60 });
    await page.keyboard.press("ArrowRight");
    await expect(weight.getByRole("radio", { name: "Bold" })).toBeChecked();

    const alignment = page.getByRole("radiogroup", { name: "Alignment" });
    await tabTo(page, alignment.getByRole("radio", { name: "Left" }), { max: 20 });
    await page.keyboard.press("ArrowRight");
    await expect(alignment.getByRole("radio", { name: "Center" })).toBeChecked();

    // Size is committed last, so one undo reverts it and leaves the other two.
    const size = page.getByRole("spinbutton", { name: "Size" });
    await tabTo(page, size, { max: 20, backwards: true });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("48");
    await page.keyboard.press("Enter");

    const drawn = label.getByText("Beacon", { exact: true });
    await expect(drawn).toHaveCSS("font-size", "48px");
    await expect(drawn).toHaveCSS("font-weight", "700");
    await expect(drawn).toHaveCSS("text-align", "center");
    await capture(page, "canvas-label-card");

    // Escape closes the card so the undo key reaches the Canvas, not the field.
    await page.keyboard.press("Escape");
    await expect(heading).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(drawn).toHaveCSS("font-size", "32px");
    await expect(drawn).toHaveCSS("font-weight", "700");
    await expect(drawn).toHaveCSS("text-align", "center");
  });

  test("a locked Label's card disables every control and offers no Delete", async ({ page }) => {
    await openMap(page);
    const label = await placeLabel(page, "Harbor");
    await tabTo(page, label, { max: 60 });
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Node actions" });
    const lockItem = menu.getByRole("menuitem", { name: "Lock", exact: true });
    await pressUntilFocused(page, "ArrowDown", lockItem, { max: 8 });
    await page.keyboard.press("Enter");
    await expect(menu).toHaveCount(0);

    await tabTo(page, label, { max: 60 });
    if (!(await label.getAttribute("class"))?.includes("selected")) {
      await page.keyboard.press(" ");
    }
    await expect(page.getByRole("heading", { name: "Label", exact: true })).toBeVisible();
    await expect(page.getByRole("spinbutton", { name: "Size" })).toBeDisabled();
    await expect(page.getByRole("spinbutton", { name: "Bend" })).toBeDisabled();
    await expect(page.getByRole("radio", { name: "Bold" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
    await capture(page, "canvas-label-card-locked");
  });

  test("the Label card bends a one-line Label, and one undo straightens it", async ({ page }) => {
    await openMap(page);
    const label = await placeLabel(page, "Beacon");
    await tabTo(page, label, { max: 60 });
    await page.keyboard.press(" ");

    const heading = page.getByRole("heading", { name: "Label", exact: true });
    await expect(heading).toBeVisible();

    const bend = page.getByRole("spinbutton", { name: "Bend" });
    await tabTo(page, bend, { max: 60 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("20");
    await page.keyboard.press("Enter");

    const arc = label.locator("textPath");
    await expect(arc).toHaveCount(1);
    await expect(arc).toHaveText("Beacon");
    await capture(page, "canvas-label-bend");

    // Escape closes the card so the undo key reaches the Canvas, not the field.
    await page.keyboard.press("Escape");
    await expect(heading).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(arc).toHaveCount(0);
    await expect(label.getByText("Beacon", { exact: true })).toBeVisible();
  });
});

test.describe("Canvas Label turn and scale @wf:canvas-label @sc:canvasNode.labelTurnClockwise @sc:canvasNode.labelTurnCounterClockwise @sc:canvasNode.labelTurnClockwiseFine @sc:canvasNode.labelTurnCounterClockwiseFine @sc:canvasNode.labelLarger @sc:canvasNode.labelSmaller", () => {
  test("a focused Label turns by 15 and 1 degrees, scales with ] and [, and one undo reverts only the last scale", async ({
    page,
  }) => {
    await openMap(page);
    const label = await placeLabel(page, "Compass");
    // Escape committed the text and left focus on the node, so keys reach its Commands.
    await expect(label).toBeFocused();
    const drawn = label.locator(":scope > div").first();
    const styledText = label.getByText("Compass", { exact: true }).locator("xpath=..");

    const fontSize = async () => {
      const style = (await styledText.getAttribute("style")) ?? "";
      const match = /font-size:\s*([\d.]+)px/.exec(style);
      if (!match) throw new Error(`Label text has no font size: ${style}`);
      return Number(match[1]);
    };
    const startSize = await fontSize();

    await page.keyboard.press(".");
    await expect(drawn).toHaveAttribute("style", /rotate\(15deg\)/);
    await capture(page, "canvas-label-turned", { around: [label] });
    await page.keyboard.press("Shift+.");
    await expect(drawn).toHaveAttribute("style", /rotate\(16deg\)/);
    await page.keyboard.press(",");
    await page.keyboard.press(",");
    await expect(drawn).toHaveAttribute("style", /rotate\(346deg\)/);
    await page.keyboard.press("Shift+,");
    await expect(drawn).toHaveAttribute("style", /rotate\(345deg\)/);

    await page.keyboard.press("]");
    await expect.poll(fontSize).toBeCloseTo(startSize * 1.1);
    await page.keyboard.press("[");
    await expect.poll(fontSize).toBeCloseTo(startSize);

    // Scaling was the last step, so one undo restores it and keeps the turn.
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(fontSize).toBeCloseTo(startSize * 1.1);
    await expect(drawn).toHaveAttribute("style", /rotate\(345deg\)/);
  });
});

test.describe("phone Label placement @touch @wf:canvas-label @sc:canvas.addLabel @sc:canvas.placeArmedTool", () => {
  test("a tap arms Label, a tap on the pane places it, and typing survives a tap elsewhere @touch", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await page.getByRole("grid", { name: "Canvases" }).getByRole("row", { name: /Map/ }).tap();
    await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
    await expect(labels(page)).toHaveCount(0);

    await labelTool(page).tap();
    await expect(labelTool(page)).toHaveAttribute("aria-pressed", "true");
    // The placement overlay covers the pane only while a tool is armed.
    await page.getByTestId("canvas-placement-overlay").tap();
    await expect(labelText(page)).toBeFocused();

    await page.keyboard.type("Sign");
    // A finger taps the Canvas away from the new Label, blurring its editor.
    await page.locator(".react-flow__pane").tap({ position: { x: 8, y: 8 } });
    await expect(labelText(page)).toHaveCount(0);
    await expect(labels(page)).toHaveCount(1);
    await expect(labels(page).filter({ hasText: "Sign" })).toHaveCount(1);
  });
});
