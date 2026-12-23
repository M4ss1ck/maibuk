import { describe, expect, it } from "vitest";
import { compareValues, sortRows } from "@/features/data-table/sort";
import type { DataTableColumn, SortState } from "@/features/data-table/types";

interface BookRow {
  id: string;
  title?: string;
  group?: string;
  pages?: number | null;
  due?: string | number;
  active?: boolean;
}

const columns: DataTableColumn<BookRow>[] = [
  { id: "title", kind: "text", value: (row) => row.title },
  { id: "group", kind: "text", value: (row) => row.group },
  { id: "pages", kind: "number", value: (row) => row.pages },
  { id: "due", kind: "date", value: (row) => row.due },
  { id: "active", kind: "boolean", value: (row) => row.active },
  { id: "custom", kind: "custom" },
];

function ids(results: BookRow[]): string[] {
  return results.map((row) => row.id);
}

describe("compareValues", () => {
  it.each(["number", "bytes", "duration", "progress"] as const)(
    "compares %s values numerically",
    (kind) => {
      expect(compareValues(2, 10, kind, "en")).toBeLessThan(0);
      expect(compareValues(10, 2, kind, "en")).toBeGreaterThan(0);
      expect(compareValues(3, 3, kind, "en")).toBe(0);
    }
  );

  it("compares text with a numeric collator", () => {
    expect(compareValues("item 2", "item 10", "text", "en")).toBeLessThan(0);
    expect(compareValues("item 10", "item 2", "text", "en")).toBeGreaterThan(0);
    expect(compareValues("Item", "item", "text", "en")).toBe(0);
  });

  it("uses Spanish order where ñ follows n", () => {
    expect(compareValues("n", "ñ", "text", "es")).toBeLessThan(0);
    expect(compareValues("ñ", "n", "text", "es")).toBeGreaterThan(0);
    expect(compareValues("n", "o", "text", "es")).toBeLessThan(0);
  });

  it.each(["date", "datetime", "relative-time"] as const)(
    "compares %s values as epoch milliseconds from numbers and ISO strings",
    (kind) => {
      expect(compareValues("1970-01-01T00:00:00.000Z", 86_400_000, kind, "en")).toBeLessThan(0);
      expect(compareValues(86_400_000, "1970-01-01T00:00:00.000Z", kind, "en")).toBeGreaterThan(0);
      expect(compareValues(0, "1970-01-01T00:00:00.000Z", kind, "en")).toBe(0);
    }
  );

  it("sorts false before true", () => {
    expect(compareValues(false, true, "boolean", "en")).toBeLessThan(0);
    expect(compareValues(true, false, "boolean", "en")).toBeGreaterThan(0);
    expect(compareValues(false, false, "boolean", "en")).toBe(0);
  });
});

describe("sortRows", () => {
  it("sorts text with numeric collation so item 2 comes before item 10", () => {
    const rows: BookRow[] = [
      { id: "ten", title: "item 10" },
      { id: "two", title: "item 2" },
      { id: "one", title: "item 1" },
    ];
    expect(ids(sortRows(rows, columns, [{ columnId: "title", direction: "asc" }], "en"))).toEqual([
      "one",
      "two",
      "ten",
    ]);
  });

  it("sorts numbers numerically", () => {
    const rows: BookRow[] = [
      { id: "ten", pages: 10 },
      { id: "two", pages: 2 },
      { id: "hundred", pages: 100 },
    ];
    expect(ids(sortRows(rows, columns, [{ columnId: "pages", direction: "asc" }], "en"))).toEqual([
      "two",
      "ten",
      "hundred",
    ]);
  });

  it("sorts Spanish text with ñ after n", () => {
    const rows: BookRow[] = [
      { id: "o", title: "o" },
      { id: "enie", title: "ñ" },
      { id: "ene", title: "n" },
      { id: "a", title: "a" },
    ];
    expect(ids(sortRows(rows, columns, [{ columnId: "title", direction: "asc" }], "es"))).toEqual([
      "a",
      "ene",
      "enie",
      "o",
    ]);
  });

  it("sorts dates from ISO strings and epoch milliseconds together", () => {
    const rows: BookRow[] = [
      { id: "jan3", due: 172_800_000 },
      { id: "jan2-iso", due: "1970-01-02T00:00:00.000Z" },
      { id: "jan1", due: 0 },
      { id: "jan2-epoch", due: 86_400_000 },
    ];
    expect(ids(sortRows(rows, columns, [{ columnId: "due", direction: "asc" }], "en"))).toEqual([
      "jan1",
      "jan2-iso",
      "jan2-epoch",
      "jan3",
    ]);
  });

  it("sorts booleans false before true and reverses on desc", () => {
    const rows: BookRow[] = [
      { id: "t1", active: true },
      { id: "f1", active: false },
      { id: "t2", active: true },
      { id: "f2", active: false },
    ];
    expect(ids(sortRows(rows, columns, [{ columnId: "active", direction: "asc" }], "en"))).toEqual([
      "f1",
      "f2",
      "t1",
      "t2",
    ]);
    expect(ids(sortRows(rows, columns, [{ columnId: "active", direction: "desc" }], "en"))).toEqual(
      ["t1", "t2", "f1", "f2"]
    );
  });

  it("breaks ties with the next sort entry", () => {
    const rows: BookRow[] = [
      { id: "a-z", group: "A", title: "z" },
      { id: "b-b", group: "B", title: "b" },
      { id: "a-a", group: "A", title: "a" },
    ];
    const sort: SortState = [
      { columnId: "group", direction: "asc" },
      { columnId: "title", direction: "asc" },
    ];
    expect(ids(sortRows(rows, columns, sort, "en"))).toEqual(["a-a", "a-z", "b-b"]);
  });

  it("reverses the chosen direction on desc", () => {
    const rows: BookRow[] = [
      { id: "one", pages: 1 },
      { id: "three", pages: 3 },
      { id: "two", pages: 2 },
    ];
    expect(ids(sortRows(rows, columns, [{ columnId: "pages", direction: "desc" }], "en"))).toEqual([
      "three",
      "two",
      "one",
    ]);
  });

  it("sorts undefined, null, and invalid values last in both directions", () => {
    const rows: BookRow[] = [
      { id: "three", pages: 3 },
      { id: "missing", pages: undefined },
      { id: "one", pages: 1 },
      { id: "null", pages: null },
      { id: "two", pages: 2 },
    ];
    expect(ids(sortRows(rows, columns, [{ columnId: "pages", direction: "asc" }], "en"))).toEqual([
      "one",
      "two",
      "three",
      "missing",
      "null",
    ]);
    expect(ids(sortRows(rows, columns, [{ columnId: "pages", direction: "desc" }], "en"))).toEqual([
      "three",
      "two",
      "one",
      "missing",
      "null",
    ]);
    const dateRows: BookRow[] = [
      { id: "valid", due: 0 },
      { id: "invalid", due: "not a date" },
      { id: "later", due: 86_400_000 },
    ];
    expect(
      ids(sortRows(dateRows, columns, [{ columnId: "due", direction: "desc" }], "en"))
    ).toEqual(["later", "valid", "invalid"]);
  });

  it("is stable for equal values in both directions", () => {
    const rows: BookRow[] = [
      { id: "b", title: "b" },
      { id: "a1", title: "a" },
      { id: "a2", title: "a" },
    ];
    expect(ids(sortRows(rows, columns, [{ columnId: "title", direction: "asc" }], "en"))).toEqual([
      "a1",
      "a2",
      "b",
    ]);
    expect(ids(sortRows(rows, columns, [{ columnId: "title", direction: "desc" }], "en"))).toEqual([
      "b",
      "a1",
      "a2",
    ]);
  });

  it("skips unknown columns and columns that cannot be sorted", () => {
    const rows: BookRow[] = [
      { id: "two", pages: 2 },
      { id: "one", pages: 1 },
      { id: "three", pages: 3 },
    ];
    const sort: SortState = [
      { columnId: "custom", direction: "desc" },
      { columnId: "ghost", direction: "desc" },
      { columnId: "pages", direction: "asc" },
    ];
    expect(ids(sortRows(rows, columns, sort, "en"))).toEqual(["one", "two", "three"]);
    expect(ids(sortRows(rows, columns, [{ columnId: "custom", direction: "desc" }], "en"))).toEqual(
      ["two", "one", "three"]
    );
  });

  it("returns a new array and leaves the input untouched", () => {
    const rows: BookRow[] = [
      { id: "two", pages: 2 },
      { id: "one", pages: 1 },
    ];
    const original = rows.map((row) => ({ ...row }));
    const result = sortRows(rows, columns, [{ columnId: "pages", direction: "asc" }], "en");
    expect(result).not.toBe(rows);
    expect(ids(result)).toEqual(["one", "two"]);
    expect(rows).toEqual(original);
  });
});
