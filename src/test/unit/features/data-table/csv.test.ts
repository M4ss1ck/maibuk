import { describe, expect, it, vi } from "vitest";
import { exportCsv, exportCsvAsync } from "@/features/data-table/csv";
import type { CsvExportOptions } from "@/features/data-table/csv";
import { emptySelection, selectAllMatching, toggleRow } from "@/features/data-table/selection";
import type { Selection } from "@/features/data-table/selection";
import type { DataTableColumn, FilterModel, SortState } from "@/features/data-table/types";

interface TableRow {
  id: string;
  text?: string | null;
  number?: number | null;
  flag?: boolean | null;
  date?: string | number | null;
  dateTime?: string | number | null;
  relative?: string | number | null;
  status?: string;
}

const noFilter: FilterModel = { search: "", columns: {} };
const noSort: SortState = [];

const columns: DataTableColumn<TableRow>[] = [
  { id: "text", kind: "text", value: (row) => row.text },
  { id: "number", kind: "number", value: (row) => row.number },
  { id: "flag", kind: "boolean", value: (row) => row.flag },
  { id: "date", kind: "date", value: (row) => row.date },
  { id: "dateTime", kind: "datetime", value: (row) => row.dateTime },
  { id: "relative", kind: "relative-time", value: (row) => row.relative },
  { id: "status", kind: "badge", value: (row) => row.status },
];

function buildOptions(
  inputRows: TableRow[],
  options: Partial<{
    columns: DataTableColumn<TableRow>[];
    filter: FilterModel;
    sort: SortState;
    selection: Selection;
    headers: Record<string, string>;
  }> = {}
): CsvExportOptions<TableRow> {
  return {
    rows: inputRows,
    columns: options.columns ?? columns,
    getRowId: (row) => row.id,
    filter: options.filter ?? noFilter,
    sort: options.sort ?? noSort,
    locale: "en",
    ...(options.selection !== undefined ? { selection: options.selection } : {}),
    ...(options.headers !== undefined ? { headers: options.headers } : {}),
  };
}

function exportRows(
  inputRows: TableRow[],
  options: Partial<{
    columns: DataTableColumn<TableRow>[];
    filter: FilterModel;
    sort: SortState;
    selection: Selection;
    headers: Record<string, string>;
  }> = {}
): string {
  return exportCsv(buildOptions(inputRows, options));
}

function exportRowsAsync(
  inputRows: TableRow[],
  options: Partial<{
    columns: DataTableColumn<TableRow>[];
    filter: FilterModel;
    sort: SortState;
    selection: Selection;
    headers: Record<string, string>;
  }> = {},
  schedule?: { chunkSize?: number; yieldToMain?: () => Promise<void> }
): Promise<string> {
  return exportCsvAsync(buildOptions(inputRows, options), schedule);
}

describe("exportCsv", () => {
  it("exports the selection when it selects rows, else every row passing the filter", () => {
    const testRows: TableRow[] = [
      { id: "one", text: "Alpha" },
      { id: "two", text: "Alpine" },
      { id: "three", text: "Beta" },
    ];
    const drawColumns: DataTableColumn<TableRow>[] = [
      { id: "text", kind: "text", value: (row) => row.text },
    ];
    const filter: FilterModel = { search: "alp", columns: {} };

    expect(exportRows(testRows, { columns: drawColumns, filter })).toBe("text\r\nAlpha\r\nAlpine");
    expect(
      exportRows(testRows, { columns: drawColumns, filter, selection: emptySelection() })
    ).toBe("text\r\nAlpha\r\nAlpine");
    expect(
      exportRows(testRows, {
        columns: drawColumns,
        filter,
        selection: { kind: "ids", ids: ["three"] },
      })
    ).toBe("text\r\nBeta");
  });

  it("exports all N matching minus the excluded rows", () => {
    const testRows: TableRow[] = [
      { id: "one", text: "Alpha" },
      { id: "two", text: "Alpine" },
      { id: "three", text: "Beta" },
    ];
    const drawColumns: DataTableColumn<TableRow>[] = [
      { id: "text", kind: "text", value: (row) => row.text },
    ];
    const selection = toggleRow(selectAllMatching({ search: "alp", columns: {} }), "two");

    expect(exportRows(testRows, { columns: drawColumns, selection })).toBe("text\r\nAlpha");
  });

  it("falls back to the filtered rows when the selection resolves to no rows", () => {
    const testRows: TableRow[] = [
      { id: "one", text: "Alpha" },
      { id: "two", text: "Alpine" },
      { id: "three", text: "Beta" },
    ];
    const drawColumns: DataTableColumn<TableRow>[] = [
      { id: "text", kind: "text", value: (row) => row.text },
    ];
    const filter: FilterModel = { search: "alp", columns: {} };
    const selection: Selection = {
      kind: "all-matching",
      filter,
      excluded: ["one", "two"],
    };

    expect(exportRows(testRows, { columns: drawColumns, filter, selection })).toBe(
      "text\r\nAlpha\r\nAlpine"
    );
  });

  it("writes columns in the order passed and skips columns with no typed value", () => {
    const testRows: TableRow[] = [{ id: "one", text: "Alpha", number: 5, status: "Draft" }];
    const exportColumns: DataTableColumn<TableRow>[] = [
      { id: "status", kind: "badge", value: (row) => row.status },
      { id: "actions", kind: "actions" },
      { id: "custom-empty", kind: "custom" },
      { id: "text", kind: "text", value: (row) => row.text },
      { id: "custom-value", kind: "custom", value: (row) => `id:${row.id}` },
    ];

    expect(
      exportRows(testRows, {
        columns: exportColumns,
        headers: { status: "Estado", text: "Título" },
      })
    ).toBe("Estado,Título,custom-value\r\nDraft,Alpha,id:one");
  });

  it("exports typed values as ISO dates, raw numbers and booleans", () => {
    const testRows: TableRow[] = [
      {
        id: "one",
        date: 0,
        dateTime: "2024-02-29T12:34:56.000Z",
        relative: 86_400_000,
        number: 1234.5,
        flag: true,
      },
      {
        id: "two",
        date: "not a date",
        dateTime: null,
        relative: undefined,
        number: null,
        flag: false,
      },
    ];
    const exportColumns: DataTableColumn<TableRow>[] = [
      { id: "date", kind: "date", value: (row) => row.date },
      { id: "dateTime", kind: "datetime", value: (row) => row.dateTime },
      { id: "relative", kind: "relative-time", value: (row) => row.relative },
      { id: "number", kind: "number", value: (row) => row.number },
      { id: "flag", kind: "boolean", value: (row) => row.flag },
    ];

    expect(exportRows(testRows, { columns: exportColumns })).toBe(
      "date,dateTime,relative,number,flag\r\n" +
        "1970-01-01T00:00:00.000Z,2024-02-29T12:34:56.000Z,1970-01-02T00:00:00.000Z,1234.5,true\r\n" +
        ",,,,false"
    );
  });

  it("prefixes text cells starting with =, +, - or @ with an apostrophe", () => {
    const testRows: TableRow[] = [
      { id: "one", text: "=1+1" },
      { id: "two", text: "+cmd" },
      { id: "three", text: "-5" },
      { id: "four", text: "@SUM(A1)" },
      { id: "five", text: "plain" },
    ];
    const exportColumns: DataTableColumn<TableRow>[] = [
      { id: "text", kind: "text", value: (row) => row.text },
    ];

    expect(exportRows(testRows, { columns: exportColumns })).toBe(
      "text\r\n'=1+1\r\n'+cmd\r\n'-5\r\n'@SUM(A1)\r\nplain"
    );
  });

  it("leaves negative numbers without an apostrophe", () => {
    const testRows: TableRow[] = [
      { id: "negative", number: -5 },
      { id: "negativeText", text: "-5" },
    ];
    const exportColumns: DataTableColumn<TableRow>[] = [
      { id: "number", kind: "number", value: (row) => row.number },
      { id: "text", kind: "text", value: (row) => row.text },
    ];

    expect(exportRows(testRows, { columns: exportColumns })).toBe("number,text\r\n-5,\r\n,'-5");
  });

  it("applies the apostrophe before CSV quoting", () => {
    const testRows: TableRow[] = [{ id: "one", text: "=SUM(A1,B1)" }];
    const exportColumns: DataTableColumn<TableRow>[] = [
      { id: "text", kind: "text", value: (row) => row.text },
    ];

    expect(exportRows(testRows, { columns: exportColumns })).toBe('text\r\n"\'=SUM(A1,B1)"');
  });

  it("quotes fields with commas, quotes, CR or LF and joins rows with CRLF", () => {
    const testRows: TableRow[] = [
      { id: "one", text: "Doe, John" },
      { id: "two", text: 'He said "hi"' },
      { id: "three", text: "line one\nline two" },
      { id: "four", text: "carriage\rreturn" },
    ];
    const exportColumns: DataTableColumn<TableRow>[] = [
      { id: "text", kind: "text", value: (row) => row.text },
    ];

    expect(exportRows(testRows, { columns: exportColumns })).toBe(
      'text\r\n"Doe, John"\r\n"He said ""hi"""\r\n"line one\nline two"\r\n"carriage\rreturn"'
    );
  });

  it("uses localized headers by column id and falls back to the column id", () => {
    const testRows: TableRow[] = [{ id: "one", text: "Alpha", number: 5 }];
    const exportColumns: DataTableColumn<TableRow>[] = [
      { id: "text", kind: "text", value: (row) => row.text },
      { id: "number", kind: "number", value: (row) => row.number },
    ];

    expect(
      exportRows(testRows, {
        columns: exportColumns,
        headers: { text: "Título" },
      })
    ).toBe("Título,number\r\nAlpha,5");
    expect(exportRows(testRows, { columns: exportColumns })).toBe("text,number\r\nAlpha,5");
  });

  it("sorts rows with the Sort before writing them", () => {
    const testRows: TableRow[] = [
      { id: "one", text: "Gamma", number: 2 },
      { id: "two", text: "Alpha", number: 10 },
      { id: "three", text: "Beta", number: 1 },
    ];
    const exportColumns: DataTableColumn<TableRow>[] = [
      { id: "text", kind: "text", value: (row) => row.text },
      { id: "number", kind: "number", value: (row) => row.number },
    ];

    expect(
      exportRows(testRows, {
        columns: exportColumns,
        sort: [{ columnId: "number", direction: "desc" }],
      })
    ).toBe("text,number\r\nAlpha,10\r\nGamma,2\r\nBeta,1");
  });

  it("exports only the visible columns in view order while hidden-column filters and sorts still apply", () => {
    const csv = exportCsv({
      rows: [
        { id: "a", text: "one", number: 3 },
        { id: "b", text: "two", number: 1 },
        { id: "c", text: "three", number: 2 },
      ],
      columns,
      getRowId: (row) => row.id,
      filter: { search: "", columns: { number: { kind: "number-range", min: 2 } } },
      sort: [{ columnId: "number", direction: "asc" }],
      locale: "en",
      visibleColumnIds: ["text"],
    });
    expect(csv).toBe("text\r\nthree\r\none");
  });
});

describe("exportCsvAsync", () => {
  const asyncRows: TableRow[] = [
    { id: "one", text: "Alpha", number: 1 },
    { id: "two", text: "Alpine", number: 2 },
    { id: "three", text: "Beta", number: 3 },
  ];
  const asyncColumns: DataTableColumn<TableRow>[] = [
    { id: "text", kind: "text", value: (row) => row.text },
    { id: "number", kind: "number", value: (row) => row.number },
  ];

  it("matches exportCsv with neither selection nor filter", async () => {
    const options = { columns: asyncColumns };

    await expect(exportRowsAsync(asyncRows, options)).resolves.toBe(exportRows(asyncRows, options));
  });

  it("matches exportCsv with a filter", async () => {
    const options = { columns: asyncColumns, filter: { search: "alp", columns: {} } };

    await expect(exportRowsAsync(asyncRows, options)).resolves.toBe(exportRows(asyncRows, options));
  });

  it("matches exportCsv with a selection", async () => {
    const options = {
      columns: asyncColumns,
      selection: { kind: "ids" as const, ids: ["three"] },
    };

    await expect(exportRowsAsync(asyncRows, options)).resolves.toBe(exportRows(asyncRows, options));
  });

  it("yields between filter chunks, after sorting, and between output chunks", async () => {
    const yieldToMain = vi.fn(async () => {});
    const fiveRows: TableRow[] = Array.from({ length: 5 }, (_, index) => ({
      id: `row-${index}`,
      text: `Text ${index}`,
    }));

    const csv = await exportRowsAsync(
      fiveRows,
      { columns: [{ id: "text", kind: "text", value: (row) => row.text }] },
      { chunkSize: 2, yieldToMain }
    );

    expect(yieldToMain).toHaveBeenCalledTimes(5);
    expect(csv).toBe("text\r\nText 0\r\nText 1\r\nText 2\r\nText 3\r\nText 4");
  });
});
