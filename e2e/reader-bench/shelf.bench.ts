// Shelf paint (issue #945, #917's budget): how long the Reader Frame takes to
// draw a 500-Document Shelf (the measure is in `shelf-paint.ts`). The runner
// builds Reader's bundle into its source folder first. Two warm-up loads are
// thrown away, then each sample is a fresh page.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "../support/test";
import { paintShelfOnce, prepareShelfFrame } from "./shelf-paint";
import { benchOut } from "./support";

const WARM_UPS = 2;
const SAMPLES = Number(process.env.READER_BENCH_SAMPLES ?? 10);
/** Reader's Frame files; the runner builds `reader.js` into this folder first. */
function frameDir(): string {
  return resolve("plugins/maibuk-reader/assets/ui");
}

/** The Worker's `open` message the runner wrote (see `shelf-open.ts`). */
function openMessage(): { shelf: { entries: unknown[] } } {
  const path = process.env.READER_BENCH_SHELF_OPEN;
  if (!path) throw new Error("READER_BENCH_SHELF_OPEN is required; run `pnpm bench:reader`");
  return JSON.parse(readFileSync(path, "utf8"));
}

test("paints a 500-Document Shelf", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await prepareShelfFrame(page, frameDir());
  const open = openMessage();
  const documents = open.shelf.entries.length;

  const paintMs: number[] = [];
  let cells = 0;
  for (let run = 0; run < WARM_UPS + SAMPLES; run++) {
    const sample = await paintShelfOnce(page, open);
    if (run < WARM_UPS) continue;
    paintMs.push(sample.paintMs);
    cells = sample.cells;
  }
  // Virtualized: far fewer cells than Documents are drawn.
  expect(cells).toBeGreaterThan(0);
  expect(cells).toBeLessThan(documents);
  writeFileSync(
    resolve(benchOut(), "shelf.json"),
    `${JSON.stringify({ documents, warmUps: WARM_UPS, paintMs, cells }, null, 1)}\n`
  );
});
