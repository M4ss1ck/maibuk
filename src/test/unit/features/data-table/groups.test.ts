import { describe, expect, it } from "vitest";
import { emptyFilterModel } from "@/features/data-table/filter";
import { buildGroups, flattenGroups } from "@/features/data-table/hierarchy";
import type { AggregationSpec, GroupNode } from "@/features/data-table/hierarchy";
import type { DataTableColumn, FilterModel, SortState } from "@/features/data-table/types";

interface TaskRow {
  id: string;
  status?: string | null;
  priority?: number | null;
  pages?: number | null;
}

const columns: DataTableColumn<TaskRow>[] = [
  { id: "status", kind: "text", value: (row) => row.status },
  { id: "priority", kind: "number", value: (row) => row.priority },
  { id: "pages", kind: "number", value: (row) => row.pages },
];

const noSort: SortState = [];
const noFilter: FilterModel = emptyFilterModel();

function summarize(groups: GroupNode<TaskRow>[]) {
  return groups.map((group) => ({
    key: group.key,
    value: group.value,
    ids: group.rows.map((row) => row.id),
    count: group.count,
  }));
}

function build(
  rows: TaskRow[],
  options: {
    groupBy: string;
    aggregations?: AggregationSpec[];
    sort?: SortState;
    filter?: FilterModel;
  }
) {
  return buildGroups(rows, {
    columns,
    groupBy: options.groupBy,
    aggregations: options.aggregations,
    sort: options.sort ?? noSort,
    filter: options.filter ?? noFilter,
    locale: "en",
  });
}

describe("buildGroups", () => {
  it("groups rows by the group column and orders groups with its compare", () => {
    const rows: TaskRow[] = [
      { id: "two", status: "Draft", pages: 2 },
      { id: "ten", status: "Done", pages: 10 },
      { id: "one", status: "Draft", pages: 1 },
      { id: "blank", status: null, pages: 3 },
      { id: "missing", pages: 4 },
    ];

    const groups = build(rows, { groupBy: "status" });

    expect(summarize(groups)).toEqual([
      { key: "Done", value: "Done", ids: ["ten"], count: 1 },
      { key: "Draft", value: "Draft", ids: ["two", "one"], count: 2 },
      { key: "", value: null, ids: ["blank", "missing"], count: 2 },
    ]);
    expect(groups[0]?.aggregates).toStrictEqual({});
  });

  it("orders number groups numerically, not by their text key", () => {
    const rows: TaskRow[] = [
      { id: "ten", priority: 10, pages: 1 },
      { id: "two", priority: 2, pages: 1 },
      { id: "one", priority: 1, pages: 1 },
    ];

    const groups = build(rows, { groupBy: "priority" });

    expect(summarize(groups).map((group) => group.key)).toEqual(["1", "2", "10"]);
    expect(groups.map((group) => group.value)).toEqual([1, 2, 10]);
  });

  it("sorts the rows inside each group with the Sort", () => {
    const rows: TaskRow[] = [
      { id: "draft-10", status: "Draft", pages: 10 },
      { id: "done-5", status: "Done", pages: 5 },
      { id: "draft-2", status: "Draft", pages: 2 },
      { id: "done-1", status: "Done", pages: 1 },
    ];

    const groups = build(rows, {
      groupBy: "status",
      sort: [{ columnId: "pages", direction: "asc" }],
    });

    expect(summarize(groups)).toEqual([
      { key: "Done", value: "Done", ids: ["done-1", "done-5"], count: 2 },
      { key: "Draft", value: "Draft", ids: ["draft-2", "draft-10"], count: 2 },
    ]);
  });

  it("computes every aggregation function keyed by column and fn", () => {
    const rows: TaskRow[] = [
      { id: "a", status: "Draft", pages: 10 },
      { id: "b", status: "Draft", pages: 20 },
      { id: "c", status: "Draft", pages: 30 },
    ];

    const groups = build(rows, {
      groupBy: "status",
      aggregations: [
        { columnId: "pages", fn: "sum" },
        { columnId: "pages", fn: "avg" },
        { columnId: "pages", fn: "min" },
        { columnId: "pages", fn: "max" },
        { columnId: "pages", fn: "count" },
      ],
    });

    expect(groups[0]?.aggregates).toStrictEqual({
      "pages:sum": 60,
      "pages:avg": 20,
      "pages:min": 10,
      "pages:max": 30,
      "pages:count": 3,
    });
  });

  it("uses only numeric values for numeric aggregations and counts non-null values", () => {
    const rows: TaskRow[] = [
      { id: "ten", status: "Draft", pages: 10 },
      { id: "null", status: "Draft", pages: null },
      { id: "missing", status: "Draft" },
    ];

    const groups = build(rows, {
      groupBy: "status",
      aggregations: [
        { columnId: "pages", fn: "sum" },
        { columnId: "pages", fn: "avg" },
        { columnId: "pages", fn: "min" },
        { columnId: "pages", fn: "max" },
        { columnId: "pages", fn: "count" },
        { columnId: "status", fn: "count" },
      ],
    });

    expect(groups[0]?.aggregates).toStrictEqual({
      "pages:sum": 10,
      "pages:avg": 10,
      "pages:min": 10,
      "pages:max": 10,
      "pages:count": 1,
      "status:count": 3,
    });
  });

  it("gives undefined for numeric aggregations with no numeric values and 0 for count", () => {
    const rows: TaskRow[] = [
      { id: "null", status: "Draft", pages: null },
      { id: "missing", status: "Draft" },
    ];

    const groups = build(rows, {
      groupBy: "status",
      aggregations: [
        { columnId: "pages", fn: "sum" },
        { columnId: "pages", fn: "avg" },
        { columnId: "pages", fn: "min" },
        { columnId: "pages", fn: "max" },
        { columnId: "pages", fn: "count" },
      ],
    });

    expect(groups[0]?.aggregates).toStrictEqual({
      "pages:sum": undefined,
      "pages:avg": undefined,
      "pages:min": undefined,
      "pages:max": undefined,
      "pages:count": 0,
    });
  });

  it("applies the filter model before grouping and aggregating", () => {
    const rows: TaskRow[] = [
      { id: "draft-10", status: "Draft", pages: 10 },
      { id: "done-20", status: "Done", pages: 20 },
      { id: "draft-30", status: "Draft", pages: 30 },
    ];
    const filter: FilterModel = { search: "draft", columns: {} };

    const groups = build(rows, {
      groupBy: "status",
      aggregations: [{ columnId: "pages", fn: "sum" }],
      filter,
    });

    expect(summarize(groups)).toEqual([
      { key: "Draft", value: "Draft", ids: ["draft-10", "draft-30"], count: 2 },
    ]);
    expect(groups[0]?.aggregates).toStrictEqual({ "pages:sum": 40 });
  });

  it("returns no groups for no rows", () => {
    expect(build([], { groupBy: "status" })).toEqual([]);
  });

  it("throws for an unknown column id", () => {
    const rows: TaskRow[] = [{ id: "a", status: "Draft", pages: 1 }];

    expect(() => build(rows, { groupBy: "ghost" })).toThrow("Unknown column: ghost");
    expect(() =>
      build(rows, {
        groupBy: "status",
        aggregations: [{ columnId: "ghost", fn: "sum" }],
      })
    ).toThrow("Unknown column: ghost");
  });
});

describe("flattenGroups", () => {
  const rows: TaskRow[] = [
    { id: "draft-4", status: "Draft", pages: 4 },
    { id: "draft-5", status: "Draft", pages: 5 },
    { id: "done-3", status: "Done", pages: 3 },
  ];

  it("lists every group header and the rows of expanded groups only", () => {
    const groups = build(rows, {
      groupBy: "status",
      aggregations: [{ columnId: "pages", fn: "sum" }],
    });

    expect(flattenGroups(groups, new Set(["Draft"]), (row) => row.id)).toEqual([
      { type: "group", key: "Done", count: 1, aggregates: { "pages:sum": 3 }, expanded: false },
      { type: "group", key: "Draft", count: 2, aggregates: { "pages:sum": 9 }, expanded: true },
      {
        type: "row",
        id: "draft-4",
        row: { id: "draft-4", status: "Draft", pages: 4 },
        groupKey: "Draft",
      },
      {
        type: "row",
        id: "draft-5",
        row: { id: "draft-5", status: "Draft", pages: 5 },
        groupKey: "Draft",
      },
    ]);
  });

  it("lists only group headers when nothing is expanded", () => {
    const groups = build(rows, { groupBy: "status" });

    expect(
      flattenGroups(groups, new Set(), (row) => row.id).map((flatRow) => flatRow.type)
    ).toEqual(["group", "group"]);
  });
});
