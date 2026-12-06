import { expect, type Frame, type Locator, type Page } from "@playwright/test";

/**
 * Runs, inside a Canvas Widget's frame, the probes a hostile widget would try:
 * reading the host document, finding Tauri's IPC globals, and calling fetch.
 */
export async function probeWidgetIsolation(iframe: Locator) {
  const frame = await widgetFrame(iframe);
  return frame.evaluate(async () => {
    const globals = window as unknown as Record<string, unknown>;
    let parentDocument: "readable" | "blocked";
    try {
      parentDocument = window.parent.document === null ? "blocked" : "readable";
    } catch {
      parentDocument = "blocked";
    }
    const network = await fetch("https://example.com").then(
      () => "ok" as const,
      () => "failed" as const
    );
    return {
      parentDocument,
      tauriInternals: typeof globals.__TAURI_INTERNALS__,
      tauri: typeof globals.__TAURI__,
      network,
    };
  });
}

/** The Widget frame as a real Frame, for probes and for injected author content. */
async function widgetFrame(iframe: Locator): Promise<Frame> {
  const handle = await iframe.elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error("the Widget frame did not load");
  return frame;
}

const CLICK_COUNTER = "__maibukWidgetInputClicks";

/**
 * Gives the Widget document a labelled input that takes focus whenever the
 * frame does, and counts the clicks the input itself receives. Pointer input
 * belongs in support: the specs stay keyboard-only and the guard scans specs.
 */
export async function installWidgetInput(iframe: Locator): Promise<void> {
  const frame = await widgetFrame(iframe);
  await frame.evaluate((counter) => {
    const input = document.createElement("input");
    input.setAttribute("aria-label", "Name");
    document.body.append(input);
    const globals = window as unknown as Record<string, unknown>;
    globals[counter] = 0;
    window.addEventListener("focus", () => input.focus());
    input.addEventListener("click", () => {
      globals[counter] = (globals[counter] as number) + 1;
    });
  }, CLICK_COUNTER);
}

/** The value typed into the Widget's injected input. */
export async function widgetInputValue(iframe: Locator): Promise<string> {
  const frame = await widgetFrame(iframe);
  return frame.locator('input[aria-label="Name"]').inputValue();
}

/** How many clicks reached the injected input. */
export async function widgetInputClicks(iframe: Locator): Promise<number> {
  const frame = await widgetFrame(iframe);
  return frame.evaluate(
    (counter) =>
      ((window as unknown as Record<string, unknown>)[counter] as number | undefined) ?? 0,
    CLICK_COUNTER
  );
}

/** Writes an item into the Widget frame's localStorage, as the Widget's own code would. */
export async function setWidgetStorageItem(
  iframe: Locator,
  key: string,
  value: string
): Promise<void> {
  const frame = await widgetFrame(iframe);
  await frame.evaluate(([key, value]) => localStorage.setItem(key, value), [key, value] as const);
}

/** Reads an item from the Widget frame's localStorage or sessionStorage. */
export async function widgetStorageItem(
  iframe: Locator,
  key: string,
  kind: "local" | "session" = "local"
): Promise<string | null> {
  const frame = await widgetFrame(iframe);
  return frame.evaluate(
    ([key, kind]) => (kind === "local" ? localStorage : sessionStorage).getItem(key),
    [key, kind] as const
  );
}

/** The computed opacity of a Widget's drag strip, which coarse pointers show without hover. */
export async function widgetDragStripOpacity(node: Locator): Promise<string> {
  return node
    .locator("[data-widget-drag-strip]")
    .evaluate((strip) => getComputedStyle(strip).opacity);
}

/** Centre of a box in the main frame's viewport coordinates. */
async function center(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error(`no visible box for ${locator}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Clicks the injected input's centre through the frame, as an author would. */
export async function clickWidgetInput(iframe: Locator): Promise<void> {
  const frame = await widgetFrame(iframe);
  const at = await center(frame.locator('input[aria-label="Name"]'));
  await iframe.page().mouse.click(at.x, at.y);
}

/** Clicks the button named `name` inside a Widget frame, as a pointer would. */
export async function clickWidgetButton(iframe: Locator, name: string): Promise<void> {
  const frame = await widgetFrame(iframe);
  const at = await center(frame.getByRole("button", { name, exact: true }));
  await iframe.page().mouse.click(at.x, at.y);
}

/** Hovers the node to reveal its strip, then drags the strip by (dx, dy). */
export async function dragWidgetStrip(node: Locator, dx: number, dy: number): Promise<void> {
  const page = node.page();
  const over = await center(node);
  await page.mouse.move(over.x, over.y);
  const from = await center(node.locator("[data-widget-drag-strip]"));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 5 });
  await page.mouse.up();
}

/**
 * Drags the strip, then jumps the pointer `dy` down in one move, so it lands on
 * the frame before the card catches up, as a snap hold or a slow frame leaves it.
 */
export async function dragWidgetStripAhead(node: Locator, dy: number): Promise<void> {
  const page = node.page();
  const over = await center(node);
  await page.mouse.move(over.x, over.y);
  const from = await center(node.locator("[data-widget-drag-strip]"));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 3, { steps: 3 });
  await page.mouse.move(from.x, from.y + dy);
  await page.mouse.move(from.x, from.y + dy + 1);
  await page.mouse.up();
}

/** Drags the Widget frame's centre by (dx, dy). */
export async function dragWidgetFrame(iframe: Locator, dx: number, dy: number): Promise<void> {
  const page = iframe.page();
  const from = await center(iframe);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 5 });
  await page.mouse.up();
}

/** Right-clicks the Widget frame at an offset from its top-left; returns the page point. */
export async function rightClickWidgetFrame(
  iframe: Locator,
  dx: number,
  dy: number
): Promise<{ x: number; y: number }> {
  const box = await iframe.boundingBox();
  if (box === null) throw new Error("the Widget frame has no box");
  const at = { x: box.x + dx, y: box.y + dy };
  await iframe.page().mouse.click(at.x, at.y, { button: "right" });
  return at;
}

/** Wheels over the Widget frame's centre, with the caller holding the modifier. */
export async function wheelWidgetFrame(iframe: Locator, deltaY: number): Promise<void> {
  const page = iframe.page();
  const at = await center(iframe);
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, deltaY);
}

/**
 * Drags an empty spot of the React Flow pane by (dx, dy) in ten steps and
 * checks the moving attribute while the pointer is still down.
 */
export async function panCanvas(page: Page, dx: number, dy: number): Promise<void> {
  const box = await page.locator(".react-flow__pane").boundingBox();
  if (box === null) throw new Error("the Canvas pane has no box");
  const candidates = [
    { x: box.x + 40, y: box.y + 60 },
    { x: box.x + 40, y: box.y + box.height / 2 },
    { x: box.x + box.width - 140, y: box.y + 60 },
  ];
  let from: { x: number; y: number } | undefined;
  for (const candidate of candidates) {
    const empty = await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      return (
        el !== null &&
        el.closest(".react-flow__pane") !== null &&
        el.closest(".nopan, .nodrag") === null
      );
    }, candidate);
    if (empty) {
      from = candidate;
      break;
    }
  }
  if (from === undefined) throw new Error("no empty Canvas pane spot to pan from");
  await expect(page.locator("main[data-canvas-moving]")).toHaveCount(0);
  // The attribute is only live while the viewport moves, so start watching
  // before the drag instead of polling after it has already ended.
  const moving = page.waitForSelector("main[data-canvas-moving]", {
    state: "attached",
    timeout: 3000,
  });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let step = 1; step <= 10; step += 1) {
    await page.mouse.move(from.x + (dx * step) / 10, from.y + (dy * step) / 10);
  }
  await moving;
  await page.mouse.up();
}
