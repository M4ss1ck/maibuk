import type { Page } from "@playwright/test";
import { tabTo } from "../support/keyboard";
import {
  galleryCollection,
  lastZoomKeyPrevented,
  pageZoomState,
  watchZoomKeys,
} from "../support/gallery-layout";
import { ctrlWheelNotches } from "../support/pointer";
import { expect, test } from "../support/test";

const layoutButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const GALLERIES = [
  { name: "Books", route: "/", library: "oneBookThreeChapters" },
  { name: "Notes", route: "/notes", library: "notesWithLinksAndTags" },
  { name: "Canvas", route: "/canvas", library: "canvasWithNodes" },
  { name: "Presentations", route: "/presentations", library: "oneDeckPresentation" },
] as const;

test.describe("the layout button and its keys @wf:gallery-layout-zoom @sc:common.zoomIn @sc:common.zoomOut @sc:galleryLayout.zoomReset", () => {
  test.use({ library: "notesWithLinksAndTags" });

  test("the Notes layout is chosen by keyboard, shown pressed, and kept after a reload", async ({
    page,
  }) => {
    await page.goto("/notes");
    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "cards");

    await tabTo(page, layoutButton(page, "Small cards"));
    await page.keyboard.press("Enter");
    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "small");
    await expect(layoutButton(page, "Small cards")).toHaveAttribute("aria-pressed", "true");

    await tabTo(page, layoutButton(page, "List"));
    await page.keyboard.press(" ");
    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
    await expect(layoutButton(page, "List")).toHaveAttribute("aria-pressed", "true");

    await page.reload();
    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
    await expect(layoutButton(page, "List")).toHaveAttribute("aria-pressed", "true");
  });

  test("Ctrl+wheel over the header steps one layout for a burst of notches @pointer", async ({
    page,
  }) => {
    await page.goto("/notes");
    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "cards");

    await ctrlWheelNotches(page, page.getByRole("heading", { level: 1 }), 5);

    await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "small");
  });
});

for (const gallery of GALLERIES) {
  test.describe(`${gallery.name} keys @wf:gallery-layout-zoom @sc:common.zoomIn @sc:common.zoomOut @sc:galleryLayout.zoomReset`, () => {
    test.use({ library: gallery.library });

    test("page zoom does not fire at either end", async ({ page }) => {
      await page.goto(gallery.route);
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "cards");
      await watchZoomKeys(page);
      const before = await pageZoomState(page);

      await page.keyboard.press("Control+-");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "small");
      await page.keyboard.press("Control+-");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
      await page.keyboard.press("Control+-");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
      expect(await lastZoomKeyPrevented(page)).toBe("true");

      await page.keyboard.press("Control+=");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "small");
      await page.keyboard.press("Control+=");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "cards");
      await page.keyboard.press("Control+=");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "cards");
      expect(await lastZoomKeyPrevented(page)).toBe("true");

      await page.keyboard.press("Control+-");
      await page.keyboard.press("Control+-");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "list");
      await page.keyboard.press("Control+0");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "cards");
      expect(await lastZoomKeyPrevented(page)).toBe("true");
      expect(await pageZoomState(page)).toEqual(before);
    });

    test("each Gallery keeps its own layout after a reload", async ({ page }) => {
      await page.goto(gallery.route);
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "cards");
      await page.keyboard.press("Control+-");
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "small");

      await page.reload();
      await expect(galleryCollection(page)).toHaveAttribute("data-gallery-layout", "small");
    });
  });
}

test.describe("editors keep their own zoom @wf:gallery-layout-zoom @sc:common.zoomIn @sc:editor.zoomReset", () => {
  test.use({ library: "notesWithLinksAndTags" });

  test("the note editor still zooms with Ctrl+= and Ctrl+0", async ({ page }) => {
    await page.goto("/notes");
    const grid = page.getByRole("grid", { name: "Notes" });
    await tabTo(page, grid.getByRole("row").first());
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/notes\/.+/);
    await expect(page.getByRole("textbox", { name: "Text", exact: true })).toBeVisible();
    const zoom = page.getByRole("button", { name: /^\d+%$/ });
    await expect(zoom).toHaveText("100%");

    await page.keyboard.press("Control+=");
    await expect(zoom).toHaveText("110%");
    await page.keyboard.press("Control+0");
    await expect(zoom).toHaveText("100%");
  });
});

test.describe("the Canvas editor keeps its zoom @wf:gallery-layout-zoom @sc:common.zoomIn", () => {
  test.use({ library: "canvasWithNodes" });

  test("Ctrl+= changes the Canvas viewport", async ({ page }) => {
    await page.goto("/canvas");
    await tabTo(page, page.getByRole("grid", { name: "Canvases" }).getByRole("row").first());
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/canvas\/.+/);
    const viewport = page.locator(".react-flow__viewport");
    const before = (await viewport.getAttribute("style")) ?? "";

    await page.keyboard.press("Control+=");
    await expect.poll(async () => (await viewport.getAttribute("style")) ?? "").not.toBe(before);
  });
});
