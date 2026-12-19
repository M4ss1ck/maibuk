import { describe, expect, it } from "vitest";
import {
  canFilter,
  canSort,
  cellValue,
  columnFilterKind,
  formatCell,
} from "@/features/data-table/columns";
import type {
  ColumnFilterKind,
  ColumnKind,
  DataTableColumn,
  FormatContext,
} from "@/features/data-table/types";

const NOW = new Date(2026, 11, 18, 12, 0, 0).getTime();

const ALL_KINDS: ColumnKind[] = [
  "text",
  "number",
  "date",
  "datetime",
  "relative-time",
  "bytes",
  "duration",
  "boolean",
  "badge",
  "progress",
  "link",
  "actions",
  "custom",
];

const SORTABLE_KINDS: ColumnKind[] = [
  "text",
  "number",
  "date",
  "datetime",
  "relative-time",
  "bytes",
  "duration",
  "boolean",
  "badge",
  "progress",
  "link",
];

function context(locale: string, overrides: Partial<FormatContext> = {}): FormatContext {
  return { locale, now: NOW, ...overrides };
}

function column(
  kind: ColumnKind,
  extra: Partial<DataTableColumn<unknown>> = {}
): DataTableColumn<unknown> {
  return { id: `${kind}-column`, kind, ...extra };
}

describe("formatCell", () => {
  const formats: Array<{ kind: ColumnKind; value: unknown; en: string; es: string }> = [
    { kind: "text", value: "Chapter one", en: "Chapter one", es: "Chapter one" },
    { kind: "number", value: 1234567.89, en: "1,234,567.89", es: "1.234.567,89" },
    {
      kind: "date",
      value: new Date(2026, 11, 18, 12, 0, 0).getTime(),
      en: "Dec 18, 2026",
      es: "18 dic 2026",
    },
    {
      kind: "datetime",
      value: new Date(2026, 11, 18, 12, 0, 0).getTime(),
      en: "Dec 18, 2026, 12:00 PM",
      es: "18 dic 2026, 12:00",
    },
    { kind: "bytes", value: 1536, en: "1.5 kB", es: "1,5 kB" },
    { kind: "duration", value: 3723000, en: "1 hr 2 min 3 sec", es: "1 h 2 min 3 s" },
    { kind: "boolean", value: true, en: "true", es: "true" },
    { kind: "progress", value: 0.42, en: "42%", es: "42\u00a0%" },
    { kind: "badge", value: "Draft", en: "Draft", es: "Draft" },
    { kind: "link", value: "Open chapter", en: "Open chapter", es: "Open chapter" },
    { kind: "custom", value: "Custom value", en: "Custom value", es: "Custom value" },
  ];

  it.each(formats)("formats $kind in en and es", ({ kind, value, en, es }) => {
    expect(formatCell(column(kind), value, context("en"))).toBe(en);
    expect(formatCell(column(kind), value, context("es"))).toBe(es);
  });

  it("formats an ISO string date and datetime", () => {
    expect(formatCell(column("date"), "2026-12-18T12:00:00", context("en"))).toBe("Dec 18, 2026");
    expect(formatCell(column("datetime"), "2026-12-18T12:00:00", context("en"))).toBe(
      "Dec 18, 2026, 12:00 PM"
    );
  });

  it("formats relative time with the largest eligible unit", () => {
    expect(formatCell(column("relative-time"), NOW - 30_000, context("en"))).toBe("30 seconds ago");
    expect(formatCell(column("relative-time"), NOW + 5 * 60_000, context("en"))).toBe(
      "in 5 minutes"
    );
    expect(formatCell(column("relative-time"), NOW - 3 * 3_600_000, context("en"))).toBe(
      "3 hours ago"
    );
    expect(formatCell(column("relative-time"), NOW - 2 * 86_400_000, context("en"))).toBe(
      "2 days ago"
    );
    expect(formatCell(column("relative-time"), NOW - 60 * 86_400_000, context("en"))).toBe(
      "2 months ago"
    );
    expect(formatCell(column("relative-time"), NOW - 730 * 86_400_000, context("en"))).toBe(
      "2 years ago"
    );
    expect(formatCell(column("relative-time"), NOW, context("en"))).toBe("now");
    expect(formatCell(column("relative-time"), NOW - 30_000, context("es"))).toBe(
      "hace 30 segundos"
    );
    expect(formatCell(column("relative-time"), NOW - 2 * 86_400_000, context("es"))).toBe(
      "anteayer"
    );
    expect(formatCell(column("relative-time"), NOW, context("es"))).toBe("ahora");
  });

  it("formats an ISO string relative time", () => {
    expect(formatCell(column("relative-time"), "2026-12-18T11:59:30", context("en"))).toBe(
      "30 seconds ago"
    );
  });

  it("scales bytes in 1024 steps with at most one fraction digit", () => {
    expect(formatCell(column("bytes"), 5, context("en"))).toBe("5 byte");
    expect(formatCell(column("bytes"), 5, context("es"))).toBe("5 B");
    expect(formatCell(column("bytes"), 1024, context("en"))).toBe("1 kB");
    expect(formatCell(column("bytes"), 1048576, context("en"))).toBe("1 MB");
    expect(formatCell(column("bytes"), 2 * 1024 ** 3, context("en"))).toBe("2 GB");
  });

  it("formats durations from hours, minutes and seconds, omitting leading zero parts", () => {
    expect(formatCell(column("duration"), 0, context("en"))).toBe("0 sec");
    expect(formatCell(column("duration"), 0, context("es"))).toBe("0 s");
    expect(formatCell(column("duration"), 45_000, context("en"))).toBe("45 sec");
    expect(formatCell(column("duration"), 45_000, context("es"))).toBe("45 s");
    expect(formatCell(column("duration"), 120_000, context("en"))).toBe("2 min 0 sec");
    expect(formatCell(column("duration"), 120_000, context("es"))).toBe("2 min 0 s");
    expect(formatCell(column("duration"), 3_600_000, context("en"))).toBe("1 hr 0 min 0 sec");
    expect(formatCell(column("duration"), 3_600_000, context("es"))).toBe("1 h 0 min 0 s");
  });

  it("formats boolean with default and supplied labels", () => {
    expect(formatCell(column("boolean"), true, context("en"))).toBe("true");
    expect(formatCell(column("boolean"), false, context("en"))).toBe("false");
    const labels = { true: "Sí", false: "No" };
    expect(formatCell(column("boolean"), true, context("es", { labels }))).toBe("Sí");
    expect(formatCell(column("boolean"), false, context("es", { labels }))).toBe("No");
  });

  it("formats missing values as an empty string for every kind", () => {
    for (const kind of ALL_KINDS) {
      for (const value of [null, undefined, ""]) {
        expect(formatCell(column(kind), value, context("en"))).toBe("");
        expect(formatCell(column(kind), value, context("es"))).toBe("");
      }
    }
  });

  it("formats invalid dates and NaN as an empty string", () => {
    expect(formatCell(column("number"), Number.NaN, context("en"))).toBe("");
    expect(formatCell(column("date"), "not a date", context("en"))).toBe("");
    expect(formatCell(column("date"), Number.NaN, context("en"))).toBe("");
    expect(formatCell(column("datetime"), "not a date", context("en"))).toBe("");
    expect(formatCell(column("relative-time"), "not a date", context("en"))).toBe("");
    expect(formatCell(column("bytes"), Number.NaN, context("en"))).toBe("");
    expect(formatCell(column("duration"), Number.NaN, context("en"))).toBe("");
    expect(formatCell(column("progress"), Number.NaN, context("en"))).toBe("");
  });

  it("returns an empty string instead of throwing when a value cannot be stringified", () => {
    const broken = {
      toString: () => {
        throw new Error("broken");
      },
    };
    expect(formatCell(column("custom"), broken, context("en"))).toBe("");
  });

  it("formats an actions cell as an empty string", () => {
    expect(formatCell(column("actions"), "ignored", context("en"))).toBe("");
  });
});

describe("canSort and canFilter", () => {
  it.each(SORTABLE_KINDS)("reports %s sortable and filterable", (kind) => {
    const col = column(kind);
    expect(canSort(col)).toBe(true);
    expect(canFilter(col)).toBe(true);
  });

  it("reports a custom column sortable and filterable only when it has a value", () => {
    expect(canSort(column("custom"))).toBe(false);
    expect(canFilter(column("custom"))).toBe(false);
    const withValue = column("custom", { value: (row) => row });
    expect(canSort(withValue)).toBe(true);
    expect(canFilter(withValue)).toBe(true);
  });

  it("reports a column as not sortable when its sortable flag is false", () => {
    expect(canSort(column("text", { sortable: false }))).toBe(false);
    expect(canFilter(column("text", { sortable: false }))).toBe(true);
    const custom = column("custom", { value: (row) => row, sortable: false });
    expect(canSort(custom)).toBe(false);
    expect(canFilter(custom)).toBe(true);
  });

  it("reports an actions column as neither sortable nor filterable", () => {
    expect(canSort(column("actions"))).toBe(false);
    expect(canFilter(column("actions"))).toBe(false);
    expect(canSort(column("actions", { value: () => "x" }))).toBe(false);
    expect(canFilter(column("actions", { value: () => "x" }))).toBe(false);
  });
});

describe("columnFilterKind", () => {
  const defaults: Array<[ColumnKind, ColumnFilterKind]> = [
    ["number", "number-range"],
    ["bytes", "number-range"],
    ["duration", "number-range"],
    ["progress", "number-range"],
    ["date", "date-range"],
    ["datetime", "date-range"],
    ["relative-time", "date-range"],
    ["boolean", "facet"],
    ["badge", "facet"],
    ["text", "text"],
    ["link", "text"],
    ["custom", "text"],
  ];

  it.each(defaults)("defaults %s to %s", (kind, expected) => {
    expect(columnFilterKind(column(kind))).toBe(expected);
  });

  it("uses the explicit column filter", () => {
    expect(columnFilterKind(column("text", { filter: "facet" }))).toBe("facet");
    expect(columnFilterKind(column("number", { filter: "text" }))).toBe("text");
  });
});

describe("cellValue", () => {
  it("reads the typed value through column.value", () => {
    const row = { title: "Book", pages: 320 };
    expect(
      cellValue({ id: "title", kind: "text", value: (entry: typeof row) => entry.title }, row)
    ).toBe("Book");
    expect(
      cellValue({ id: "pages", kind: "number", value: (entry: typeof row) => entry.pages }, row)
    ).toBe(320);
  });

  it("returns undefined when the column has no value", () => {
    expect(cellValue(column("actions"), { id: 1 })).toBeUndefined();
  });

  it("returns undefined when the value getter returns undefined", () => {
    expect(cellValue(column("custom", { value: () => undefined }), {})).toBeUndefined();
  });
});
