import { test } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { searchLibrary } from "@/features/search/search";
import {
  SEARCH_BENCH_INDEXED_QUERIES,
  SEARCH_BENCH_SCAN_QUERIES,
  searchBenchSaveStatements,
} from "@/test/support/search-bench";

export function registerSearchBenchmarks(db: DatabaseAdapter): void {
  for (const query of SEARCH_BENCH_INDEXED_QUERIES) {
    test(query.name, async ({ bench }) => {
      await bench(query.name, async () => {
        await searchLibrary(db, { query: query.query });
      }).run();
    });
  }

  for (const query of SEARCH_BENCH_SCAN_QUERIES) {
    test(query.name, async ({ bench }) => {
      await bench(query.name, async () => {
        await searchLibrary(db, { query: query.query, regex: query.regex });
      }).run();
    });
  }

  const saveStatements = searchBenchSaveStatements();
  test("added save cost: chapter index write", async ({ bench }) => {
    await bench("added save cost: chapter index write", async () => {
      await db.executeAtomic(saveStatements);
    }).run();
  });
}
