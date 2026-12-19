// @vitest-environment node
import { describe, test } from "vitest";
import { filterRows } from "@/features/data-table/filter";
import { sortRows } from "@/features/data-table/sort";
import type { DataTableColumn, FilterModel, SortState } from "@/features/data-table/types";

interface BenchRow {
  id: string;
  title: string;
  pages: number;
  updatedAt: string;
  status: string;
}

const ROW_COUNT = 100_000;
const WORDS = ["alpha", "beta", "gamma", "delta", "echo", "foxtrot", "golf", "hotel"];
const STATUSES = ["Draft", "Published", "Archived", "Review"];

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatDate(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function buildRows(): BenchRow[] {
  const rng = createRng(0x9e3779b9);
  const epochMs = new Date(2026, 0, 1, 0, 0, 0, 0).getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const rows: BenchRow[] = [];
  for (let i = 0; i < ROW_COUNT; i += 1) {
    const firstWord = WORDS[Math.floor(rng() * WORDS.length)];
    const secondWord = WORDS[Math.floor(rng() * WORDS.length)];
    rows.push({
      id: `bench-row-${i}`,
      title: `${firstWord} ${secondWord} ${i}`,
      pages: Math.floor(rng() * 1000),
      updatedAt: formatDate(epochMs - Math.floor(rng() * 730) * dayMs),
      status: STATUSES[Math.floor(rng() * STATUSES.length)],
    });
  }
  return rows;
}

const rows = buildRows();
const columns: DataTableColumn<BenchRow>[] = [
  { id: "title", kind: "text", value: (row) => row.title },
  { id: "pages", kind: "number", value: (row) => row.pages },
  { id: "updatedAt", kind: "date", value: (row) => row.updatedAt },
  { id: "status", kind: "badge", value: (row) => row.status },
];

const SORT_BY_TITLE: SortState = [{ columnId: "title", direction: "asc" }];
const SORT_BY_STATUS_AND_PAGES: SortState = [
  { columnId: "status", direction: "asc" },
  { columnId: "pages", direction: "desc" },
];
const FILTER_MODEL: FilterModel = {
  search: "alpha",
  columns: {
    status: { kind: "facet", values: ["Draft"] },
    pages: { kind: "number-range", min: 100, max: 500 },
  },
};

describe("data table client mode", () => {
  test("sortRows: text column", async ({ bench }) => {
    await bench("sortRows: text column", () => {
      sortRows(rows, columns, SORT_BY_TITLE, "en");
    }).run();
  });

  test("sortRows: badge then number", async ({ bench }) => {
    await bench("sortRows: badge then number", () => {
      sortRows(rows, columns, SORT_BY_STATUS_AND_PAGES, "en");
    }).run();
  });

  test("filterRows: search, facet, number range", async ({ bench }) => {
    await bench("filterRows: search, facet, number range", () => {
      filterRows(rows, columns, FILTER_MODEL);
    }).run();
  });

  test("filterRows then sortRows", async ({ bench }) => {
    await bench("filterRows then sortRows", () => {
      sortRows(filterRows(rows, columns, FILTER_MODEL), columns, SORT_BY_STATUS_AND_PAGES, "en");
    }).run();
  });
});
