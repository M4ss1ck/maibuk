import { describe, expect, it } from "vitest";
import {
  activeFilterCount,
  emptyFilterModel,
  facetCounts,
  filterRows,
  normalizeSearchText,
  parseFilterModel,
  serializeFilterModel,
  toManualQuery,
} from "@/features/data-table/filter";
import type { DataTableColumn, FilterModel, SortState } from "@/features/data-table/types";

interface BookRow {
  id: string;
  title?: string;
  author?: string;
  pages?: number | null;
  updatedAt?: string | number;
  status?: string;
  favorite?: boolean;
  note?: string;
}

const rows: BookRow[] = [
  {
    id: "one",
    title: "Árbol de invierno",
    author: "García Márquez",
    pages: 50,
    updatedAt: 0,
    status: "Draft",
    favorite: false,
  },
  {
    id: "two",
    title: "Noche en el puerto",
    author: "Isabel Allende",
    pages: 100,
    updatedAt: 86_400_000,
    status: "Published",
    favorite: true,
  },
  {
    id: "three",
    title: "Cien años de soledad",
    author: "García Márquez",
    pages: 200,
    updatedAt: "1970-01-03T00:00:00.000Z",
    status: "Archived",
    favorite: false,
  },
  {
    id: "four",
    title: "El otoño del patriarca",
    author: "Gabriel García Márquez",
    pages: 300,
    updatedAt: 172_800_000,
    status: "Draft",
    favorite: true,
  },
  {
    id: "five",
    title: "Rayuela",
    author: "Julio Cortázar",
    pages: 500,
    updatedAt: "1970-01-04T00:00:00.000Z",
    status: "Published",
    favorite: false,
  },
  {
    id: "six",
    title: "Sin páginas",
    author: "Anónimo",
    pages: undefined,
    updatedAt: "not a date",
    status: undefined,
    favorite: undefined,
  },
];

const columns: DataTableColumn<BookRow>[] = [
  { id: "title", kind: "text", value: (row) => row.title },
  { id: "author", kind: "text", value: (row) => row.author, searchable: false },
  { id: "pages", kind: "number", value: (row) => row.pages },
  { id: "updatedAt", kind: "date", value: (row) => row.updatedAt },
  { id: "status", kind: "badge", value: (row) => row.status },
  { id: "favorite", kind: "boolean", value: (row) => row.favorite },
  { id: "note", kind: "custom" },
];

function ids(results: Array<{ id: string }>): string[] {
  return results.map((row) => row.id);
}

function model(overrides: Partial<FilterModel> = {}): FilterModel {
  return { search: "", columns: {}, ...overrides };
}

describe("filter model", () => {
  it("starts empty", () => {
    expect(emptyFilterModel()).toEqual({ search: "", columns: {} });
  });

  it("counts the search and each active column filter", () => {
    expect(activeFilterCount(emptyFilterModel())).toBe(0);
    expect(activeFilterCount({ search: "   ", columns: {} })).toBe(0);
    expect(activeFilterCount({ search: "tree", columns: {} })).toBe(1);
    expect(
      activeFilterCount({
        search: "tree",
        columns: {
          title: { kind: "text", text: "arbol" },
          blank: { kind: "text", text: "  " },
          pages: { kind: "number-range", min: 0 },
          open: { kind: "number-range", max: undefined },
          dates: { kind: "date-range", from: "1970-01-01T00:00:00.000Z" },
          emptyDates: { kind: "date-range" },
          status: { kind: "facet", values: ["Draft"] },
          emptyFacet: { kind: "facet", values: [] },
        },
      })
    ).toBe(5);
  });

  it("normalizes case and accents out of search text", () => {
    expect(normalizeSearchText("Árbol")).toBe("arbol");
    expect(normalizeSearchText("ÑANDÚ")).toBe("nandu");
    expect(normalizeSearchText("Café")).toBe("cafe");
  });

  it("round-trips through JSON", () => {
    const filter: FilterModel = {
      search: "sol",
      columns: {
        title: { kind: "text", text: "cien" },
        pages: { kind: "number-range", min: 100, max: 300 },
        updatedAt: { kind: "date-range", from: "1970-01-01T00:00:00.000Z" },
        status: { kind: "facet", values: ["Draft", "Published"] },
      },
    };
    const serialized = serializeFilterModel(filter);
    expect(JSON.parse(serialized)).toEqual(filter);
    expect(parseFilterModel(serialized)).toEqual(filter);
    expect(parseFilterModel(filter)).toEqual(filter);
  });

  it("returns the empty filter model for garbage", () => {
    const empty = { search: "", columns: {} };
    expect(parseFilterModel("not json")).toEqual(empty);
    expect(parseFilterModel("null")).toEqual(empty);
    expect(parseFilterModel("42")).toEqual(empty);
    expect(parseFilterModel("[]")).toEqual(empty);
    expect(parseFilterModel(null)).toEqual(empty);
    expect(parseFilterModel(42)).toEqual(empty);
    expect(parseFilterModel([])).toEqual(empty);
    expect(parseFilterModel(undefined)).toEqual(empty);
    expect(parseFilterModel({ search: 42, columns: [] })).toEqual(empty);
  });

  it("drops column filters with an unknown or malformed shape", () => {
    const parsed = parseFilterModel({
      search: "x",
      columns: {
        title: { kind: "text", text: "ok" },
        pages: { kind: "number-range", min: 1, max: 10 },
        updatedAt: { kind: "date-range", from: "1970-01-01T00:00:00.000Z" },
        status: { kind: "facet", values: ["Draft"] },
        unknownKind: { kind: "stars", value: 5 },
        badText: { kind: "text", text: 5 },
        badRange: { kind: "number-range", min: "1" },
        badDate: { kind: "date-range", to: 10 },
        badFacet: { kind: "facet", values: "Draft" },
        badFacetItem: { kind: "facet", values: ["Draft", 2] },
        notAnObject: "nope",
      },
    });
    expect(parsed).toEqual({
      search: "x",
      columns: {
        title: { kind: "text", text: "ok" },
        pages: { kind: "number-range", min: 1, max: 10 },
        updatedAt: { kind: "date-range", from: "1970-01-01T00:00:00.000Z" },
        status: { kind: "facet", values: ["Draft"] },
      },
    });
  });
});

describe("filterRows", () => {
  it("returns the rows in their original order when no filter is active", () => {
    expect(filterRows(rows, columns, emptyFilterModel())).toEqual(rows);
  });

  it("searches searchable columns case and accent insensitively", () => {
    expect(ids(filterRows(rows, columns, model({ search: "ARBOL" })))).toEqual(["one"]);
    expect(ids(filterRows(rows, columns, model({ search: "  árbol " })))).toEqual(["one"]);
    expect(ids(filterRows(rows, columns, model({ search: "cien años" })))).toEqual(["three"]);
  });

  it("ignores a column that is not searchable", () => {
    expect(ids(filterRows(rows, columns, model({ search: "garcia" })))).toEqual([]);
    expect(ids(filterRows(rows, columns, model({ search: "allende" })))).toEqual([]);
  });

  it("searches badge and link columns by default and honours an explicit searchable flag", () => {
    expect(ids(filterRows(rows, columns, model({ search: "draft" })))).toEqual(["one", "four"]);
    const linkColumns: DataTableColumn<BookRow>[] = [
      { id: "link", kind: "link", value: (row) => `book-${row.id}` },
    ];
    expect(ids(filterRows(rows, linkColumns, model({ search: "book-three" })))).toEqual(["three"]);
    const flaggedColumns: DataTableColumn<BookRow>[] = [
      ...columns,
      { id: "count", kind: "number", value: (row) => row.pages, searchable: true },
    ];
    expect(ids(filterRows(rows, flaggedColumns, model({ search: "500" })))).toEqual(["five"]);
  });

  it("filters a text column by normalized substring", () => {
    const filter = model({ columns: { title: { kind: "text", text: "otoño" } } });
    expect(ids(filterRows(rows, columns, filter))).toEqual(["four"]);
    const accentFree = model({ columns: { title: { kind: "text", text: "OTONO" } } });
    expect(ids(filterRows(rows, columns, accentFree))).toEqual(["four"]);
    const blank = model({ columns: { title: { kind: "text", text: "   " } } });
    expect(filterRows(rows, columns, blank)).toEqual(rows);
  });

  it("filters a number column with closed and open ended inclusive ranges", () => {
    const closed = model({ columns: { pages: { kind: "number-range", min: 100, max: 300 } } });
    expect(ids(filterRows(rows, columns, closed))).toEqual(["two", "three", "four"]);
    const minOnly = model({ columns: { pages: { kind: "number-range", min: 300 } } });
    expect(ids(filterRows(rows, columns, minOnly))).toEqual(["four", "five"]);
    const maxOnly = model({ columns: { pages: { kind: "number-range", max: 100 } } });
    expect(ids(filterRows(rows, columns, maxOnly))).toEqual(["one", "two"]);
    const empty = model({ columns: { pages: { kind: "number-range" } } });
    expect(filterRows(rows, columns, empty)).toEqual(rows);
  });

  it("rejects missing and non-numeric values when a number bound is set", () => {
    const pageRows = [
      { id: "numeric", pages: 5 },
      { id: "missing", pages: undefined },
      { id: "nan", pages: Number.NaN },
      { id: "string", pages: "10" },
    ];
    const pageColumns: DataTableColumn<(typeof pageRows)[number]>[] = [
      { id: "pages", kind: "number", value: (row) => row.pages },
    ];
    const filter = model({ columns: { pages: { kind: "number-range", min: 0 } } });
    expect(ids(filterRows(pageRows, pageColumns, filter))).toEqual(["numeric"]);
  });

  it("filters a date column by ISO and epoch bounds inclusively", () => {
    const closed = model({
      columns: {
        updatedAt: {
          kind: "date-range",
          from: "1970-01-02T00:00:00.000Z",
          to: "1970-01-03T00:00:00.000Z",
        },
      },
    });
    expect(ids(filterRows(rows, columns, closed))).toEqual(["two", "three", "four"]);
    const fromEpoch = model({
      columns: {
        updatedAt: { kind: "date-range", from: "1970-01-03T00:00:00.000Z" },
      },
    });
    expect(ids(filterRows(rows, columns, fromEpoch))).toEqual(["three", "four", "five"]);
    const toEpoch = model({
      columns: {
        updatedAt: { kind: "date-range", to: "1970-01-02T00:00:00.000Z" },
      },
    });
    expect(ids(filterRows(rows, columns, toEpoch))).toEqual(["one", "two"]);
  });

  it("keeps an invalid date row only when no date bound is set", () => {
    const unbound = model({ columns: { updatedAt: { kind: "date-range" } } });
    expect(ids(filterRows(rows, columns, unbound))).toEqual(ids(rows));
    const bound = model({
      columns: { updatedAt: { kind: "date-range", to: "1970-12-31T00:00:00.000Z" } },
    });
    expect(ids(filterRows(rows, columns, bound))).toEqual(["one", "two", "three", "four", "five"]);
  });

  it("filters a facet column by its string values", () => {
    const draft = model({ columns: { status: { kind: "facet", values: ["Draft"] } } });
    expect(ids(filterRows(rows, columns, draft))).toEqual(["one", "four"]);
    const multiple = model({
      columns: { status: { kind: "facet", values: ["Draft", "Archived"] } },
    });
    expect(ids(filterRows(rows, columns, multiple))).toEqual(["one", "three", "four"]);
    const none = model({ columns: { status: { kind: "facet", values: [] } } });
    expect(filterRows(rows, columns, none)).toEqual(rows);
    const favorite = model({ columns: { favorite: { kind: "facet", values: ["true"] } } });
    expect(ids(filterRows(rows, columns, favorite))).toEqual(["two", "four"]);
  });

  it("ignores a column filter for a column that cannot be filtered", () => {
    const filter = model({ columns: { note: { kind: "text", text: "anything" } } });
    expect(filterRows(rows, columns, filter)).toEqual(rows);
  });

  it("ignores a column filter for an unknown column", () => {
    const filter = model({ columns: { missing: { kind: "text", text: "anything" } } });
    expect(filterRows(rows, columns, filter)).toEqual(rows);
  });

  it("requires both the search and every column filter to pass", () => {
    const filter = model({
      search: "o",
      columns: {
        status: { kind: "facet", values: ["Draft"] },
        pages: { kind: "number-range", min: 100 },
      },
    });
    expect(ids(filterRows(rows, columns, filter))).toEqual(["four"]);
  });
});

describe("facetCounts", () => {
  it("counts facet values over the rows that pass every filter except the column's own", () => {
    const filter = model({
      columns: {
        status: { kind: "facet", values: ["Draft"] },
        pages: { kind: "number-range", min: 100 },
      },
    });
    expect(facetCounts(rows, columns, filter, "status")).toEqual([
      { value: "Published", count: 2 },
      { value: "Archived", count: 1 },
      { value: "Draft", count: 1 },
    ]);
  });

  it("skips rows without a value and sorts by count then value", () => {
    expect(facetCounts(rows, columns, emptyFilterModel(), "status")).toEqual([
      { value: "Draft", count: 2 },
      { value: "Published", count: 2 },
      { value: "Archived", count: 1 },
    ]);
  });

  it("applies the search string to facet counts", () => {
    const filter = model({ search: "cien" });
    expect(facetCounts(rows, columns, filter, "status")).toEqual([{ value: "Archived", count: 1 }]);
  });

  it("returns no counts for an unknown column", () => {
    expect(facetCounts(rows, columns, emptyFilterModel(), "ghost")).toEqual([]);
  });
});

describe("toManualQuery", () => {
  it("returns a JSON-safe deep copy of the manual query", () => {
    const filter: FilterModel = {
      search: "sol",
      columns: {
        status: { kind: "facet", values: ["Draft"] },
        pages: { kind: "number-range", min: 100 },
        updatedAt: {
          kind: "date-range",
          from: "1970-01-01T00:00:00.000Z",
          to: "1970-12-31T00:00:00.000Z",
        },
        title: { kind: "text", text: "cien" },
      },
    };
    const sort: SortState = [{ columnId: "title", direction: "asc" }];
    const range = { start: 0, end: 25 };
    const query = toManualQuery({ sort, filter, range });

    expect(query).toEqual({ sort, filter, range: { start: 0, end: 25 } });
    expect(JSON.parse(JSON.stringify(query))).toEqual(query);

    sort.push({ columnId: "pages", direction: "desc" });
    filter.search = "changed";
    filter.columns.status = { kind: "facet", values: ["Published"] };
    range.end = 50;
    expect(query.sort).toEqual([{ columnId: "title", direction: "asc" }]);
    expect(query.filter.search).toBe("sol");
    expect(query.filter.columns.status).toEqual({ kind: "facet", values: ["Draft"] });
    expect(query.range).toEqual({ start: 0, end: 25 });
  });

  it("omits range when it is not supplied", () => {
    const query = toManualQuery({ sort: [], filter: emptyFilterModel() });
    expect(query).toEqual({ sort: [], filter: { search: "", columns: {} } });
    expect("range" in query).toBe(false);
  });

  it("drives client mode and a manual query with the same filter model", () => {
    const filter: FilterModel = {
      search: "o",
      columns: {
        status: { kind: "facet", values: ["Draft", "Published"] },
        pages: { kind: "number-range", min: 100 },
        updatedAt: { kind: "date-range", to: "1970-01-03T00:00:00.000Z" },
      },
    };
    const sort: SortState = [{ columnId: "pages", direction: "desc" }];
    const query = toManualQuery({ sort, filter, range: { start: 0, end: 2 } });
    const transported = JSON.parse(JSON.stringify(query)) as typeof query;
    const clientRows = filterRows(rows, columns, filter);
    const manualRows = filterRows(rows, columns, parseFilterModel(transported.filter));
    expect(ids(clientRows)).toEqual(["two", "four"]);
    expect(ids(manualRows)).toEqual(["two", "four"]);
    expect(parseFilterModel(transported.filter)).toEqual(filter);
  });
});
