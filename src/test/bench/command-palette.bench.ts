// @vitest-environment node
import { bench, describe } from "vitest";
import { preparePaletteIndex, searchPalette } from "@/features/command-palette/palette-index";
import {
  PALETTE_BENCH_OPEN_BOOK_ID,
  PALETTE_BENCH_QUERIES,
  paletteBenchItems,
} from "@/test/support/palette-bench";

const index = preparePaletteIndex(paletteBenchItems());

describe("command palette", () => {
  for (const q of PALETTE_BENCH_QUERIES) {
    bench(`keystroke: ${JSON.stringify(q)}`, () => {
      searchPalette(index, {
        mode: "library",
        query: q,
        page: "root",
        recent: [],
        openBookId: PALETTE_BENCH_OPEN_BOOK_ID,
      });
    });
  }

  bench("keystroke: chapters page", () => {
    searchPalette(index, {
      mode: "library",
      query: "ch",
      page: "chapters",
      recent: [],
      openBookId: PALETTE_BENCH_OPEN_BOOK_ID,
    });
  });
});
