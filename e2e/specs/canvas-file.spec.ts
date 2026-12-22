import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { capture } from "../support/capture";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { runPaletteCommand } from "../support/palette";
import { clickBox } from "../support/pointer";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

test.use({ library: "canvasWithNodes" });

type CanvasFile = {
  format: string;
  title: string;
  doc: {
    schemaVersion: number;
    nodes: { id: string; kind: string; html?: string }[];
    edges: unknown[];
    strokes: unknown[];
  };
};

type Download = { name: string; path: string; json: CanvasFile };

type Language = "en" | "es";

const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const LABELS_SHOW_AT = 544;
const CANVAS_SCHEMA_VERSION = 7;
const MAP_NODE_IDS = ["text-storm", "text-second", "ref-log", "ref-missing"];

const LABELS = {
  en: { importCanvas: "Import canvas", newCanvas: "New canvas", exportCanvas: "Export canvas" },
  es: {
    importCanvas: "Importar lienzo",
    newCanvas: "Nuevo lienzo",
    exportCanvas: "Exportar lienzo",
  },
} as const;

const WIDGET_NODE = {
  id: "widget-clock",
  kind: "widget",
  html: "<p>Clock</p>",
  position: { x: 0, y: 0 },
  width: 300,
  height: 200,
  live: false,
  permissions: { network: false, forms: false, modals: false, popups: false, downloads: false },
  storage: {},
};

const grid = (page: Page) => page.getByRole("grid", { name: "Canvases" });
const rows = (page: Page) => grid(page).getByRole("row");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function focusCard(page: Page, name: RegExp) {
  await tabTo(page, rows(page).first(), { max: 40 });
  await page.keyboard.press("Home");
  const row = grid(page).getByRole("row", { name });
  await pressUntilFocused(page, "ArrowRight", row, { max: 12 });
  await expect(row).toBeFocused();
}

async function downloadFrom(page: Page, trigger: () => Promise<unknown>): Promise<Download> {
  const [download] = await Promise.all([page.waitForEvent("download"), trigger()]);
  const path = await download.path();
  if (!path) throw new Error("the download has no file on disk");
  const json = JSON.parse(await readFile(path, "utf8")) as CanvasFile;
  return { name: download.suggestedFilename(), path, json };
}

async function importFile(
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
  importLabel = LABELS.en.importCanvas
) {
  await tabTo(page, button(page, importLabel), { max: 40 });
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.keyboard.press("Enter"),
  ]);
  await chooser.setFiles(file);
}

async function openGallery(
  page: Page,
  language: Language,
  viewport: { width: number; height: number }
) {
  if (language === "es") await seedSettings(page, { language: "es" });
  await page.setViewportSize(viewport);
  await page.goto("/canvas");
  await expect(page.getByRole("grid").getByRole("row").first()).toBeVisible();
}

async function boxOf(locator: import("@playwright/test").Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("the element has no bounding box");
  return box;
}

test.describe("Canvas File @wf:canvas-file @sc:canvas.importCanvas @sc:canvas.exportCanvas", () => {
  test("a Canvas exports from its card, imports back as a new Canvas, and re-exports the same file", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await expect(page.getByText("3 canvases", { exact: true })).toBeVisible();
    await capture(page, "canvas-card-export", { around: [rows(page).first()] });

    await focusCard(page, /Map/);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
    const mapUrl = page.url();
    await tabTo(page, button(page, "Back to canvas gallery"), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/canvas$/);

    await focusCard(page, /Map/);
    await tabTo(
      page,
      grid(page)
        .getByRole("row", { name: /Map/ })
        .getByRole("button", { name: LABELS.en.exportCanvas, exact: true }),
      { max: 6 }
    );
    const first = await downloadFrom(page, () => page.keyboard.press("Enter"));
    expect(first.name).toBe("map.canvas.json");
    expect(first.json.format).toBe("maibuk-canvas");
    expect(first.json.title).toBe("Map");
    expect(first.json.doc.nodes.length).toBeGreaterThan(0);
    await expect(page.getByText("Canvas exported", { exact: true })).toBeVisible();

    await importFile(page, first.path);
    await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
    expect(page.url()).not.toBe(mapUrl);
    const importedUrl = page.url();
    await expect(page.getByRole("textbox", { name: "Rename canvas" })).toHaveValue("Map");

    await tabTo(page, button(page, "Back to canvas gallery"), { max: 40 });
    await page.keyboard.press("Enter");
    await expect(page.getByText("4 canvases", { exact: true })).toBeVisible();
    await expect(rows(page)).toHaveCount(4);

    await page.goto(importedUrl);
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Rename canvas" })).toHaveValue("Map");
    await tabTo(page, button(page, LABELS.en.exportCanvas), { max: 80 });
    const second = await downloadFrom(page, () => page.keyboard.press("Enter"));
    expect(second.name).toBe("map.canvas.json");
    expect(second.json).toEqual(first.json);
  });

  test("the open Canvas exports from its header, and the command palette writes the same file", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await focusCard(page, /Map/);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Rename canvas" })).toHaveValue("Map");

    const headerExport = button(page, LABELS.en.exportCanvas);
    await tabTo(page, headerExport, { max: 80 });
    await capture(page, "canvas-header-export", {
      around: [page.locator("header").filter({ has: headerExport })],
    });

    const fromHeader = await downloadFrom(page, () => page.keyboard.press("Enter"));
    expect(fromHeader.name).toBe("map.canvas.json");
    expect(fromHeader.json.title).toBe("Map");
    expect(fromHeader.json.doc.nodes.map((node) => node.id)).toEqual(MAP_NODE_IDS);

    const fromPalette = await downloadFrom(page, () =>
      runPaletteCommand(page, LABELS.en.exportCanvas)
    );
    expect(fromPalette.name).toBe("map.canvas.json");
    expect(fromPalette.json).toEqual(fromHeader.json);
  });

  test("exporting while typing in a Text Box keeps the words just typed @pointer", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await focusCard(page, /Map/);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Rename canvas" })).toHaveValue("Map");

    const storm = page.getByTestId("rf__node-text-storm");
    const editor = page.locator(".react-flow__node-text .ProseMirror");
    await tabTo(page, storm, { max: 60 });
    await page.keyboard.press("F2");
    await expect(editor).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.type(" typed for header");

    const headerExport = await boxOf(button(page, LABELS.en.exportCanvas));
    const fromHeader = await downloadFrom(page, () => clickBox(page, headerExport));
    const headerStorm = fromHeader.json.doc.nodes.find((node) => node.id === "text-storm");
    expect(headerStorm?.html).toContain("typed for header");

    await tabTo(page, storm, { max: 60 });
    await page.keyboard.press("F2");
    await expect(editor).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.type(" typed for palette");

    const fromPalette = await downloadFrom(page, () =>
      runPaletteCommand(page, LABELS.en.exportCanvas)
    );
    const paletteStorm = fromPalette.json.doc.nodes.find((node) => node.id === "text-storm");
    expect(paletteStorm?.html).toContain("typed for header");
    expect(paletteStorm?.html).toContain("typed for palette");
  });

  test("a file that is not JSON, or comes from a newer version, says why and creates nothing", async ({
    page,
  }) => {
    await page.goto("/canvas");
    await expect(page.getByText("3 canvases", { exact: true })).toBeVisible();

    await importFile(page, {
      name: "notes.canvas.json",
      mimeType: "application/json",
      buffer: Buffer.from("this is not json"),
    });
    await expect(page.getByText(/can't be read as a Canvas File/)).toBeVisible();
    await expect(page.getByText("3 canvases", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/canvas$/);

    const future = {
      format: "maibuk-canvas",
      title: "Future",
      doc: { schemaVersion: 9999, nodes: [], edges: [], strokes: [] },
    };
    await importFile(page, {
      name: "future.canvas.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(future)),
    });
    await expect(page.getByText(/comes from a newer version of Maibuk/)).toBeVisible();
    await expect(page.getByText("3 canvases", { exact: true })).toBeVisible();
    await expect(rows(page)).toHaveCount(3);
    await expect(page).toHaveURL(/\/canvas$/);
  });

  test("a file with a Widget shows the Widget notice first, and closing it opens the new Canvas", async ({
    page,
  }) => {
    await page.goto("/canvas");
    const widgetFile = {
      format: "maibuk-canvas",
      title: "Clock board",
      doc: { schemaVersion: CANVAS_SCHEMA_VERSION, nodes: [WIDGET_NODE], edges: [], strokes: [] },
    };
    await importFile(page, {
      name: "clock.canvas.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(widgetFile)),
    });

    const notice = page.getByRole("dialog", { name: "Widgets run code" });
    await expect(notice).toBeVisible();
    await expect(page).toHaveURL(/\/canvas$/);

    await tabTo(page, notice.getByRole("button", { name: "OK", exact: true }), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(notice).toBeHidden();
    await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
    await expect(page.getByRole("textbox", { name: "Rename canvas" })).toHaveValue("Clock board");
  });

  test("the open Canvas header export fits a phone and works by keyboard", async ({ page }) => {
    await openGallery(page, "en", PHONE);
    await focusCard(page, /Map/);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Rename canvas" })).toHaveValue("Map");

    const headerExport = button(page, LABELS.en.exportCanvas);
    await expect(headerExport).toBeVisible();
    await capture(page, "canvas-header-export-phone");
    const box = await boxOf(headerExport);
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);

    await tabTo(page, headerExport, { max: 80 });
    const exported = await downloadFrom(page, () => page.keyboard.press("Enter"));
    expect(exported.name).toBe("map.canvas.json");
  });

  for (const language of ["en", "es"] as const) {
    const labels = LABELS[language];

    test(`${language}: at 1280 wide both gallery labels show beside the title`, async ({
      page,
    }) => {
      await openGallery(page, language, WIDE);
      const importButton = button(page, labels.importCanvas);
      const newButton = button(page, labels.newCanvas);
      if (language === "en") {
        await capture(page, "canvas-gallery-import", { around: [importButton, newButton] });
      }
      await expect(importButton.getByText(labels.importCanvas, { exact: true })).toBeVisible();
      await expect(newButton.getByText(labels.newCanvas, { exact: true })).toBeVisible();
    });

    test(`${language}: at 390 wide both labels hide, both buttons keep their names on one row`, async ({
      page,
    }) => {
      await openGallery(page, language, PHONE);
      if (language === "en") await capture(page, "canvas-gallery-import-phone");
      const importButton = button(page, labels.importCanvas);
      const newButton = button(page, labels.newCanvas);
      await expect(importButton.getByText(labels.importCanvas, { exact: true })).toBeHidden();
      await expect(newButton.getByText(labels.newCanvas, { exact: true })).toBeHidden();
      await expect(importButton).toBeVisible();
      await expect(newButton).toBeVisible();

      const [importBox, newBox, rowBox] = [
        await boxOf(importButton),
        await boxOf(newButton),
        await boxOf(page.getByRole("grid").getByRole("row").first()),
      ];
      expect(Math.abs(importBox.y - newBox.y)).toBeLessThan(1);
      expect(importBox.x + importBox.width).toBeLessThanOrEqual(newBox.x);
      expect(newBox.x + newBox.width).toBeLessThanOrEqual(PHONE.width);
      expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(PHONE.width);
    });

    test(`${language}: the labels appear at ${LABELS_SHOW_AT} wide and stay on one line`, async ({
      page,
    }) => {
      await openGallery(page, language, { width: LABELS_SHOW_AT - 1, height: WIDE.height });
      const importButton = button(page, labels.importCanvas);
      const newButton = button(page, labels.newCanvas);
      const importLabel = importButton.getByText(labels.importCanvas, { exact: true });
      const newLabel = newButton.getByText(labels.newCanvas, { exact: true });
      await expect(importLabel).toBeHidden();

      await page.setViewportSize({ width: LABELS_SHOW_AT, height: WIDE.height });
      await expect(importLabel).toBeVisible();
      await expect(newLabel).toBeVisible();
      expect((await boxOf(importLabel)).height).toBeLessThan(30);
      expect((await boxOf(newLabel)).height).toBeLessThan(30);
      const newBox = await boxOf(newButton);
      expect(newBox.x + newBox.width).toBeLessThanOrEqual(LABELS_SHOW_AT);
    });
  }
});
