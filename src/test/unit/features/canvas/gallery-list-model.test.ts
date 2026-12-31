// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { countCanvasFilters, listCanvases } from "@/features/canvas/gallery-list-model";
import {
  DEFAULT_CANVAS_FILTERS,
  normalizeCanvasFilters,
  type CanvasFilters,
} from "@/features/settings/types";
import type { Canvas, CanvasNode } from "@/features/canvas/types";
import { createDefaultCanvasDoc } from "@/features/canvas/types";
import type { CanvasSort } from "@/features/gallery";

const day = (dayOfMonth: number, hours = 12, minutes = 0, seconds = 0) =>
  new Date(2026, 4, dayOfMonth, hours, minutes, seconds).getTime() / 1000;

function canvas(title: string, extra: Partial<Canvas> = {}, nodes: CanvasNode[] = []): Canvas {
  return {
    id: title || extra.id || "untitled",
    title,
    doc: { ...createDefaultCanvasDoc(), nodes },
    pinned: false,
    order: 0,
    createdAt: 1,
    updatedAt: 1,
    contentUpdatedAt: day(10),
    sizeBytes: 0,
    ...extra,
  };
}

const textBox = (html: string): CanvasNode => ({
  id: "t",
  kind: "text",
  position: { x: 0, y: 0 },
  html,
});

const titles = (
  canvases: Canvas[],
  {
    search = "",
    sort = "date-desc",
    ...filters
  }: Partial<CanvasFilters> & { search?: string; sort?: CanvasSort } = {}
) =>
  listCanvases(canvases, {
    search,
    sort,
    language: "en",
    filters: { ...DEFAULT_CANVAS_FILTERS, ...filters },
  }).map((entry) => entry.title);

describe("listCanvases Sort", () => {
  const canvases = [
    canvas("Beta", { contentUpdatedAt: day(3), updatedAt: day(20), order: 0 }),
    canvas("Alpha", { contentUpdatedAt: day(1), order: 1 }),
    canvas("Zulu", { contentUpdatedAt: day(2), order: 2, pinned: true }),
    canvas("Delta", { contentUpdatedAt: day(4), order: 3, pinned: true }),
    canvas("", { id: "blank", contentUpdatedAt: day(5), order: 4 }),
  ];

  it.each([
    ["title-asc", ["Delta", "Zulu", "", "Alpha", "Beta"]],
    ["title-desc", ["Zulu", "Delta", "", "Beta", "Alpha"]],
    ["date-desc", ["Delta", "Zulu", "", "Beta", "Alpha"]],
    ["date-asc", ["Zulu", "Delta", "Alpha", "Beta", ""]],
  ] as const)("keeps Pinned Canvases first under %s", (sort, expected) => {
    expect(titles(canvases, { sort })).toEqual(expected);
  });

  it("sorts by size in bytes, largest first", () => {
    const sized = [
      canvas("Small", { sizeBytes: 10, order: 0 }),
      canvas("Big", { sizeBytes: 900, order: 1 }),
    ];
    expect(titles(sized, { sort: "size-desc" })).toEqual(["Big", "Small"]);
  });

  it("sorts by the number of Nodes", () => {
    const counted = [
      canvas("Few", { order: 0 }, [textBox("<p>a</p>")]),
      canvas("Many", { order: 1 }, [textBox("<p>a</p>"), textBox("<p>b</p>")]),
    ];
    expect(titles(counted, { sort: "nodes-desc" })).toEqual(["Many", "Few"]);
    expect(titles(counted, { sort: "nodes-asc" })).toEqual(["Few", "Many"]);
  });
});

describe("listCanvases search and Filter", () => {
  const canvases = [
    canvas("Harbor map", { contentUpdatedAt: day(10, 0, 0, 0), order: 0 }),
    canvas("Cast", { contentUpdatedAt: day(12, 23, 59, 59), order: 1 }, [
      textBox("<p>The lighthouse keeper</p>"),
      {
        id: "l",
        kind: "label",
        position: { x: 0, y: 0 },
        text: "marooned",
      } as CanvasNode,
    ]),
    canvas("Later", { contentUpdatedAt: day(13, 0, 0, 0), order: 2 }),
  ];
  const sort = "date-asc" as const;

  it("returns every Canvas for an empty or blank query", () => {
    expect(titles(canvases, { sort, search: "  ", searchTextBoxes: true })).toEqual([
      "Harbor map",
      "Cast",
      "Later",
    ]);
  });

  it("matches titles regardless of case", () => {
    expect(titles(canvases, { search: "HARBOR" })).toEqual(["Harbor map"]);
  });

  it("looks inside Text Boxes only with the switch on", () => {
    expect(titles(canvases, { search: "lighthouse" })).toEqual([]);
    expect(titles(canvases, { search: "Lighthouse", searchTextBoxes: true })).toEqual(["Cast"]);
  });

  it("never matches a Canvas Label", () => {
    expect(titles(canvases, { search: "marooned", searchTextBoxes: true })).toEqual([]);
  });

  it("includes both ends of the Last Edited range as whole local days", () => {
    expect(titles(canvases, { sort, dateFrom: "2026-05-10", dateTo: "2026-05-12" })).toEqual([
      "Harbor map",
      "Cast",
    ]);
    expect(titles(canvases, { sort, dateFrom: "2026-05-13" })).toEqual(["Later"]);
  });

  it("counts both dates and the switch, not the panel", () => {
    expect(countCanvasFilters(DEFAULT_CANVAS_FILTERS)).toBe(0);
    expect(
      countCanvasFilters({
        dateFrom: "2026-05-10",
        dateTo: "2026-05-12",
        searchTextBoxes: true,
        showAdvanced: true,
      })
    ).toBe(3);
  });
});

describe("persisted Canvas Sort and Filter", () => {
  it("falls back for unknown or malformed values", () => {
    expect(normalizeCanvasFilters(null)).toEqual(DEFAULT_CANVAS_FILTERS);
    expect(
      normalizeCanvasFilters({ dateFrom: 3, dateTo: "2026-05-12", searchTextBoxes: "yes" })
    ).toEqual({ ...DEFAULT_CANVAS_FILTERS, dateTo: "2026-05-12" });
  });
});
