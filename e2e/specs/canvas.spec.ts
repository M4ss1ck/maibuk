import type { Locator, Page } from "@playwright/test";
import {
  expectFocusWithin,
  expectTabContained,
  isFocusWithin,
  pressUntilFocused,
  tabTo,
  tabToEither,
} from "../support/keyboard";
import { capture } from "../support/capture";
import { writeClipboard } from "../support/clipboard";
import { dropFiles } from "../support/file-drop";
import { hitAtOwnCenter } from "../support/layout";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";
import {
  clickWidgetButton,
  clickWidgetInput,
  dragWidgetFrame,
  rightClickWidgetFrame,
  dragWidgetStrip,
  dragWidgetStripAhead,
  installWidgetInput,
  panCanvas,
  probeWidgetIsolation,
  setWidgetStorageItem,
  wheelWidgetFrame,
  widgetDragStripOpacity,
  widgetInputClicks,
  widgetInputValue,
  widgetStorageItem,
} from "../support/widget-frame";

test.use({ library: "canvasWithNodes" });

const flowNode = (page: Page, id: string) => page.getByTestId(`rf__node-${id}`);
const nodeBody = (page: Page, id: string) => flowNode(page, id).locator(":scope > div").first();
const textBoxs = (page: Page) => page.locator(".react-flow__node-text");
const references = (page: Page) => page.locator(".react-flow__node-reference");
const imageNodes = (page: Page) => page.locator(".react-flow__node-image");

async function expectCanvasReady(page: Page) {
  await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
  await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
}

async function openCanvas(page: Page, name: RegExp, { ready = true } = {}) {
  await page.goto("/canvas");
  const grid = page.getByRole("grid", { name: "Canvases" });
  const row = grid.getByRole("row", { name });
  await expect(row).toBeVisible();
  await tabTo(page, grid.getByRole("row").first(), { max: 40 });
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowRight", row, { max: 12 });
  await page.keyboard.press("Enter");
  if (ready) await expectCanvasReady(page);
  else await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
}

const openMap = (page: Page) => openCanvas(page, /Map/);

async function captureTallCard(page: Page, name: string, card: Locator) {
  const viewport = page.viewportSize();
  if (viewport) await page.setViewportSize({ width: viewport.width, height: 1200 });
  await capture(page, name, { around: [card] });
  if (viewport) await page.setViewportSize(viewport);
}

async function selectNode(page: Page, node: Locator) {
  await tabTo(page, node, { max: 60 });
  await page.keyboard.press(" ");
}

async function selectEdge(page: Page, name: string | RegExp) {
  const edge = page.getByRole("group", { name });
  await expect(edge).toBeVisible();
  await tabTo(page, edge, { max: 60 });
  let focusedReads = 0;
  const countFocusedReads = async () => {
    focusedReads = (await isFocusWithin(edge)) ? focusedReads + 1 : 0;
    return focusedReads;
  };
  await expect
    .poll(countFocusedReads, { message: `${edge} stays focused` })
    .toBeGreaterThanOrEqual(3);
  await page.keyboard.press(" ");
  return edge;
}

test.describe("tools @wf:canvas-tools @sc:canvas.toolSelect @sc:canvas.toolPen @sc:canvas.toolEraser", () => {
  test("V, P, and E switch the active tool @palette-entry", async ({ page }) => {
    await openMap(page);
    const select = page.getByRole("button", { name: "Select", exact: true });
    const pen = page.getByRole("button", { name: "Pen", exact: true });
    const eraser = page.getByRole("button", { name: "Eraser", exact: true });
    await expect(select).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("p");
    await expect(pen).toHaveAttribute("aria-pressed", "true");
    await expect(select).toHaveAttribute("aria-pressed", "false");

    await page.keyboard.press("e");
    await expect(eraser).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("v");
    await expect(select).toHaveAttribute("aria-pressed", "true");

    await capture(page, "palette-entry-canvas-tools");
  });

  test("the tool panel moves focus with the arrow keys", async ({ page }) => {
    await openMap(page);
    const select = page.getByRole("button", { name: "Select", exact: true });
    await tabTo(page, select, { max: 60 });
    await expect(select).toBeFocused();

    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("button", { name: "Pen", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(select).toBeFocused();
  });

  test("the pen color picker accepts a precise keyboard choice", async ({ page }) => {
    await openMap(page);
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.keyboard.press("p");
    await expect(page.getByRole("button", { name: "Pen", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const color = page.getByRole("button", { name: "Pen color" });
    await tabTo(page, color, { max: 60 });
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Pen color" });
    await expectFocusWithin(picker);
    await expectTabContained(page, picker);
    const hex = picker.getByRole("textbox", { name: "Hex color" });
    await tabTo(page, hex, { max: 25 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("#123456");
    await page.keyboard.press("Enter");
    await expect(color.locator("span")).toHaveAttribute("style", /18, 52, 86|#123456/i);
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(color).toBeFocused();
  });
});

test.describe("adding nodes @wf:canvas-tools @sc:canvas.addTextNode @sc:canvas.addReference @sc:canvas.placeArmedTool", () => {
  test("T arms a Text Box and Enter places it, whose editor takes the keys, so letters type text", async ({
    page,
  }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);

    await page.keyboard.press("t");
    await capture(page, "canvas-text-tool-armed");
    await expect(textBoxs(page)).toHaveCount(2);
    await page.keyboard.press("Enter");
    await expect(textBoxs(page)).toHaveCount(3);

    const editor = page.locator(".react-flow__node-text .ProseMirror");
    await expect(editor).toBeFocused();
    await capture(page, "canvas-new-text-box");
    await page.keyboard.type("pen");
    await expect(editor).toContainText("pen");
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.keyboard.press("Escape");
  });

  test("N arms a Canvas Reference, Enter opens the picker, and choosing a Note adds it", async ({
    page,
  }) => {
    await openMap(page);
    await expect(references(page)).toHaveCount(2);

    await page.keyboard.press("n");
    await expect(references(page)).toHaveCount(2);
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByPlaceholder("Search…")).toBeFocused();
    await expect(dialog.getByRole("tab", { name: "Notes" })).toHaveAttribute(
      "aria-selected",
      "true"
    );

    await page.keyboard.type("Keeper");
    const option = dialog.getByRole("option", { name: "Keeper's Log" });
    await expect(option).toHaveCount(1);
    await tabTo(page, option, { max: 5 });
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expect(references(page)).toHaveCount(3);
  });

  test("Enter places an armed Text Box at the view's center, and a second one steps 24px away from a taken spot @sc:canvas.placeArmedTool", async ({
    page,
  }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);

    await page.keyboard.press("t");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Lumen");
    await page.keyboard.press("Escape");
    await expect(textBoxs(page)).toHaveCount(3);

    await page.keyboard.press("t");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Quill");
    await page.keyboard.press("Escape");
    await expect(textBoxs(page)).toHaveCount(4);

    const surface = await page.getByRole("main").boundingBox();
    const first = await textBoxs(page).filter({ hasText: "Lumen" }).boundingBox();
    const second = await textBoxs(page).filter({ hasText: "Quill" }).boundingBox();
    if (!surface || !first || !second) throw new Error("placed Text Boxes are not visible");

    expect(Math.abs(first.x - (surface.x + surface.width / 2))).toBeLessThanOrEqual(3);
    expect(Math.abs(first.y - (surface.y + surface.height / 2))).toBeLessThanOrEqual(3);

    const viewport = (await page.locator(".react-flow__viewport").getAttribute("style")) ?? "";
    const zoom = Number(/scale\(([\d.]+)\)/.exec(viewport)?.[1] ?? "NaN");
    expect(Number.isFinite(zoom)).toBe(true);
    expect(Math.abs(second.x - first.x - 24 * zoom)).toBeLessThanOrEqual(3);
    expect(Math.abs(second.y - first.y - 24 * zoom)).toBeLessThanOrEqual(3);
  });

  test("Escape cancels an armed Text Box: the tool returns to Select and Enter places nothing @sc:canvas.clearSelection", async ({
    page,
  }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    const select = page.getByRole("button", { name: "Select", exact: true });
    const addText = page.getByRole("button", { name: "Add text box", exact: true });

    await page.keyboard.press("t");
    await expect(addText).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(select).toHaveAttribute("aria-pressed", "true");
    await expect(addText).toHaveAttribute("aria-pressed", "false");

    await page.keyboard.press("Enter");
    await expect(textBoxs(page)).toHaveCount(2);
  });

  test("L while a Text Box is armed returns the tool to Select and places nothing @sc:canvas.lock", async ({
    page,
  }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    await page.keyboard.press("t");
    await page.keyboard.press("l");
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.keyboard.press("Enter");
    await expect(textBoxs(page)).toHaveCount(2);
  });

  test("an armed Text Box left empty removes itself, and Control+z does not bring it back @sc:common.undo", async ({
    page,
  }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);

    await page.keyboard.press("t");
    await page.keyboard.press("Enter");
    await expect(textBoxs(page)).toHaveCount(3);
    await page.keyboard.press("Escape");
    await expect(textBoxs(page)).toHaveCount(2);

    await page.keyboard.press("ControlOrMeta+z");
    await expect(textBoxs(page)).toHaveCount(2);
  });
});

test.describe("Canvas Image @wf:canvas-image @sc:canvas.addImage @sc:canvas.placeArmedTool", () => {
  const IMAGE_PNG =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAAaUlEQVR42u3QMQ0AAAgDsHnBDZJQjwNujiZV0FQPhygQJEiQIEGCBAlCkCBBggQJEiQIQYIECRIkSJAgBAkSJEiQIEGCBCFIkCBBggQJEoQgQYIECRIkSBCCBAkSJEiQIEGCECRIkKB/FvlmqTxsqxNeAAAAAElFTkSuQmCC";

  async function insertImage(page: Page, alt: string) {
    await page.keyboard.press("i");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add image" });
    await expect(dialog).toBeVisible();

    await tabTo(page, dialog.getByRole("textbox", { name: "Image URL" }), { max: 10 });
    await page.keyboard.type(IMAGE_PNG);
    await tabTo(page, dialog.getByRole("textbox", { name: "Alt Text (optional)" }), { max: 5 });
    await page.keyboard.type(alt);

    await tabTo(page, dialog.getByRole("button", { name: "Insert", exact: true }), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
  }

  test("I arms Image, Enter opens the dialog, and a pasted image URL is embedded with its alt text", async ({
    page,
  }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    await expect(imageNodes(page)).toHaveCount(0);
    await capture(page, "canvas-image-toolbar");

    await page.keyboard.press("i");
    await expect(page.getByRole("button", { name: "Add image", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Add image" });
    await expect(dialog).toBeVisible();
    await tabTo(page, dialog.getByRole("textbox", { name: "Image URL" }), { max: 10 });
    await page.keyboard.type(IMAGE_PNG);
    await tabTo(page, dialog.getByRole("textbox", { name: "Alt Text (optional)" }), { max: 5 });
    await page.keyboard.type("A lighthouse");
    await tabTo(page, dialog.getByRole("button", { name: "Insert", exact: true }), { max: 10 });
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expect(imageNodes(page)).toHaveCount(1);
    const picture = page.getByRole("img", { name: "A lighthouse" });
    await expect(picture).toBeVisible();
    await expect(picture).toHaveAttribute("src", /^data:image\//);
    await capture(page, "canvas-image-placed");

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("img", { name: "A lighthouse" })).toHaveAttribute(
      "src",
      /^data:image\//
    );
  });

  test("Escape in the image dialog places nothing @sc:canvas.clearSelection", async ({ page }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    await page.keyboard.press("i");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add image" });
    await expect(dialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(imageNodes(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  test("= and - resize a focused Canvas Image, and its menu edits the alt text @sc:canvasNode.imageLarger @sc:canvasNode.imageSmaller @sc:canvasNode.editAltText @sc:canvasNode.replaceImage", async ({
    page,
  }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    await insertImage(page, "A lighthouse");

    const node = imageNodes(page);
    await expect(node).toHaveCount(1);
    await tabTo(page, node, { max: 60 });
    await expect(node).toBeFocused();

    const width = async () => (await node.boundingBox())?.width ?? 0;
    const placed = await width();
    await page.keyboard.press("=");
    await expect.poll(width).toBeGreaterThan(placed);
    const larger = await width();
    await page.keyboard.press("-");
    await expect.poll(width).toBeLessThan(larger);

    await tabTo(page, node, { max: 60 });
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Node actions" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Replace image" })).toBeVisible();

    const editAltText = menu.getByRole("menuitem", { name: "Edit alt text" });
    await pressUntilFocused(page, "ArrowDown", editAltText, { max: 8 });
    await page.keyboard.press("Enter");

    const altDialog = page.getByRole("dialog", { name: "Edit alt text" });
    await expect(altDialog).toBeVisible();
    const altField = altDialog.getByRole("textbox", { name: "Alt text" });
    await expect(altField).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("The harbour lamp");
    await page.keyboard.press("Enter");

    await expect(altDialog).toBeHidden();
    await expect(page.getByRole("img", { name: "The harbour lamp" })).toBeVisible();
    await expect(page.getByRole("img", { name: "A lighthouse" })).toHaveCount(0);
  });
});

const widgetNodes = (page: Page) => page.locator(".react-flow__node-widget");

type WidgetNoticeExpectation = "dismiss" | "keep" | "absent";

async function handleWidgetNotice(page: Page, expectation: WidgetNoticeExpectation) {
  const notice = page.getByRole("dialog", { name: "Widgets run code" });
  if (expectation === "absent") {
    await expect(widgetNodes(page)).toHaveCount(1);
    await expect(notice).toBeHidden();
    return notice;
  }
  await expect(notice).toBeVisible();
  if (expectation === "keep") return notice;
  const ok = notice.getByRole("button", { name: "OK", exact: true });
  await tabTo(page, ok, { max: 15 });
  await page.keyboard.press("Enter");
  await expect(notice).toBeHidden();
  await expect(widgetNodes(page)).toHaveCount(1);
  return notice;
}

async function canvasToolbarStepKey(page: Page) {
  const orientation = await page
    .getByRole("toolbar", { name: "Tools" })
    .getAttribute("aria-orientation");
  return orientation === "horizontal" ? "ArrowRight" : "ArrowDown";
}

async function placeWidget(
  page: Page,
  {
    expectNotice = "dismiss",
    template = "Blank",
  }: { expectNotice?: WidgetNoticeExpectation; template?: string } = {}
) {
  await openMap(page);
  await expect(textBoxs(page)).toHaveCount(2);
  const addWidget = page.getByRole("button", { name: "Insert widget", exact: true });
  const selectTool = page.getByRole("button", { name: "Select", exact: true });
  await tabTo(page, selectTool, { max: 30 });
  await pressUntilFocused(page, await canvasToolbarStepKey(page), addWidget, { max: 12 });
  await expect(addWidget).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(addWidget).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");

  const picker = page.getByRole("dialog", { name: "Insert widget" });
  await expect(picker).toBeVisible();
  if (template === "Calculator") await capture(page, "canvas-widget-picker");
  const choice = picker.getByRole("button", { name: template, exact: true });
  await tabTo(page, choice, { max: 15 });
  await expect(choice).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(picker).toBeHidden();

  const notice = await handleWidgetNotice(page, expectNotice);
  return { addWidget, selectTool, notice };
}

test.describe("Canvas Widget @wf:canvas-widget @sc:canvas.addWidget @sc:canvas.placeArmedTool @sc:canvasNode.activateWidget", () => {
  const viewportScale = async (page: Page) => {
    const style = (await page.locator(".react-flow__viewport").getAttribute("style")) ?? "";
    return Number(/scale\(([\d.]+)\)/.exec(style)?.[1] ?? "NaN");
  };

  test("Insert widget arms the Widget tool, Enter places a Blank widget, and the frame is isolated", async ({
    page,
  }) => {
    await expect(widgetNodes(page)).toHaveCount(0);
    const { addWidget, selectTool, notice } = await placeWidget(page, { expectNotice: "keep" });
    await capture(page, "canvas-widget-notice");

    const dontShow = notice.getByRole("checkbox", { name: "Don't show again" });
    await tabTo(page, dontShow, { max: 15 });
    await expect(dontShow).toBeFocused();
    await page.keyboard.press("Space");
    await expect(dontShow).toBeChecked();

    const ok = notice.getByRole("button", { name: "OK", exact: true });
    await tabTo(page, ok, { max: 10 });
    await expect(ok).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(notice).toBeHidden();

    await expect(widgetNodes(page)).toHaveCount(1);
    const iframe = widgetNodes(page).locator("iframe");
    await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");

    expect(await probeWidgetIsolation(iframe)).toEqual({
      parentDocument: "blocked",
      tauriInternals: "undefined",
      tauri: "undefined",
      network: "failed",
    });

    await capture(page, "canvas-widget-placed");

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(textBoxs(page)).toHaveCount(2);
    await expect(widgetNodes(page)).toHaveCount(1);
    await tabTo(page, selectTool, { max: 30 });
    await pressUntilFocused(page, await canvasToolbarStepKey(page), addWidget, { max: 12 });
    await page.keyboard.press("Enter");
    await expect(addWidget).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    const secondPicker = page.getByRole("dialog", { name: "Insert widget" });
    await expect(secondPicker).toBeVisible();
    const secondBlank = secondPicker.getByRole("button", { name: "Blank", exact: true });
    await tabTo(page, secondBlank, { max: 15 });
    await page.keyboard.press("Enter");
    await expect(secondPicker).toBeHidden();
    await expect(notice).toBeHidden();
    await expect(widgetNodes(page)).toHaveCount(2);
  });

  test("Enter activates a widget, it takes typing, and Esc returns focus to the node", async ({
    page,
  }) => {
    await placeWidget(page);
    const node = widgetNodes(page).first();
    const iframe = node.locator("iframe");
    await installWidgetInput(iframe);

    await clickWidgetInput(iframe);
    expect(await widgetInputClicks(iframe)).toBe(0);

    await tabTo(page, node, { max: 60 });
    await expect(node).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(iframe).toHaveClass(/pointer-events-auto/);
    await page.keyboard.type("Ada");
    expect(await widgetInputValue(iframe)).toBe("Ada");
    await capture(page, "canvas-widget-active");

    await page.keyboard.press("Escape");
    await expect(node).toBeFocused();
  });

  test("a Widget keeps its localStorage across a reload", async ({ page }) => {
    await placeWidget(page);
    const node = widgetNodes(page).first();
    const iframe = node.locator("iframe");

    await tabTo(page, node, { max: 60 });
    await expect(node).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(iframe).toHaveClass(/pointer-events-auto/);
    await setWidgetStorageItem(iframe, "tape", "1+2=3");

    await page.keyboard.press("Escape");
    await expect(node).toBeFocused();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    await page.reload();
    await expect(widgetNodes(page)).toHaveCount(1);
    await expect(iframe).toBeVisible();
    expect(await widgetStorageItem(iframe, "tape")).toBe("1+2=3");
    expect(await widgetStorageItem(iframe, "tape", "session")).toBeNull();
  });

  test("the Calculator template computes and its tape survives a reload", async ({ page }) => {
    await placeWidget(page, { template: "Calculator" });
    const tape = () =>
      widgetNodes(page)
        .first()
        .locator("iframe")
        .contentFrame()
        .getByRole("list", { name: "Tape" });

    await clickWidgetButton(widgetNodes(page).first().locator("iframe"), "All clear");
    await page.keyboard.type("7+5=");
    await expect(tape()).toContainText("7 + 5 =");
    await expect(tape()).toContainText("12");
    await capture(page, "canvas-widget-calculator", { around: [widgetNodes(page).first()] });

    await page.keyboard.press("Escape");
    await expect(widgetNodes(page).first()).toBeFocused();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(textBoxs(page)).toHaveCount(2);
    await expect(tape()).toContainText("7 + 5 =");
  });

  test("the drag strip and Alt-drag move a widget, and Ctrl+wheel over it zooms the Canvas", async ({
    page,
  }) => {
    await placeWidget(page);
    const node = widgetNodes(page).first();
    const iframe = node.locator("iframe");

    const placed = await node.boundingBox();
    if (placed === null) throw new Error("the placed Widget has no box");
    await capture(page, "canvas-widget-drag-strip", { around: [node] });
    const frameBox = await iframe.boundingBox();
    if (frameBox === null) throw new Error("the placed Widget frame has no box");
    expect(Math.abs(frameBox.y - placed.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(frameBox.height - placed.height)).toBeLessThanOrEqual(1);
    await dragWidgetStrip(node, 80, 40);
    const moved = await node.boundingBox();
    if (moved === null) throw new Error("the dragged Widget has no box");
    expect(moved.x).toBeGreaterThan(placed.x + 40);
    expect(moved.y).toBeGreaterThan(placed.y + 20);

    await tabTo(page, node, { max: 60 });
    await expect(node).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(iframe).toHaveClass(/pointer-events-auto/);

    await page.keyboard.down("Alt");
    await expect(iframe).toHaveClass(/pointer-events-none/);
    await dragWidgetFrame(iframe, 60, 0);
    await page.keyboard.up("Alt");
    const altMoved = await node.boundingBox();
    if (altMoved === null) throw new Error("the Alt-dragged Widget has no box");
    expect(altMoved.x).toBeGreaterThan(moved.x + 30);

    const beforeZoom = await viewportScale(page);
    await page.keyboard.down("Control");
    await wheelWidgetFrame(iframe, -200);
    await page.keyboard.up("Control");
    expect(await viewportScale(page)).toBeGreaterThan(beforeZoom);

    await panCanvas(page, 20, 10);
  });

  test("a Live widget keeps up with a drag whose pointer gets ahead of its strip", async ({
    page,
  }) => {
    await placeWidget(page, { template: "Calculator" });
    const node = widgetNodes(page).first();
    const placed = await node.boundingBox();
    if (placed === null) throw new Error("the placed Widget has no box");
    await dragWidgetStripAhead(node, 60);
    const moved = await node.boundingBox();
    if (moved === null) throw new Error("the dragged Widget has no box");
    expect(moved.y - placed.y).toBeGreaterThan(50);
  });

  test("Network on lets fetch reach https:, Fit to content measures, Live toggles", async ({
    page,
  }) => {
    await page.context().route("https://example.com/**", (route) =>
      route.fulfill({
        status: 200,
        body: "ok",
        headers: { "access-control-allow-origin": "*" },
      })
    );

    await placeWidget(page);
    const node = widgetNodes(page).first();
    const iframe = node.locator("iframe");
    expect((await probeWidgetIsolation(iframe)).network).toBe("failed");

    await tabTo(page, node, { max: 60 });
    await expect(node).toBeFocused();
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Node actions" });
    await expect(menu).toBeVisible();
    const editCode = menu.getByRole("menuitem", { name: "Edit code" });
    await pressUntilFocused(page, "ArrowDown", editCode, { max: 8 });
    await page.keyboard.press("Enter");

    const panel = page.getByRole("dialog", { name: "Widget code", exact: true });
    await expect(panel).toBeVisible();
    await tabTo(page, panel.getByRole("tab", { name: "HTML" }), { max: 20 });
    await page.keyboard.press("ArrowLeft");
    const settings = panel.getByRole("tab", { name: "Settings" });
    await expect(settings).toHaveAttribute("aria-selected", "true");
    await capture(page, "canvas-widget-settings");

    const network = panel.getByRole("switch", { name: "Network" });
    await tabTo(page, network, { max: 20 });
    await expect(network).toBeFocused();
    await page.keyboard.press("Space");

    const notice = page.getByRole("dialog", { name: "This widget can reach the internet" });
    await expect(notice).toBeVisible();
    await capture(page, "canvas-widget-network-notice");
    const dontShow = notice.getByRole("checkbox", { name: "Don't show again" });
    await tabTo(page, dontShow, { max: 15 });
    await page.keyboard.press("Space");
    await expect(dontShow).toBeChecked();
    const ok = notice.getByRole("button", { name: "OK", exact: true });
    await tabTo(page, ok, { max: 10 });
    await page.keyboard.press("Enter");
    await expect(notice).toBeHidden();
    await expect(network).toHaveAttribute("aria-checked", "true");

    await tabTo(page, network);
    await expect(network).toBeFocused();
    await page.keyboard.press("Space");
    await expect(network).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Space");
    await expect(network).toHaveAttribute("aria-checked", "true");
    await expect(notice).toHaveCount(0);

    const fit = panel.getByRole("button", { name: "Fit to content" });
    const iframes = await page.locator("iframe").count();
    await tabTo(page, fit, { max: 20, backwards: true });
    await expect(fit).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(fit).toBeEnabled();
    expect(await page.locator("iframe").count()).toBe(iframes);

    const live = panel.getByRole("switch", { name: "Live" });
    await tabTo(page, live, { max: 20 });
    await expect(live).toBeFocused();
    await page.keyboard.press("Space");
    await expect(live).toHaveAttribute("aria-checked", "true");

    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(node).toHaveAttribute("aria-label", /, live$/);
    await expect.poll(async () => (await probeWidgetIsolation(iframe)).network).toBe("ok");
  });

  test("a touch tap activates a Widget, and its drag strip shows on a coarse pointer @touch", async ({
    page,
  }) => {
    await seedSettings(page, { widgetRiskNoticeDismissed: true });
    await placeWidget(page, { expectNotice: "absent" });
    const node = widgetNodes(page).first();
    const iframe = node.locator("iframe");

    expect(await widgetDragStripOpacity(node)).toBe("1");
    await expect(iframe).toHaveClass(/pointer-events-none/);

    const box = await iframe.boundingBox();
    if (!box) throw new Error("the Widget frame has no box");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(iframe).toHaveClass(/pointer-events-auto/);
    await capture(page, "canvas-widget-touch");
  });
});

test.describe("Widget full screen @wf:canvas-widget-fullscreen @sc:canvasNode.fullscreenWidget", () => {
  async function openWidgetFullscreen(page: Page, { captureMenu = false } = {}) {
    const node = widgetNodes(page).first();
    await tabTo(page, node, { max: 60 });
    await expect(node).toBeFocused();
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Node actions" });
    await expect(menu).toBeVisible();
    if (captureMenu) await capture(page, "canvas-widget-fullscreen-menu", { around: [menu] });
    const item = menu.getByRole("menuitem", { name: "Full screen" });
    await pressUntilFocused(page, "ArrowDown", item, { max: 12 });
    await page.keyboard.press("Enter");
    const exit = page.getByRole("button", { name: "Exit full screen" });
    await expect(exit).toBeVisible();
    return { node, iframe: node.locator("iframe"), exit };
  }

  test("Full screen fills the window with the same live frame and Escape returns focus", async ({
    page,
  }) => {
    await placeWidget(page);
    const node = widgetNodes(page).first();
    const iframe = node.locator("iframe");

    await openWidgetFullscreen(page, { captureMenu: true });
    await expect(iframe).toHaveClass(/pointer-events-auto/);
    await expect(page.locator("[data-widget-fullscreen]")).toBeVisible();
    const viewport = page.viewportSize();
    const box = await iframe.boundingBox();
    if (viewport === null || box === null) throw new Error("the full screen Widget has no box");
    expect(Math.abs(box.width - viewport.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.height - viewport.height)).toBeLessThanOrEqual(1);
    await capture(page, "canvas-widget-fullscreen");

    await page.keyboard.press("Escape");
    const exit = page.getByRole("button", { name: "Exit full screen" });
    await expect(exit).toBeHidden();
    await expect(node).toBeFocused();

    await installWidgetInput(iframe);
    await page.keyboard.press("Enter");
    await expect(iframe).toHaveClass(/pointer-events-auto/);
    await page.keyboard.type("Ada");
    expect(await widgetInputValue(iframe)).toBe("Ada");
    await page.keyboard.press("Escape");
    await expect(node).toBeFocused();

    await openWidgetFullscreen(page);
    await expect(iframe).toHaveClass(/pointer-events-auto/);
    expect(await widgetInputValue(iframe)).toBe("Ada");
    await page.keyboard.press("Escape");
    await expect(exit).toBeHidden();
    await expect(node).toBeFocused();
    expect(await widgetInputValue(iframe)).toBe("Ada");
  });

  test("Tab reaches Exit full screen, and Enter returns to the Canvas", async ({ page }) => {
    await placeWidget(page);
    const { node, exit } = await openWidgetFullscreen(page);

    await tabTo(page, exit, { max: 20 });
    await expect(exit).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(exit).toBeHidden();
    await expect(node).toBeFocused();
    await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
  });
});

test.describe("Widget code view @wf:canvas-widget-code @sc:canvasNode.editWidgetCode @sc:common.save", () => {
  const TABS = ["HTML", "CSS", "JS", "Raw"] as const;

  async function openCodePanel(page: Page, tab: (typeof TABS)[number] = "Raw") {
    await placeWidget(page);
    const node = widgetNodes(page).first();
    await tabTo(page, node, { max: 60 });
    await expect(node).toBeFocused();
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Node actions" });
    await expect(menu).toBeVisible();
    const editCode = menu.getByRole("menuitem", { name: "Edit code" });
    await pressUntilFocused(page, "ArrowDown", editCode, { max: 8 });
    await page.keyboard.press("Enter");

    const panel = page.getByRole("dialog", { name: "Widget code", exact: true });
    await expect(panel).toBeVisible();
    const html = panel.getByRole("tab", { name: "HTML" });
    await tabTo(page, html, { max: 20 });
    for (let i = 0; i < TABS.indexOf(tab); i++) await page.keyboard.press("ArrowRight");
    await expect(panel.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
    const editor = panel.locator(".cm-content");
    await tabTo(page, editor, { max: 60 });
    await expect(editor).toBeFocused();
    return { node, panel, iframe: node.locator("iframe") };
  }

  test("Edit code opens the panel, Control+Enter runs the draft, Control+s saves as one undo step", async ({
    page,
  }) => {
    const { node, panel, iframe } = await openCodePanel(page);

    await page.keyboard.press("Control+a");
    await page.keyboard.type("<p>E2E draft</p>");
    await page.keyboard.press("Control+Enter");
    await expect(iframe).toHaveAttribute("srcdoc", /E2E draft/);
    await capture(page, "widget-code-panel");
    const size = page.viewportSize();
    await page.setViewportSize({ width: 420, height: 800 });
    await capture(page, "widget-code-panel-narrow");
    if (size) await page.setViewportSize(size);

    await page.keyboard.press("Control+s");
    const close = panel.getByRole("button", { name: "Close" });
    await tabTo(page, close, { backwards: true, max: 10 });
    await expect(close).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Unsaved widget code" })).toHaveCount(0);
    await expect(panel).toBeHidden();
    await expect(iframe).toHaveAttribute("srcdoc", /E2E draft/);

    await tabTo(page, node, { max: 60 });
    await page.keyboard.press("Control+z");
    await expect(iframe).not.toHaveAttribute("srcdoc", /E2E draft/);
  });

  test("the HTML tab locks the CSS body, and the JS tab creates, formats and saves a script", async ({
    page,
    browserName,
  }) => {
    const { panel, iframe } = await openCodePanel(page, "HTML");
    await expect(panel.locator(".cm-locked-part")).toHaveText("CSS · edit in the CSS tab");
    await capture(page, "widget-code-html-tab");

    const js = panel.getByRole("tab", { name: "JS" });
    await tabTo(page, panel.getByRole("tab", { name: "HTML" }), { backwards: true, max: 20 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(js).toHaveAttribute("aria-selected", "true");
    const editor = panel.locator(".cm-content");
    await tabTo(page, editor, { max: 20 });
    await page.keyboard.type("var e2eTab=42");

    const format = panel.getByRole("button", { name: "Format" });
    await tabTo(page, format, { backwards: true, max: 10 });
    await page.keyboard.press("Enter");
    await expect(editor).toHaveText("var e2eTab = 42;");
    await page.keyboard.press("Control+s");
    const saved = "var e2eTab = 42;\n";
    const element =
      browserName === "webkit"
        ? `<script crossorigin="anonymous" src="data:text/javascript;charset=utf-8,${encodeURIComponent(saved)}"></script>`
        : `<script>${saved}</script>`;
    await expect
      .poll(async () => await iframe.getAttribute("srcdoc"))
      .toContain(`${element}</body>`);
  });

  test("a throwing widget shows an error dot, and the console strip lists its errors and, when switched on, its logs", async ({
    page,
  }) => {
    const { node, panel, iframe } = await openCodePanel(page, "JS");
    await page.keyboard.press("Control+a");
    await page.keyboard.type(
      'document.addEventListener("keydown",function(e){if(e.key==="x")throw new Error("boom-e2e")});console.log("hello-log")'
    );
    await page.keyboard.press("Control+s");
    await expect(iframe).toHaveAttribute("srcdoc", /boom-e2e/);
    const close = panel.getByRole("button", { name: "Close" });
    await tabTo(page, close, { backwards: true, max: 10 });
    await page.keyboard.press("Enter");
    await expect(panel).toBeHidden();

    await tabTo(page, node, { max: 60 });
    await expect(node).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(iframe).toHaveClass(/pointer-events-auto/);
    await page.keyboard.press("x");
    await page.keyboard.press("Escape");
    await expect(node).toBeFocused();
    await expect(page.getByRole("img", { name: "Widget has errors" })).toBeVisible();
    await capture(page, "canvas-widget-error-dot", { around: [node] });

    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Node actions" });
    await expect(menu).toBeVisible();
    const editCode = menu.getByRole("menuitem", { name: "Edit code" });
    await pressUntilFocused(page, "ArrowDown", editCode, { max: 8 });
    await page.keyboard.press("Enter");

    const reopened = page.getByRole("dialog", { name: "Widget code", exact: true });
    await expect(reopened).toBeVisible();
    await expect(page.getByRole("img", { name: "Widget has errors" })).toHaveCount(0);
    const log = reopened.getByRole("log", { name: "Console" });
    await expect(log).toContainText("boom-e2e");
    await expect(log).not.toContainText("hello-log");

    const showConsoleLog = reopened.getByRole("switch", { name: "Show console.log" });
    await tabTo(page, showConsoleLog, { max: 20 });
    await expect(showConsoleLog).toBeFocused();
    await page.keyboard.press("Space");
    await expect(showConsoleLog).toHaveAttribute("aria-checked", "true");

    const editor = reopened.locator(".cm-content");
    await tabTo(page, editor, { backwards: true, max: 20 });
    await expect(editor).toBeFocused();
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Control+Enter");
    await expect(log).toContainText("hello-log");
    await capture(page, "canvas-widget-console", { around: [reopened] });

    const clear = reopened.getByRole("button", { name: "Clear console" });
    await tabTo(page, clear, { max: 20 });
    await expect(clear).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(log).toContainText("No messages");
  });

  test("a right-click opens the node menu at the cursor, also inside an active widget", async ({
    page,
  }) => {
    await placeWidget(page);
    const node = widgetNodes(page).first();
    const iframe = node.locator("iframe");
    const menu = page.getByRole("menu", { name: "Node actions" });
    const expectMenuAt = async (at: { x: number; y: number }) => {
      await expect(menu.getByRole("menuitem", { name: "Edit code" })).toBeVisible();
      const box = await menu.boundingBox();
      expect(Math.abs((box?.x ?? 0) - at.x)).toBeLessThan(24);
      const topDistance = Math.abs((box?.y ?? 0) - at.y);
      const bottomDistance = Math.abs((box?.y ?? 0) + (box?.height ?? 0) - at.y);
      expect(Math.min(topDistance, bottomDistance)).toBeLessThan(24);
    };

    await expectMenuAt(await rightClickWidgetFrame(iframe, 40, 50));
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    await tabTo(page, node, { max: 60 });
    await page.keyboard.press("Enter");
    await expect(iframe).toHaveClass(/pointer-events-auto/);
    await expectMenuAt(await rightClickWidgetFrame(iframe, 60, 70));
    await capture(page, "widget-context-menu-at-cursor");
  });

  test("closing with unsaved edits asks, and Discard drops the draft", async ({ page }) => {
    const { panel, iframe } = await openCodePanel(page);

    await page.keyboard.press("Control+a");
    await page.keyboard.type("<p>E2E discard</p>");
    await page.keyboard.press("Control+Enter");
    await expect(iframe).toHaveAttribute("srcdoc", /E2E discard/);

    const close = panel.getByRole("button", { name: "Close" });
    await tabTo(page, close, { backwards: true, max: 10 });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Unsaved widget code" });
    await expect(dialog).toBeVisible();

    const discard = dialog.getByRole("button", { name: "Discard" });
    await tabTo(page, discard, { max: 10 });
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(panel).toBeHidden();
    await expect(iframe).not.toHaveAttribute("srcdoc", /E2E discard/);
  });
});

test.describe("pasting a Canvas Image @wf:canvas-image-paste @chromium-only", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("Ctrl+V places a Canvas Image at the view center, and it persists", async ({ page }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    await expect(imageNodes(page)).toHaveCount(0);

    await writeClipboard(page, { image: { width: 96, height: 60 } });
    await page.keyboard.press("ControlOrMeta+v");

    const pasted = imageNodes(page);
    await expect(pasted).toHaveCount(1);
    const picture = pasted.getByRole("img");
    await expect(picture).toBeVisible();
    await expect(picture).toHaveAttribute("src", /^data:image\//);
    const box = await pasted.boundingBox();
    expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(96 / 60, 1);
    await capture(page, "canvas-image-pasted");

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expectCanvasReady(page);
    await expect(imageNodes(page)).toHaveCount(1);
    await expect(imageNodes(page).getByRole("img")).toHaveAttribute("src", /^data:image\//);
  });

  test("a picture pasted into a Text Box keeps its own size, at the left", async ({ page }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    await page.keyboard.press("t");
    await page.keyboard.press("Enter");
    const editor = page.locator(".react-flow__node-text .ProseMirror");
    await expect(editor).toBeFocused();
    await page.keyboard.type("Lamp room with a long line of text");
    await page.keyboard.press("Enter");

    await writeClipboard(page, { image: { width: 64, height: 64 } });
    await page.keyboard.press("ControlOrMeta+v");

    const figure = editor.locator("figure.editor-image-figure");
    await expect(figure).toHaveCount(1);
    const node = textBoxs(page).last();
    const textWidth = async () => (await node.locator("p").first().boundingBox())?.width ?? 0;
    const pictureWidth = async () => (await node.locator("img").boundingBox())?.width ?? 0;
    expect(await pictureWidth()).toBeLessThan((await textWidth()) / 2);
    await expect(figure).toHaveAttribute("data-alignment", "left");
    await capture(page, "canvas-text-box-image-pasted");

    await page.keyboard.press("Escape");
    await expect(page.locator(".react-flow__node-text .ProseMirror")).toHaveCount(0);
    await expect(node.locator("figure.editor-image-figure")).toHaveClass(/natural-width/);
    expect(await pictureWidth()).toBeLessThan((await textWidth()) / 2);
  });
});

test.describe("pasting an HTML document onto the Canvas @wf:canvas-widget @chromium-only", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("Ctrl+V of a full HTML document on the bare pane places a Widget", async ({ page }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    await expect(widgetNodes(page)).toHaveCount(0);

    await writeClipboard(page, {
      text: "<!doctype html><html><head><title>Pasted</title></head><body>Hi</body></html>",
    });
    await page.keyboard.press("ControlOrMeta+v");

    await handleWidgetNotice(page, "dismiss");
  });
});

test.describe("dropping Canvas Images @wf:canvas-image-drop", () => {
  test("two image files make two cascaded Canvas Images and the text file is refused", async ({
    page,
  }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    await expect(imageNodes(page)).toHaveCount(0);

    await dropFiles(page.locator(".react-flow__pane"), [
      { name: "a.png", type: "image/png", image: { width: 96, height: 60 } },
      { name: "b.png", type: "image/png", image: { width: 60, height: 96 } },
      { name: "notes.txt", type: "text/plain", text: "hello" },
    ]);

    const dropped = imageNodes(page);
    await expect(dropped).toHaveCount(2);
    const pictures = dropped.getByRole("img");
    await expect(pictures).toHaveCount(2);
    await expect(pictures.first()).toHaveAttribute("src", /^data:image\//);
    await expect(pictures.last()).toHaveAttribute("src", /^data:image\//);

    await expect(page.getByRole("status").filter({ hasText: /1 file skipped/ })).toBeVisible();

    const boxes = await Promise.all(
      [dropped.nth(0), dropped.nth(1)].map((node) => node.boundingBox())
    );
    const [one, other] = boxes;
    if (one === null || other === null) throw new Error("a dropped Canvas Image has no box");
    const [left, right] = one.x <= other.x ? [one, other] : [other, one];
    expect(right.x).toBeGreaterThan(left.x);
    expect(right.y).toBeGreaterThan(left.y);
    await capture(page, "canvas-image-dropped");

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expectCanvasReady(page);
    await expect(imageNodes(page)).toHaveCount(2);
    await expect(imageNodes(page).getByRole("img").first()).toHaveAttribute("src", /^data:image\//);
  });
});

test.describe("Text Box @wf:canvas-text-box @sc:canvas.editTextNode @sc:canvas.placeArmedTool", () => {
  test("T arms a Text Box, Enter places it, typing persists through Escape, and F2 reopens it", async ({
    page,
  }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    await page.keyboard.press("t");
    await page.keyboard.press("Enter");
    await expect(textBoxs(page)).toHaveCount(3);

    const editor = page.locator(".react-flow__node-text .ProseMirror");
    await expect(editor).toBeFocused();
    await page.keyboard.type("Fresh idea");
    await page.keyboard.press("Escape");

    await expect(page.locator(".react-flow__node-text .ProseMirror")).toHaveCount(0);
    await expect(textBoxs(page).last()).toContainText("Fresh idea");
    await expect(page.locator(".react-flow__node-text.selected")).toHaveCount(1);

    await tabTo(page, flowNode(page, "text-storm"), { max: 60 });
    await page.keyboard.press("F2");
    await expect(page.locator(".react-flow__node-text .ProseMirror")).toBeFocused();
    await page.keyboard.type(" again");
    await page.keyboard.press("Escape");

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(textBoxs(page)).toHaveCount(3);
    await expect(page.getByText("Fresh idea")).toBeVisible();
  });

  test("clearing a Text Box leaves an empty node in place", async ({ page }) => {
    await openMap(page);
    const storm = flowNode(page, "text-storm");
    await tabTo(page, storm, { max: 60 });
    await page.keyboard.press("F2");
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Escape");

    await expect(textBoxs(page)).toHaveCount(2);
    await expect(storm).not.toContainText("Storm watch");
  });

  test("a Text Box that once had text stays when cleared, and shows its placeholder @sc:canvas.editTextNode", async ({
    page,
  }) => {
    await openMap(page);
    await expect(textBoxs(page)).toHaveCount(2);
    await page.keyboard.press("t");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Draft");
    await page.keyboard.press("Escape");
    await expect(textBoxs(page)).toHaveCount(3);

    await tabTo(page, textBoxs(page).filter({ hasText: "Draft" }), { max: 60 });
    await page.keyboard.press("F2");
    await expect(page.locator(".react-flow__node-text .ProseMirror")).toBeFocused();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Escape");

    await expect(textBoxs(page)).toHaveCount(3);
    await expect(page.getByText("Type something…", { exact: true })).toBeVisible();
  });
});

test.describe("Canvas Reference @wf:canvas-note-ref @sc:canvas.addReference @sc:canvas.placeArmedTool", () => {
  test("N searches Notes and adds a Canvas Reference that opens its Note", async ({ page }) => {
    await openMap(page);
    await expect(references(page)).toHaveCount(2);
    await page.keyboard.press("n");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByPlaceholder("Search…")).toBeFocused();
    await page.keyboard.type("Keeper");

    const option = dialog.getByRole("option", { name: "Keeper's Log" });
    await expect(option).toHaveCount(1);
    await tabTo(page, option, { max: 5 });
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(references(page)).toHaveCount(3);

    const refLog = flowNode(page, "ref-log");
    await tabTo(page, refLog, { max: 60 });
    await tabTo(page, refLog.getByRole("button", { name: "Open Keeper's Log" }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/notes\/[\w-]+$/);
    await expect(page.getByRole("heading", { name: "Keeper's Log", level: 1 })).toBeVisible();
  });

  test("Open answers at once and shows the loading state before the editor", async ({ page }) => {
    await openMap(page);
    const refLog = flowNode(page, "ref-log");
    await expect(refLog.getByRole("button", { name: "Open Keeper's Log" })).toBeEnabled();
    await tabTo(page, refLog, { max: 60 });
    await tabTo(page, refLog.getByRole("button", { name: "Open Keeper's Log" }), { max: 5 });

    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.keyboard.press("Enter");

    const main = page.getByRole("main", { name: "Note editor" });
    await expect(main).toBeVisible();
    await capture(page, "note-opening-from-canvas");
    const loading = page.getByRole("status").filter({ hasText: "Loading note…" });
    await expect(loading).toBeVisible();
    await expect(main.locator(".ProseMirror")).toHaveCount(0);

    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(loading).toBeVisible();
    await expect(page.locator('[data-focus-pane="notes-sidebar"]')).toBeHidden();
    await capture(page, "note-opening-from-canvas-narrow");
    if (viewport) await page.setViewportSize(viewport);

    await page.clock.resume();
    await expect(page.getByRole("heading", { name: "Keeper's Log", level: 1 })).toBeVisible();
    await expect(loading).toHaveCount(0);
  });

  test("places, opens, and deletes a Canvas Reference to a Note", async ({ page }) => {
    await openMap(page);
    await expect(references(page)).toHaveCount(2);

    await page.keyboard.press("n");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog).toBeVisible();
    await capture(page, "canvas-reference-picker", { around: [dialog] });
    await expect(dialog.getByPlaceholder("Search…")).toBeFocused();
    await page.keyboard.type("Keep");
    const option = dialog.getByRole("option", { name: "Keeper's Log" });
    await expect(option).toHaveCount(1);
    await tabTo(page, option, { max: 5 });
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(references(page)).toHaveCount(3);

    const placed = references(page).last();
    await tabTo(page, placed, { max: 60 });
    await tabTo(page, placed.getByRole("button", { name: "Open Keeper's Log" }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/notes\/[\w-]+$/);
    await expect(page.getByRole("heading", { name: "Keeper's Log", level: 1 })).toBeVisible();

    await tabTo(page, page.getByRole("button", { name: "Back to Map" }), { max: 40 });
    await page.keyboard.press("Enter");
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);

    await selectNode(page, placed);
    await page.keyboard.press("Delete");
    await expect(references(page)).toHaveCount(2);
  });

  test("places, connects, moves, opens, and deletes a Canvas Reference to a Book", async ({
    page,
  }) => {
    await openMap(page);
    await expect(references(page)).toHaveCount(2);

    await page.keyboard.press("n");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog).toBeVisible();
    const search = dialog.getByPlaceholder("Search…");
    await expect(search).toBeFocused();
    await tabTo(page, dialog.getByRole("tab", { name: "Notes" }), { max: 5 });
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByRole("tab", { name: "Books" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await capture(page, "canvas-reference-picker-books", { around: [dialog] });

    await tabTo(page, search, { max: 5, backwards: true });
    await expect(search).toBeFocused();
    await page.keyboard.type("Lighthouse");
    const option = dialog.getByRole("option", { name: "The Lighthouse Keeper" });
    await expect(option).toHaveCount(1);
    await tabTo(page, option, { max: 5 });
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(references(page)).toHaveCount(3);

    const placed = references(page).last();
    await expect(placed).toBeVisible();
    await captureTallCard(page, "canvas-reference-book-card", placed);
    await expect(placed).toContainText("The Lighthouse Keeper");
    await expect(placed).toContainText("Ada Marsh");
    const placedId = ((await placed.getAttribute("data-testid")) ?? "").replace("rf__node-", "");
    expect(placedId).not.toBe("");

    const viewport = page.viewportSize();
    if (viewport) await page.setViewportSize({ width: viewport.width, height: 1200 });
    for (const card of [placed, flowNode(page, "ref-log")]) {
      const ports = card.locator(".react-flow__handle");
      await expect(ports.first()).toBeAttached();
      const hits = await hitAtOwnCenter(ports);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits).toEqual(hits.map(() => true));
    }
    if (viewport) await page.setViewportSize(viewport);

    await selectNode(page, placed);
    await expect(placed).toHaveClass(/selected/);
    const connect = page.getByRole("button", { name: "Connect to…" });
    await tabTo(page, connect, { max: 40 });
    await page.keyboard.press("Enter");
    const connectDialog = page.getByRole("dialog", {
      name: "Connect “The Lighthouse Keeper” to…",
    });
    await expect(connectDialog).toBeVisible();
    await expect(connectDialog.getByPlaceholder("Search this canvas…")).toBeFocused();
    await page.keyboard.type("Keeper");
    await tabTo(page, connectDialog.getByRole("button", { name: "Keeper's Log" }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(connectDialog).toBeHidden();
    await expect(
      page.getByRole("group", { name: new RegExp(`^Edge from ${placedId} `) })
    ).toHaveCount(1);

    await selectNode(page, placed);
    const before = await placed.boundingBox();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => (await placed.boundingBox())?.x ?? 0)
      .toBeGreaterThan(before?.x ?? 0);

    await tabTo(page, placed.getByRole("button", { name: "Open The Lighthouse Keeper" }), {
      max: 5,
    });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/book\/[\w-]+$/);
    await expect(
      page.getByRole("heading", { name: "The Lighthouse Keeper", level: 1 })
    ).toBeVisible();

    const back = page.getByRole("button", { name: "Back to Map" });
    await expect(back).toBeVisible();
    await page.keyboard.press("Escape");
    await tabTo(page, back, { max: 120, backwards: true });
    await page.keyboard.press("Enter");
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);

    await selectNode(page, placed);
    await page.keyboard.press("Delete");
    await expect(references(page)).toHaveCount(2);
  });

  test("deleting a referenced Book turns its card Missing and keeps it on the Canvas", async ({
    page,
  }) => {
    await openMap(page);
    await expect(references(page)).toHaveCount(2);
    const mapUrl = page.url();
    await page.keyboard.press("n");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog.getByPlaceholder("Search…")).toBeFocused();
    await tabTo(page, dialog.getByRole("tab", { name: "Notes" }), { max: 5 });
    await page.keyboard.press("ArrowRight");
    const option = dialog.getByRole("option", { name: "The Lighthouse Keeper" });
    await tabTo(page, option, { max: 5 });
    await page.keyboard.press("Enter");
    await expect(references(page)).toHaveCount(3);
    const placed = references(page).last();

    await tabTo(page, placed.getByRole("button", { name: "Open The Lighthouse Keeper" }), {
      max: 60,
    });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/book\/[\w-]+$/);
    await expect(page.getByRole("textbox", { name: /^Text of / })).toBeFocused();
    await page.keyboard.press("Escape");
    await tabTo(page, page.getByRole("button", { name: "Book Settings" }), {
      max: 120,
      backwards: true,
    });
    await page.keyboard.press("Enter");
    const settings = page.getByRole("dialog", { name: "Book Settings" });
    await tabTo(page, settings.getByRole("button", { name: "Danger Zone" }));
    await page.keyboard.press("Enter");
    await tabTo(page, settings.getByRole("button", { name: "Delete Book" }));
    await page.keyboard.press("Enter");
    await tabTo(page, settings.getByRole("button", { name: "Yes, delete book" }), {
      backwards: true,
    });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();

    await page.goto(mapUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    const missing = references(page).last();
    await expect(missing).toContainText("The Lighthouse Keeper");
    await expect(missing).toContainText("This item no longer exists");
    await expect(
      missing.getByRole("button", { name: "Open The Lighthouse Keeper" })
    ).toBeDisabled();
    await captureTallCard(page, "canvas-reference-book-card-missing", missing);
  });

  test("places, connects, moves, opens, and deletes a Canvas Reference to a Chapter", async ({
    page,
  }) => {
    await openMap(page);
    await expect(references(page)).toHaveCount(2);

    await page.keyboard.press("n");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog).toBeVisible();
    const search = dialog.getByPlaceholder("Search…");
    await expect(search).toBeFocused();
    await tabTo(page, dialog.getByRole("tab", { name: "Notes" }), { max: 5 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByRole("tab", { name: "Chapters" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await capture(page, "canvas-reference-picker-chapters", { around: [dialog] });

    const options = dialog.getByRole("option");
    await expect(options).toHaveCount(2);
    await tabTo(page, options.first(), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(references(page)).toHaveCount(3);

    const placed = references(page).last();
    await expect(placed).toBeVisible();
    await capture(page, "canvas-reference-chapter-card", { around: [placed] });
    await expect(placed).toContainText("Arrival");
    await expect(placed).toContainText("The Lighthouse Keeper");
    const placedId = ((await placed.getAttribute("data-testid")) ?? "").replace("rf__node-", "");
    expect(placedId).not.toBe("");

    await selectNode(page, placed);
    await expect(placed).toHaveClass(/selected/);
    const connect = page.getByRole("button", { name: "Connect to…" });
    await tabTo(page, connect, { max: 40 });
    await page.keyboard.press("Enter");
    const connectDialog = page.getByRole("dialog", { name: "Connect “Arrival” to…" });
    await expect(connectDialog).toBeVisible();
    await expect(connectDialog.getByPlaceholder("Search this canvas…")).toBeFocused();
    await page.keyboard.type("Keeper");
    await tabTo(page, connectDialog.getByRole("button", { name: "Keeper's Log" }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(connectDialog).toBeHidden();
    await expect(
      page.getByRole("group", { name: new RegExp(`^Edge from ${placedId} `) })
    ).toHaveCount(1);

    await selectNode(page, placed);
    const before = await placed.boundingBox();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => (await placed.boundingBox())?.x ?? 0)
      .toBeGreaterThan(before?.x ?? 0);

    await tabTo(page, placed.getByRole("button", { name: "Open Arrival" }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/book\/[\w-]+$/);
    const chapterGrid = page.getByRole("grid", { name: "Chapters" });
    await expect(page.getByRole("textbox", { name: "Text of Arrival" })).toBeVisible();
    await expect(chapterGrid.getByRole("row", { name: "Arrival" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await expect(chapterGrid.getByRole("row", { name: "The Lamp" })).toHaveAttribute(
      "aria-selected",
      "false"
    );

    const back = page.getByRole("button", { name: "Back to Map" });
    await expect(back).toBeVisible();
    await page.keyboard.press("Escape");
    await tabTo(page, back, { max: 120, backwards: true });
    await page.keyboard.press("Enter");
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);

    await selectNode(page, placed);
    await page.keyboard.press("Delete");
    await expect(references(page)).toHaveCount(2);
  });

  test("deleting a referenced Chapter turns its card Missing and keeps it on the Canvas", async ({
    page,
  }) => {
    await openMap(page);
    await expect(references(page)).toHaveCount(2);
    const mapUrl = page.url();
    await page.keyboard.press("n");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog.getByPlaceholder("Search…")).toBeFocused();
    await tabTo(page, dialog.getByRole("tab", { name: "Notes" }), { max: 5 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    const options = dialog.getByRole("option");
    await expect(options).toHaveCount(2);
    await tabTo(page, options.first(), { max: 5 });
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(references(page)).toHaveCount(3);
    const placed = references(page).last();

    await tabTo(page, placed.getByRole("button", { name: "Open The Lamp" }), { max: 60 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/book\/[\w-]+$/);
    await expect(page.getByRole("textbox", { name: "Text of The Lamp" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expectFocusWithin(page.getByRole("complementary", { name: "Chapter list" }));
    const chapterGrid = page.getByRole("grid", { name: "Chapters" });
    const lamp = chapterGrid.getByRole("row", { name: "The Lamp" });
    await tabTo(page, chapterGrid.getByRole("row", { selected: true }));
    await pressUntilFocused(
      page,
      "ArrowRight",
      lamp.getByRole("button", { name: "Delete Chapter" }),
      { max: 6 }
    );
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "No", exact: true })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: "Yes", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(lamp).toHaveCount(0);

    await page.goto(mapUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    const missing = references(page).last();
    await expect(missing).toContainText("The Lamp");
    await expect(missing).toContainText("This item no longer exists");
    await expect(missing.getByRole("button", { name: "Open The Lamp" })).toBeDisabled();
    await capture(page, "canvas-reference-chapter-card-missing", { around: [missing] });
  });

  test("places, connects, moves, opens, and deletes a Canvas Reference to a Canvas", async ({
    page,
  }) => {
    await openMap(page);
    await expect(references(page)).toHaveCount(2);

    await page.keyboard.press("n");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog).toBeVisible();
    const search = dialog.getByPlaceholder("Search…");
    await expect(search).toBeFocused();
    await tabTo(page, dialog.getByRole("tab", { name: "Notes" }), { max: 5 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByRole("tab", { name: "Canvases" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await capture(page, "canvas-reference-picker-canvases", { around: [dialog] });

    const options = dialog.getByRole("option");
    await expect(options).toHaveCount(2);
    await expect(dialog.getByRole("option", { name: "Map", exact: true })).toHaveCount(0);
    const ideasOption = dialog.getByRole("option", { name: "Ideas", exact: true });
    await expect(ideasOption).toHaveCount(1);
    await tabTo(page, ideasOption, { max: 5 });
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(references(page)).toHaveCount(3);

    const placed = references(page).last();
    await expect(placed).toBeVisible();
    await expect(placed).toContainText("Ideas");
    await expect(placed).toContainText("0 nodes");
    await expect(placed).toContainText("0 connections");
    await capture(page, "canvas-reference-canvas-card", { around: [placed] });
    const placedId = ((await placed.getAttribute("data-testid")) ?? "").replace("rf__node-", "");
    expect(placedId).not.toBe("");

    await selectNode(page, placed);
    await expect(placed).toHaveClass(/selected/);
    const connect = page.getByRole("button", { name: "Connect to…" });
    await tabTo(page, connect, { max: 40 });
    await page.keyboard.press("Enter");
    const connectDialog = page.getByRole("dialog", { name: "Connect “Ideas” to…" });
    await expect(connectDialog).toBeVisible();
    await expect(connectDialog.getByPlaceholder("Search this canvas…")).toBeFocused();
    await page.keyboard.type("Keeper");
    await tabTo(page, connectDialog.getByRole("button", { name: "Keeper's Log" }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(connectDialog).toBeHidden();
    await expect(
      page.getByRole("group", { name: new RegExp(`^Edge from ${placedId} `) })
    ).toHaveCount(1);

    await selectNode(page, placed);
    const before = await placed.boundingBox();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => (await placed.boundingBox())?.x ?? 0)
      .toBeGreaterThan(before?.x ?? 0);

    await tabTo(page, placed.getByRole("button", { name: "Open Ideas" }), { max: 5 });
    await page.keyboard.press("Enter");
    await expectCanvasReady(page);
    await expect(page.getByRole("textbox", { name: "Rename canvas" })).toHaveValue("Ideas");

    const back = page.getByRole("button", { name: "Back to Map" });
    await expect(back).toBeVisible();
    await tabToEither(page, back, { max: 60 });
    await page.keyboard.press("Enter");
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);

    await selectNode(page, placed);
    await page.keyboard.press("Delete");
    await expect(references(page)).toHaveCount(2);
  });

  test("deleting a referenced Canvas turns its card Missing and keeps it on the Canvas", async ({
    page,
  }) => {
    await openMap(page);
    await expect(references(page)).toHaveCount(2);
    const mapUrl = page.url();
    await page.keyboard.press("n");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog.getByPlaceholder("Search…")).toBeFocused();
    await tabTo(page, dialog.getByRole("tab", { name: "Notes" }), { max: 5 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    const ideasOption = dialog.getByRole("option", { name: "Ideas", exact: true });
    await expect(ideasOption).toHaveCount(1);
    await tabTo(page, ideasOption, { max: 5 });
    await page.keyboard.press("Enter");
    await expect(references(page)).toHaveCount(3);
    await expect(references(page).last()).toContainText("Ideas");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    await page.goto("/canvas");
    const grid = page.getByRole("grid", { name: "Canvases" });
    const ideas = grid.getByRole("row", { name: /Ideas/ });
    await expect(ideas).toBeVisible();
    await tabTo(page, grid.getByRole("row").first(), { max: 40 });
    await page.keyboard.press("Home");
    await pressUntilFocused(page, "ArrowRight", ideas, { max: 12 });
    await tabTo(page, ideas.getByRole("button", { name: "Delete canvas" }), { max: 6 });
    await page.keyboard.press("Enter");
    await tabTo(page, ideas, { max: 60 });
    await tabTo(page, ideas.getByRole("button", { name: "Delete canvas", exact: true }), {
      max: 6,
    });
    await page.keyboard.press("Enter");
    await expect(ideas).toHaveCount(0);

    await page.goto(mapUrl);
    await expectCanvasReady(page);
    await expect(references(page)).toHaveCount(3);
    const missing = references(page).last();
    await expect(missing).toContainText("Ideas");
    await expect(missing).toContainText("This item no longer exists");
    await expect(missing.getByRole("button", { name: "Open Ideas" })).toBeDisabled();
    await capture(page, "canvas-reference-canvas-card-missing", { around: [missing] });
  });

  test("Escape on the reference picker after an armed Canvas Reference places nothing", async ({
    page,
  }) => {
    await openMap(page);
    await expect(references(page)).toHaveCount(2);
    await page.keyboard.press("n");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog.getByPlaceholder("Search…")).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(references(page)).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  test("a reference whose Note is gone shows This item no longer exists and cannot open", async ({
    page,
  }) => {
    await openMap(page);
    const missing = flowNode(page, "ref-missing");
    const present = flowNode(page, "ref-log");
    await expect(present).toContainText("Keeper's Log");
    await capture(page, "canvas-reference-cards", { around: [present, missing] });
    await expect(missing).toContainText("Untitled");
    await expect(missing).toContainText("This item no longer exists");
    await tabTo(page, missing, { max: 60 });
    await expect(missing.getByRole("button", { name: "Open Untitled" })).toBeDisabled();
  });
});

test.describe("no notes @wf:canvas-note-ref", () => {
  test.use({ library: "empty" });

  test("N on a Canvas with no Notes says there are none", async ({ page }) => {
    await page.goto("/canvas");
    const newCanvas = page.getByRole("button", { name: "New canvas" }).first();
    await expect(newCanvas).toBeVisible();
    await tabTo(page, newCanvas, { max: 40 });
    await page.keyboard.press("Enter");
    await expectCanvasReady(page);

    await page.keyboard.press("n");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add reference" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("tab", { name: "Notes" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await expect(dialog.getByText("Nothing to show")).toBeVisible();
  });
});

test.describe("selecting and moving @wf:canvas-node-select-move", () => {
  test("Space selects a node and the arrow keys move it, persisting the position", async ({
    page,
  }) => {
    await openMap(page);
    const storm = flowNode(page, "text-storm");
    await selectNode(page, storm);
    await expect(storm).toHaveClass(/selected/);
    await expect(page.getByRole("button", { name: "Connect to…" })).toBeVisible();

    const before = await storm.boundingBox();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => (await storm.boundingBox())?.x ?? 0)
      .toBeGreaterThan(before?.x ?? 0);

    const second = flowNode(page, "text-second");
    await page.keyboard.press("Tab");
    await expect(second).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(storm).toBeFocused();

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    const moved = await flowNode(page, "text-storm").boundingBox();
    expect(moved?.x ?? 0).toBeGreaterThan(before?.x ?? 0);
  });

  test("Escape clears the node selection and Alt+ArrowLeft returns to the gallery @sc:canvas.clearSelection @sc:canvas.backToGallery", async ({
    page,
  }) => {
    await openMap(page);
    const storm = flowNode(page, "text-storm");
    await selectNode(page, storm);
    await expect(storm).toHaveClass(/selected/);
    await expect(page.getByRole("button", { name: "Connect to…" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(storm).not.toHaveClass(/selected/);
    await expect(page.getByRole("button", { name: "Connect to…" })).toHaveCount(0);

    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page).toHaveURL(/\/canvas$/);
    await expect(page.getByRole("heading", { name: "Canvas", level: 1 })).toBeVisible();
  });
});

test.describe("Connect to @wf:canvas-connect", () => {
  test("the dialog searches targets and Enter creates a Connection; Esc restores focus", async ({
    page,
  }) => {
    await openMap(page);
    const second = flowNode(page, "text-second");
    await selectNode(page, second);

    const connect = page.getByRole("button", { name: "Connect to…" });
    await tabTo(page, connect, { max: 40 });
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Connect “Second idea” to…" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByPlaceholder("Search this canvas…")).toBeFocused();
    await page.keyboard.type("Keeper");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(connect).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.type("Keeper");
    await tabTo(page, dialog.getByRole("button", { name: "Keeper's Log" }), { max: 5 });
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expect(page.getByRole("group", { name: /Edge from text-second/ })).toHaveCount(1);
  });
});

test.describe("no connect targets @wf:canvas-connect", () => {
  test.use({ library: "empty" });

  test("the dialog says there is nothing else on the canvas", async ({ page }) => {
    await page.goto("/canvas");
    const newCanvas = page.getByRole("button", { name: "New canvas" }).first();
    await expect(newCanvas).toBeVisible();
    await tabTo(page, newCanvas, { max: 40 });
    await page.keyboard.press("Enter");
    await expectCanvasReady(page);

    await page.keyboard.press("t");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Lone");
    await page.keyboard.press("Escape");

    const connect = page.getByRole("button", { name: "Connect to…" });
    await tabTo(page, connect, { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page.getByText("Nothing else on this canvas to connect to")).toBeVisible();
  });
});

test.describe("Connection inspector @wf:canvas-edge-inspector", () => {
  test("selecting a Connection opens its inspector; caption, direction, and Esc work", async ({
    page,
  }) => {
    await openMap(page);
    await selectEdge(page, "Edge from text-storm to text-second");
    await capture(page, "canvas-connection-inspector");

    await expect(page.getByRole("button", { name: "Close", exact: true })).toBeFocused();

    const label = page.getByLabel("Connection label");
    await tabTo(page, label, { max: 5 });
    await page.keyboard.press("Control+a");
    await page.keyboard.type("flows to");
    await page.keyboard.press("Enter");
    await expect(label).toHaveValue("flows to");

    const directed = page.getByRole("switch", { name: "Directed connection" });
    await tabTo(page, directed, { max: 5 });
    await page.keyboard.press(" ");
    await expect(directed).toBeChecked();

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await selectEdge(page, "Edge from text-storm to text-second");
    await expect(page.getByLabel("Connection label")).toHaveValue("flows to");
    await expect(page.getByRole("switch", { name: "Directed connection" })).toBeChecked();

    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Connection label")).toBeHidden();
  });

  test("color, thickness, and line style are set by keyboard and persist", async ({ page }) => {
    await openMap(page);
    const edgeName = "Edge from text-storm to text-second";
    await selectEdge(page, edgeName);
    const edgePath = () =>
      page.getByRole("group", { name: edgeName }).locator(".react-flow__edge-path");
    const path = edgePath();

    const color = page.getByRole("button", { name: "Connection color" });
    await tabTo(page, color, { max: 10 });
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Connection color" });
    await expectFocusWithin(picker);
    const hex = picker.getByRole("textbox", { name: "Hex color" });
    await tabTo(page, hex, { max: 25 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("#10B981");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(color).toBeFocused();
    await expect(path).toHaveAttribute("style", /stroke: (#10b981|rgb\(16, 185, 129\))/i);

    const thin = page.getByRole("radio", { name: "Thin" });
    await tabTo(page, thin, { max: 10 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "Thick", exact: true })).toBeChecked();
    await expect(path).toHaveAttribute("style", /stroke-width: 4/);

    const solid = page.getByRole("radio", { name: "Solid" });
    await tabTo(page, solid, { max: 10 });
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "Dashed" })).toBeChecked();
    await capture(page, "canvas-connection-styled");
    await expect(path).toHaveAttribute("style", /stroke-dasharray: 16(px)?,? 12/);

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await selectEdge(page, edgeName);
    await expect(page.getByRole("radio", { name: "Thick", exact: true })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Dashed" })).toBeChecked();
    await expect(edgePath()).toHaveAttribute("style", /stroke-width: 4/);
    await expect(edgePath()).toHaveAttribute("style", /stroke: (#10b981|rgb\(16, 185, 129\))/i);
  });

  test("Delete connection removes the Connection", async ({ page }) => {
    await openMap(page);
    await selectEdge(page, /Edge from text-storm/);

    await tabTo(page, page.getByRole("button", { name: "Delete connection" }), { max: 12 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("group", { name: /Edge from text-storm/ })).toHaveCount(0);
  });
});

test.describe("Node colors @wf:canvas-node-colors", () => {
  test("the color panel sets a color pair, then transparent, and Esc closes it", async ({
    page,
  }) => {
    await openMap(page);
    const storm = flowNode(page, "text-storm");
    await selectNode(page, storm);

    const colors = page.getByRole("button", { name: "Node colors", exact: true });
    await tabTo(page, colors, { max: 40 });
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Node colors" });
    await expect(dialog).toBeVisible();

    const rose = dialog.getByRole("button", { name: "Color combination: Rose", exact: true });
    await tabTo(page, rose, { max: 10 });
    await page.keyboard.press("Enter");
    await expect(nodeBody(page, "text-storm")).toHaveAttribute("style", /254, 226, 226/);

    const textColor = dialog.getByRole("button", { name: "Custom text color" });
    await tabTo(page, textColor, { max: 20 });
    await page.keyboard.press("Enter");
    const textPicker = page.getByRole("dialog", { name: "Custom text color" });
    await expectFocusWithin(textPicker);
    await expectTabContained(page, textPicker);
    const textHex = textPicker.getByRole("textbox", { name: "Hex color" });
    await tabTo(page, textHex, { max: 25 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("#FEE2E2");
    await page.keyboard.press("Enter");
    await expect(textPicker.getByRole("status")).toContainText("low contrast");
    await page.keyboard.press("Escape");
    await expect(textPicker).toBeHidden();
    await expect(textColor).toBeFocused();

    const transparent = dialog.getByRole("button", {
      name: "Transparent background",
      exact: true,
    });
    await tabTo(page, transparent, { max: 20 });
    await page.keyboard.press("Enter");
    await expect(nodeBody(page, "text-storm")).not.toHaveAttribute("style", /254, 226, 226/);

    const custom = dialog.getByRole("button", { name: "Custom background color" });
    await tabTo(page, custom, { max: 20 });
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Custom background color" });
    await expectFocusWithin(picker);
    await expectTabContained(page, picker);
    const hex = picker.getByRole("textbox", { name: "Hex color" });
    await tabTo(page, hex, { max: 25 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("#123456");
    await page.keyboard.press("Enter");
    await expect(nodeBody(page, "text-storm")).toHaveAttribute("style", /18, 52, 86/);
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(custom).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(colors).toBeFocused();

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(nodeBody(page, "text-storm")).toHaveAttribute("style", /18, 52, 86/);
  });
});

test.describe("Delete and undo @wf:canvas-delete-undo", () => {
  test("Delete removes the selection, and undo/redo bring it back and forth", async ({ page }) => {
    await openMap(page);
    const second = flowNode(page, "text-second");
    await selectNode(page, second);
    await page.keyboard.press("Delete");
    await expect(second).toHaveCount(0);

    await tabTo(page, page.getByRole("button", { name: "Undo" }), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(second).toHaveCount(1);

    await tabTo(page, page.getByRole("button", { name: "Redo" }), { max: 5 });
    await page.keyboard.press("Enter");
    await expect(second).toHaveCount(0);

    await page.keyboard.press("Control+z");
    await expect(second).toHaveCount(1);
    await page.keyboard.press("Control+Shift+z");
    await expect(second).toHaveCount(0);

    await page.keyboard.press("Control+z");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(flowNode(page, "text-second")).toHaveCount(1);
  });
});

test.describe("Zoom, fit, and lock @wf:canvas-zoom-fit-lock @sc:common.zoomIn @sc:common.zoomOut @sc:canvas.fitView @sc:canvas.lock", () => {
  test("Mod+=, Mod+-, Shift+1, and L work and the viewport persists", async ({ page }) => {
    await openMap(page);
    const viewport = page.locator(".react-flow__viewport");
    const before = (await viewport.getAttribute("style")) ?? "";

    await page.keyboard.press("Control+=");
    await expect.poll(async () => (await viewport.getAttribute("style")) ?? "").not.toBe(before);

    await page.keyboard.press("Control+-");
    await page.keyboard.press("Shift+1");

    await page.keyboard.press("l");
    await expect(
      page.getByRole("button", { name: "Unlock interactivity", exact: true })
    ).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("l");
    await expect(
      page.getByRole("button", { name: "Lock interactivity", exact: true })
    ).toHaveAttribute("aria-pressed", "false");

    const zoomed = (await viewport.getAttribute("style")) ?? "";
    await page.reload();
    await expect(page.locator(".react-flow__viewport")).toHaveAttribute("style", zoomed);
  });

  test("the watermark follows a viewport change unchanged", async ({ page }) => {
    await openMap(page);
    await capture(page, "canvas-watermark-default");

    const viewport = page.locator(".react-flow__viewport");
    const before = (await viewport.getAttribute("style")) ?? "";
    await page.keyboard.press("Control+=");
    await page.keyboard.press("Control+=");
    await expect.poll(async () => (await viewport.getAttribute("style")) ?? "").not.toBe(before);
    await capture(page, "canvas-watermark-zoomed");
  });
});

test.describe("Save Status @wf:canvas-save-status", () => {
  test("a canvas edit reads Unsaved changes and then Saved", async ({ page }) => {
    await openMap(page);
    const status = page.locator("header span[role=status]");
    await expect(status).toHaveText("Saved");

    const storm = flowNode(page, "text-storm");
    await selectNode(page, storm);
    await page.keyboard.press("ArrowRight");

    await expect(status).toHaveText("Unsaved changes");
    await expect(status).toHaveText("Saved");
  });
});

test.describe("Rename and back @wf:canvas-rename-back", () => {
  test("the header renames the Canvas and Back returns to the gallery", async ({ page }) => {
    await openMap(page);
    const title = page.getByRole("textbox", { name: "Rename canvas" });
    await tabTo(page, title, { max: 40 });
    await page.keyboard.press("Control+a");
    await page.keyboard.type("Chart");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Chart");

    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Rename canvas" })).toHaveValue("Chart");

    await tabTo(page, page.getByRole("button", { name: "Back to canvas gallery" }), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/canvas$/);
    await expect(
      page.getByRole("grid", { name: "Canvases" }).getByRole("row", { name: /Chart/ })
    ).toHaveCount(1);
  });
});

test.describe("Missing and unreadable Canvas @wf:canvas-missing", () => {
  test("an unknown Canvas URL offers only the way back", async ({ page }) => {
    await page.goto("/canvas/does-not-exist");
    await expect(page.getByText("Canvas not found")).toBeVisible();

    await tabTo(page, page.getByRole("button", { name: "Back to canvas gallery" }), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/canvas$/);
  });

  test("a Canvas that cannot be read can be replaced with an empty one", async ({ page }) => {
    await openCanvas(page, /Broken map/, { ready: false });
    await expect(page.getByText("This canvas could not be read")).toBeVisible();

    await tabTo(page, page.getByRole("button", { name: "Replace with empty canvas" }), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page.getByText("This canvas could not be read")).toBeHidden();
    await expect(page.locator(".react-flow__node")).toHaveCount(0);
  });
});
