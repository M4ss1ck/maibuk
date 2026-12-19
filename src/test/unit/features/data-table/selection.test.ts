import { describe, expect, it } from "vitest";
import {
  clearSelection,
  emptySelection,
  reconcileSelection,
  resolveSelectedIds,
  selectAllMatching,
  selectPage,
  selectedCount,
  toggleRow,
} from "@/features/data-table/selection";
import type { Selection } from "@/features/data-table/selection";
import type { DataTableColumn, FilterModel } from "@/features/data-table/types";

interface Row {
  id: string;
  status?: string;
  pages?: number;
}

const rows: Row[] = [
  { id: "one", status: "Draft", pages: 10 },
  { id: "two", status: "Published", pages: 20 },
  { id: "three", status: "Draft", pages: 30 },
];

const columns: DataTableColumn<Row>[] = [
  { id: "status", kind: "badge", value: (row) => row.status },
  { id: "pages", kind: "number", value: (row) => row.pages },
];

const rowId = (row: Row) => row.id;

describe("selection", () => {
  it("toggles a row on and off an id selection without mutating it", () => {
    const empty = emptySelection();
    const added = toggleRow(empty, "one");

    expect(added).toEqual({ kind: "ids", ids: ["one"] });
    expect(empty).toEqual({ kind: "ids", ids: [] });
    expect(toggleRow(added, "one")).toEqual({ kind: "ids", ids: [] });
  });

  it("toggles a row on an all-matching selection by adding and removing it from excluded", () => {
    const filter: FilterModel = { search: "draft", columns: {} };
    const selection = selectAllMatching(filter);
    const excluded = toggleRow(selection, "three");

    expect(excluded).toEqual({ kind: "all-matching", filter, excluded: ["three"] });
    expect(selection).toEqual({ kind: "all-matching", filter, excluded: [] });
    expect(toggleRow(excluded, "three")).toEqual({ kind: "all-matching", filter, excluded: [] });
  });

  it("selects a page of row ids without duplicating rows already selected", () => {
    const selection = toggleRow(emptySelection(), "one");

    expect(selectPage(selection, ["two", "three", "one"])).toEqual({
      kind: "ids",
      ids: ["one", "two", "three"],
    });
  });

  it("removes a page of row ids from the excluded rows of an all-matching selection", () => {
    const filter: FilterModel = { search: "draft", columns: {} };
    const selection: Selection = {
      kind: "all-matching",
      filter,
      excluded: ["one", "two", "three"],
    };

    expect(selectPage(selection, ["one", "three"])).toEqual({
      kind: "all-matching",
      filter,
      excluded: ["two"],
    });
  });

  it("clears the selection to no ids", () => {
    expect(clearSelection()).toEqual({ kind: "ids", ids: [] });
    expect(clearSelection()).toEqual(emptySelection());
  });

  it("drops selected rows that leave the data", () => {
    const selection: Selection = { kind: "ids", ids: ["one", "two", "three"] };

    expect(reconcileSelection(selection, ["one", "three"])).toEqual({
      kind: "ids",
      ids: ["one", "three"],
    });
  });

  it("drops excluded ids that leave the data from an all-matching selection", () => {
    const filter: FilterModel = { search: "draft", columns: {} };
    const selection: Selection = {
      kind: "all-matching",
      filter,
      excluded: ["one", "two"],
    };

    expect(reconcileSelection(selection, ["one"])).toEqual({
      kind: "all-matching",
      filter,
      excluded: ["one"],
    });
  });

  it("keeps a row whose cell is being edited even when it leaves the data", () => {
    const filter: FilterModel = { search: "draft", columns: {} };
    const ids: Selection = { kind: "ids", ids: ["one", "two"] };
    const allMatching: Selection = { kind: "all-matching", filter, excluded: ["two"] };

    expect(reconcileSelection(ids, ["one"], ["two"])).toEqual({
      kind: "ids",
      ids: ["one", "two"],
    });
    expect(reconcileSelection(allMatching, ["one"], ["two"])).toEqual({
      kind: "all-matching",
      filter,
      excluded: ["two"],
    });
  });

  it("returns the same selection object when nothing changed", () => {
    const filter: FilterModel = { search: "draft", columns: {} };
    const ids: Selection = { kind: "ids", ids: ["one"] };
    const allMatching: Selection = { kind: "all-matching", filter, excluded: ["two"] };

    expect(reconcileSelection(ids, ["one", "two"])).toBe(ids);
    expect(reconcileSelection(allMatching, ["one", "two"])).toBe(allMatching);
    expect(reconcileSelection(ids, ["one"], ["two"])).toBe(ids);
  });

  it("resolves an id selection to existing rows in rows order", () => {
    const selection: Selection = { kind: "ids", ids: ["three", "gone", "one"] };

    expect(resolveSelectedIds(selection, rows, columns, rowId)).toEqual(["one", "three"]);
    expect(selectedCount(selection, rows, columns, rowId)).toBe(2);
  });

  it("resolves the empty selection to no ids", () => {
    expect(resolveSelectedIds(emptySelection(), rows, columns, rowId)).toEqual([]);
    expect(selectedCount(emptySelection(), rows, columns, rowId)).toBe(0);
  });

  it("resolves all N matching in client mode as every row passing the filter model", () => {
    const filter: FilterModel = { search: "draft", columns: {} };
    const selection = selectAllMatching(filter);

    expect(resolveSelectedIds(selection, rows, columns, rowId)).toEqual(["one", "three"]);
    expect(selectedCount(selection, rows, columns, rowId)).toBe(2);
  });

  it("removes excluded rows from an all-matching selection", () => {
    const filter: FilterModel = { search: "draft", columns: {} };
    const selection = toggleRow(selectAllMatching(filter), "three");

    expect(resolveSelectedIds(selection, rows, columns, rowId)).toEqual(["one"]);
    expect(selectedCount(selection, rows, columns, rowId)).toBe(1);
  });

  it("round trips both selection kinds through JSON", () => {
    const ids = selectPage(emptySelection(), ["one", "two"]);
    const filter: FilterModel = {
      search: "draft",
      columns: { status: { kind: "facet", values: ["Draft"] } },
    };
    const allMatching = toggleRow(selectAllMatching(filter), "three");

    expect(JSON.parse(JSON.stringify(ids))).toStrictEqual(ids);
    expect(JSON.parse(JSON.stringify(allMatching))).toStrictEqual(allMatching);
  });
});
