import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import {
  type DataTableModel,
  type DataTableModelInput,
  useDataTableModel,
} from "@/components/ui/data-table/useDataTableModel";
import { emptyFilterModel, sortRows, type TableView } from "@/features/data-table";

interface Row {
  id: string;
  name: string | null;
  size: number | null;
  created: string | number | null;
  bytes: number | null;
}

const COLUMNS: DataTableColumnDef<Row>[] = [
  { id: "name", kind: "text", header: "Name", value: (row) => row.name, width: 200 },
  { id: "size", kind: "number", header: "Size", value: (row) => row.size },
  {
    id: "created",
    kind: "date",
    header: "Created",
    value: (row) => row.created,
    width: 180,
  },
  { id: "bytes", kind: "bytes", header: "Bytes", value: (row) => row.bytes },
];

const LEFT_PINNED_COLUMNS: DataTableColumnDef<Row>[] = COLUMNS.map((column) =>
  column.id === "bytes" ? { ...column, pinned: "left" } : column
);

const ROWS: Row[] = [
  { id: "a", name: "Item 2", size: 10, created: "2024-01-02T00:00:00.000Z", bytes: 2048 },
  { id: "b", name: "Item 10", size: 2, created: "2023-12-31T00:00:00.000Z", bytes: 1024 },
  { id: "c", name: "item 2", size: 30, created: "2024-01-02T00:00:00.000Z", bytes: null },
  { id: "d", name: null, size: null, created: null, bytes: 4096 },
  { id: "e", name: "Éclair", size: 2, created: "2024-01-01T00:00:00.000Z", bytes: 0 },
  { id: "f", name: "Item 2", size: 5, created: "not-a-date", bytes: 512 },
  { id: "g", name: "apple", size: 10, created: 1700000000000, bytes: 8192 },
  { id: "h", name: "Item 3", size: 10, created: "2024-02-01T00:00:00.000Z", bytes: 1 },
];

const GET_ROW_ID = (row: Row) => row.id;

function makeView(patch: Partial<TableView> = {}): TableView {
  return {
    sort: [],
    filter: emptyFilterModel(),
    columnOrder: [],
    columnWidths: {},
    hiddenColumns: [],
    pinnedColumns: {},
    density: "comfortable",
    ...patch,
  };
}

function renderModel(
  view: TableView,
  rows: Row[] = ROWS,
  columns: DataTableColumnDef<Row>[] = COLUMNS
): DataTableModel<Row> {
  const { result } = renderHook(() =>
    useDataTableModel<Row>({
      columns,
      rows,
      getRowId: GET_ROW_ID,
      locale: "en",
      view,
    })
  );
  return result.current;
}

describe("useDataTableModel", () => {
  it.each([
    ["name", "asc"],
    ["name", "desc"],
    ["size", "asc"],
    ["size", "desc"],
    ["created", "asc"],
    ["created", "desc"],
    ["bytes", "asc"],
    ["bytes", "desc"],
  ] as const)("sorts %s %s exactly like sortRows", (columnId, direction) => {
    const view = makeView({ sort: [{ columnId, direction }] });
    const model = renderModel(view);
    const expected = sortRows([...ROWS], [...COLUMNS], view.sort, "en");
    expect(model.rows.map((row) => row.id)).toEqual(expected.map((row) => row.id));
  });

  it("matches sortRows for multi-sort and ties", () => {
    const views = [
      makeView({
        sort: [
          { columnId: "name", direction: "asc" },
          { columnId: "size", direction: "desc" },
        ],
      }),
      makeView({
        sort: [
          { columnId: "size", direction: "desc" },
          { columnId: "created", direction: "asc" },
        ],
      }),
      makeView({
        sort: [
          { columnId: "name", direction: "desc" },
          { columnId: "size", direction: "asc" },
        ],
      }),
    ];
    for (const view of views) {
      const model = renderModel(view);
      const expected = sortRows([...ROWS], [...COLUMNS], view.sort, "en");
      expect(model.rows.map((row) => row.id)).toEqual(expected.map((row) => row.id));
    }
  });

  it("keeps the original row objects", () => {
    const view = makeView({ sort: [{ columnId: "name", direction: "desc" }] });
    const model = renderModel(view);
    expect(model.rows).toHaveLength(ROWS.length);
    for (const row of model.rows) {
      const original = ROWS.find((candidate) => candidate.id === row.id);
      expect(row).toBe(original);
    }
  });

  it("respects column order and hides columns", () => {
    const view = makeView({
      columnOrder: ["bytes", "name"],
      hiddenColumns: ["created"],
      pinnedColumns: { bytes: "left" },
    });
    const model = renderModel(view);
    expect(model.columns.map(({ column }) => column.id)).toEqual(["bytes", "name", "size"]);
    expect(model.table.getVisibleLeafColumns().map((column) => column.id)).toEqual([
      "bytes",
      "name",
      "size",
    ]);
  });

  it("pins no column by default", () => {
    const model = renderModel(makeView());
    expect(model.columns.map(({ column, side }) => [column.id, side])).toEqual([
      ["name", "center"],
      ["size", "center"],
      ["created", "center"],
      ["bytes", "center"],
    ]);
  });

  it("pins a column whose definition sets pinned left after ordering and hiding", () => {
    const view = makeView({
      columnOrder: ["bytes", "name"],
      hiddenColumns: ["name"],
    });
    const model = renderModel(view, ROWS, LEFT_PINNED_COLUMNS);
    expect(model.columns.map(({ column, side }) => [column.id, side])).toEqual([
      ["bytes", "left"],
      ["size", "center"],
      ["created", "center"],
    ]);
  });

  it("lets a view none override a column definition's left pin", () => {
    const view = makeView({ pinnedColumns: { bytes: "none" } });
    const model = renderModel(view, ROWS, LEFT_PINNED_COLUMNS);
    expect(model.columns.map(({ column, side }) => [column.id, side])).toEqual([
      ["name", "center"],
      ["size", "center"],
      ["created", "center"],
      ["bytes", "center"],
    ]);
  });

  it("groups left and right pinned columns in render order", () => {
    const view = makeView({
      pinnedColumns: { created: "left", bytes: "right" },
    });
    const model = renderModel(view);
    expect(model.columns.map(({ column, side }) => [column.id, side])).toEqual([
      ["created", "left"],
      ["name", "center"],
      ["size", "center"],
      ["bytes", "right"],
    ]);
  });

  it("pins an explicit left column and keeps the rest centered", () => {
    const view = makeView({
      pinnedColumns: { size: "left" },
    });
    const model = renderModel(view);
    expect(model.columns.map(({ column, side }) => [column.id, side])).toEqual([
      ["size", "left"],
      ["name", "center"],
      ["created", "center"],
      ["bytes", "center"],
    ]);
  });

  it("keeps an explicitly right-pinned column out of the center", () => {
    const view = makeView({
      pinnedColumns: { name: "right" },
    });
    const model = renderModel(view);
    expect(model.columns.map(({ column, side }) => [column.id, side])).toEqual([
      ["size", "center"],
      ["created", "center"],
      ["bytes", "center"],
      ["name", "right"],
    ]);
  });

  it("falls back from view widths to column width to 160", () => {
    const view = makeView({
      columnWidths: { name: 240, size: 88, bytes: 12 },
      pinnedColumns: { name: "left" },
    });
    const model = renderModel(view);
    const widths = Object.fromEntries(model.columns.map(({ column, width }) => [column.id, width]));
    expect(widths).toEqual({ name: 240, size: 88, created: 180, bytes: 12 });
  });

  it("keeps the table instance stable across re-renders with equal inputs", () => {
    const view = makeView({ sort: [{ columnId: "name", direction: "asc" }] });
    const input: DataTableModelInput<Row> = {
      columns: COLUMNS,
      rows: ROWS,
      getRowId: GET_ROW_ID,
      locale: "en",
      view,
    };
    const { result, rerender } = renderHook(
      (props: DataTableModelInput<Row>) => useDataTableModel(props),
      { initialProps: input }
    );
    const first = result.current.table;
    rerender({ ...input });
    expect(result.current.table).toBe(first);
  });

  it("sorts 10,000 rows", () => {
    const rows: Row[] = Array.from({ length: 10_000 }, (_, index) => ({
      id: String(index),
      name: `Item ${10_000 - index}`,
      size: (index * 7919) % 10_000,
      created: new Date(Date.UTC(2020, 0, (index % 28) + 1)).toISOString(),
      bytes: (index * 1024) % 100_000,
    }));
    const view = makeView({ sort: [{ columnId: "name", direction: "asc" }] });
    const start = performance.now();
    const model = renderModel(view, rows);
    const elapsed = performance.now() - start;
    const coreStart = performance.now();
    sortRows([...rows], [...COLUMNS], view.sort, "en");
    const coreElapsed = performance.now() - coreStart;
    const dateView = makeView({ sort: [{ columnId: "created", direction: "asc" }] });
    const dateStart = performance.now();
    const dateModel = renderModel(dateView, rows);
    const dateElapsed = performance.now() - dateStart;
    const dateCoreStart = performance.now();
    sortRows([...rows], [...COLUMNS], dateView.sort, "en");
    const dateCoreElapsed = performance.now() - dateCoreStart;
    console.log(
      `10,000-row text sort: model ${elapsed.toFixed(1)} ms, sortRows ${coreElapsed.toFixed(1)} ms; date sort: model ${dateElapsed.toFixed(1)} ms, sortRows ${dateCoreElapsed.toFixed(1)} ms`
    );
    expect(model.rows).toHaveLength(10_000);
    expect(dateModel.rows).toHaveLength(10_000);
  });
});
