import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Worker as PlaywrightWorker } from "@playwright/test";
import { installFilePicker } from "../support/file-picker";
import { expect, test } from "../support/test";
import { armHostCommand, benchOut, focusDocument, openReader, pageIndicator } from "./support";

const PDF = "large-document.pdf";
const PDF_PAGES = 96;
const MODE = process.env.READER_BENCH_SPIKE_MODE;
if (MODE !== "nested" && MODE !== "inline") {
  throw new Error(
    "Run the spike with `pnpm bench:reader --spike`, which sets READER_BENCH_SPIKE_MODE"
  );
}

const INSTALL_PROBE = () => {
  const state = { armed: false, lags: [] as number[], last: performance.now() };
  (globalThis as unknown as { __readerSpike: typeof state }).__readerSpike = state;
  setInterval(() => {
    const now = performance.now();
    if (state.armed) state.lags.push(now - state.last - 5);
    state.last = now;
  }, 5);
};

test.describe("threading spike", () => {
  test.use({
    plugins: ["maibuk-reader"],
    pluginApprovals: [{ pluginId: "maibuk-reader", granted: ["files:pick", "clipboard"] }],
    builtInPlugins: [{ id: "maibuk-reader" }],
  });

  test("parse the 50 MB PDF and sample the Plugin Worker's stall", async ({ page }) => {
    const pdfPath = process.env.READER_BENCH_PDF;
    if (!pdfPath) throw new Error("READER_BENCH_PDF is required");
    await installFilePicker(page, [
      { name: PDF, path: pdfPath, type: "application/pdf", served: true },
    ]);

    const blobWorkers: string[] = [];
    let pluginWorker: PlaywrightWorker | null = null;
    page.on("worker", (worker) => {
      if (!worker.url().startsWith("blob:")) return;
      blobWorkers.push(worker.url());
      if (pluginWorker === null) pluginWorker = worker;
    });

    await page.goto("/");
    await openReader(page);
    const plugin = pluginWorker as PlaywrightWorker | null;
    if (plugin === null) throw new Error("no Plugin Worker was seen on the Shelf");
    await plugin.evaluate(INSTALL_PROBE);
    if (MODE === "inline") {
      await plugin.evaluate(() => {
        (globalThis as Record<string, unknown>).__maibukDebugPdfCoreInline = true;
      });
    }

    await armHostCommand(page, "Open file…");
    await plugin.evaluate(() => {
      (
        globalThis as unknown as { __readerSpike: { armed: boolean; lags: number[] } }
      ).__readerSpike.lags = [];
      (globalThis as unknown as { __readerSpike: { armed: boolean } }).__readerSpike.armed = true;
    });
    const started = await page.evaluate(() => performance.now());
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plugin\/maibuk-reader\/reader$/);
    await focusDocument(page);
    await expect(pageIndicator(page)).toContainText(`1 of ${PDF_PAGES}`, { timeout: 120_000 });
    const firstPageMs = (await page.evaluate(() => performance.now())) - started;
    const lags = await plugin.evaluate(() => {
      const state = (globalThis as unknown as { __readerSpike: { armed: boolean; lags: number[] } })
        .__readerSpike;
      state.armed = false;
      return state.lags;
    });

    writeFileSync(
      resolve(benchOut(), `spike-${MODE}.json`),
      `${JSON.stringify(
        { mode: MODE, firstPageMs, lagMs: lags, blobWorkers, inlineFlagSet: MODE === "inline" },
        null,
        1
      )}\n`
    );
  });
});
