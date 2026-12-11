import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import { defineNameHelper } from "./support";

export const SHELF_ORIGIN = "https://reader-bench.local";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
};

export async function prepareShelfFrame(target: Page | BrowserContext, dir: string): Promise<void> {
  await target.route(`${SHELF_ORIGIN}/**`, async (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\/+/, "");
    const path = join(dir, name);
    if (!existsSync(path)) return route.fulfill({ status: 404, body: "" });
    await route.fulfill({
      status: 200,
      contentType: CONTENT_TYPES[extname(path)] ?? "application/octet-stream",
      body: readFileSync(path),
    });
  });
  await target.addInitScript(() => {
    const channel = new MessageChannel();
    const ready = new Promise<void>((resolve) => {
      channel.port2.onmessage = (event) => {
        if ((event.data as { kind?: string })?.kind === "ready") resolve();
      };
    });
    const host = window as unknown as {
      maibuk: { port: MessagePort };
      __bench: { port: MessagePort; ready: Promise<void> };
    };
    host.maibuk = { port: channel.port1 };
    host.__bench = { port: channel.port2, ready };
  });
}

export async function paintShelfOnce(
  page: Page,
  open: unknown
): Promise<{ paintMs: number; cells: number }> {
  await page.goto(`${SHELF_ORIGIN}/shelf.html`);
  await defineNameHelper(page);
  return page.evaluate(async (message) => {
    const bench = (window as unknown as { __bench: { port: MessagePort; ready: Promise<void> } })
      .__bench;
    const ready = await Promise.race([
      bench.ready.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 15_000)),
    ]);
    if (!ready) throw new Error("the Shelf Frame never posted ready");
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const started = performance.now();
    bench.port.postMessage(message);
    const deadline = started + 30_000;
    while (document.querySelectorAll('#shelf-root [role="gridcell"]').length === 0) {
      if (performance.now() > deadline) throw new Error("the Shelf drew no cell in 30 s");
      await frame();
    }
    await frame();
    return {
      paintMs: performance.now() - started,
      cells: document.querySelectorAll('#shelf-root [role="gridcell"]').length,
    };
  }, open);
}
