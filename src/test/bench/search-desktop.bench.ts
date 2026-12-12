import { describe, test, vi } from "vitest";
import { registerSearchBenchmarks } from "@/test/bench/search-bench-case";

const mockGetDatabase = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
}));

const { requestSearchRebuild } = await import("@/features/search/rebuild");
const { createSearchBenchEngine, seedSearchBench } = await import("@/test/support/search-bench");

const engine = await createSearchBenchEngine("desktop");
await seedSearchBench(engine.db);

describe("Library Search (desktop)", () => {
  registerSearchBenchmarks(engine.db);

  test("full rebuild: library", async ({ bench }) => {
    await bench("full rebuild: library", async () => {
      mockGetDatabase.mockResolvedValue(engine.db);
      await requestSearchRebuild();
    }).run({ iterations: 1, time: 1, warmupTime: 0, warmupIterations: 0 });
  });
});
