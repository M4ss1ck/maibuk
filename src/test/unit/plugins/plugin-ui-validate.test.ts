import { RemoteReceiver } from "@remote-dom/core/receivers";
import type { RemoteReceiverElement } from "@remote-dom/core/receivers";
import {
  MUTATION_TYPE_INSERT_CHILD,
  MUTATION_TYPE_REMOVE_CHILD,
  MUTATION_TYPE_UPDATE_PROPERTY,
  UPDATE_PROPERTY_TYPE_ATTRIBUTE,
  UPDATE_PROPERTY_TYPE_EVENT_LISTENER,
  type RemoteMutationRecord,
  type RemoteNodeSerialization,
} from "@remote-dom/core";
import { describe, expect, it } from "vitest";
import { createPluginRemoteUi } from "@/features/plugins/remote-ui/receiver";
import {
  createValidatedConnection,
  type PluginUiViolation,
} from "@/features/plugins/remote-ui/validate";
import { PLUGIN_UI_LIMITS } from "@/plugin-sdk/ui-table";

const ROOT = "~";

function insert(child: RemoteNodeSerialization, index = 0): RemoteMutationRecord {
  return [MUTATION_TYPE_INSERT_CHILD, ROOT, child, index];
}

function element(
  id: string,
  tag: string,
  extra: Partial<RemoteNodeSerialization> = {}
): RemoteNodeSerialization {
  return { id, type: 1, element: tag, children: [], ...extra } as RemoteNodeSerialization;
}

function setup(
  limits?: Parameters<typeof createValidatedConnection>[0]["limits"],
  now: () => number = () => 0
) {
  const receiver = new RemoteReceiver();
  const violations: PluginUiViolation[] = [];
  const connection = createValidatedConnection({
    receiver,
    onViolation: (violation) => violations.push(violation),
    now,
    ...(limits === undefined ? {} : { limits }),
  });
  return { receiver, violations, connection };
}

const DATA_TABLE_COLUMNS: unknown[] = [
  { id: "name", header: "Name", kind: "text", sortable: true, filterable: true },
  { id: "words", header: "Words", kind: "number" },
  { id: "created", header: "Created", kind: "date" },
  { id: "done", header: "Done", kind: "boolean", sortable: false },
];

function dataTableElement(
  rows: unknown,
  columns: unknown = DATA_TABLE_COLUMNS,
  extra: Record<string, unknown> = {}
): RemoteNodeSerialization {
  return element("1", "maibuk-data-table", {
    properties: { label: "Words", columns, rows, selectable: true, ...extra },
  });
}

describe("the connection validator", () => {
  it("accepts a supported tree and stores it", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-text"))]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses an unknown element and applies none of the batch", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-text")),
      insert(element("2", "maibuk-evil"), 1),
    ]);
    expect(violations[0]?.code).toBe("unknown-element");
    expect(violations[0]?.tag).toBe("maibuk-evil");
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses an unknown prop", () => {
    const { violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-button", { properties: { nope: 1 } }))]);
    expect(violations[0]?.code).toBe("unknown-prop");
    expect(violations[0]?.prop).toBe("nope");
  });

  it("refuses an invalid prop value", () => {
    const { violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-button", { properties: { variant: "huge" } }))]);
    expect(violations[0]?.code).toBe("invalid-prop");
  });

  it("accepts a Select with as many options as the limit allows, so a scope picker can list a Book's few hundred Chapters (the old 200-option cap stopped Echoes)", () => {
    const options = Array.from({ length: PLUGIN_UI_LIMITS.maxOptions }, (_, index) => ({
      value: `c${index}`,
      label: `Chapter ${index + 1}`,
    }));
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-select", { properties: { label: "Scope", options } })),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("accepts a Select option with up to 12 #rrggbb swatches", () => {
    const swatches = Array.from(
      { length: 12 },
      (_, index) => `#0000${index.toString(16).padStart(2, "0")}`
    );
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-select", {
          properties: {
            label: "Palette",
            options: [{ value: "okabe-ito", label: "Okabe-Ito, 8 colors", swatches }],
          },
        })
      ),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses an option with more than 12 swatches", () => {
    const swatches = Array.from({ length: 13 }, () => "#aabbcc");
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-select", {
          properties: { label: "Palette", options: [{ value: "v", label: "V", swatches }] },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-select",
      prop: "options",
      message: "The prop maibuk-select.options has an option with more than 12 swatches",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses option swatches that are not a list and names the problem", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-select", {
          properties: {
            label: "Palette",
            options: [{ value: "v", label: "V", swatches: "#aabbcc" }],
          },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      prop: "options",
      message: "The prop maibuk-select.options has an option whose swatches are not a list",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it.each([["red"], ["#fff"], ["#aabbcc80"], ["rgb(1,2,3)"], [3]])(
    "refuses a malformed swatch %j",
    (swatch) => {
      const { receiver, violations, connection } = setup();
      connection.mutate([
        insert(
          element("1", "maibuk-select", {
            properties: {
              label: "Palette",
              options: [{ value: "v", label: "V", swatches: [swatch] }],
            },
          })
        ),
      ]);
      expect(violations[0]).toMatchObject({
        code: "invalid-prop",
        prop: "options",
        message:
          "The prop maibuk-select.options has an option with a swatch that is not a #rrggbb color",
      });
      expect(receiver.root.children).toHaveLength(0);
    }
  );

  it("refuses an option list longer than the limit and names the limit", () => {
    const options = [
      { value: "a", label: "A" },
      { value: "b", label: "B" },
      { value: "c", label: "C" },
    ];
    const { receiver, violations, connection } = setup({ ...PLUGIN_UI_LIMITS, maxOptions: 2 });
    connection.mutate([
      insert(element("1", "maibuk-select", { properties: { label: "Scope", options } })),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-select",
      prop: "options",
      message: "The prop maibuk-select.options has more than 2 entries",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts 12 color picker swatches and refuses 13", () => {
    const swatches = Array.from(
      { length: 13 },
      (_, i) => `#0000${i.toString(16).padStart(2, "0")}`
    );
    const atCap = setup();
    atCap.connection.mutate([
      insert(
        element("1", "maibuk-color-picker", {
          properties: { label: "Fill", swatches: swatches.slice(0, 12) },
        })
      ),
    ]);
    expect(atCap.violations).toEqual([]);
    expect(atCap.receiver.root.children).toHaveLength(1);

    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-color-picker", { properties: { label: "Line", swatches } })),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-color-picker",
      prop: "swatches",
      message: "The prop maibuk-color-picker.swatches has more than 12 entries",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a color picker swatch that is not a hex color", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-color-picker", {
          properties: { label: "Fill", swatches: ["#3B82F6", "nope"] },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-color-picker",
      prop: "swatches",
      message: "The prop maibuk-color-picker.swatches has an entry that is not a hex color",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts a Slider and refuses a missing label, a non-finite number, a reversed range, and a zero step", () => {
    const valid = setup();
    valid.connection.mutate([
      insert(
        element("1", "maibuk-slider", {
          properties: { label: "Strength", value: 1.5, minValue: 0.5, maxValue: 5, step: 0.1 },
        })
      ),
    ]);
    expect(valid.violations).toEqual([]);
    expect(valid.receiver.root.children).toHaveLength(1);

    const missingLabel = setup();
    missingLabel.connection.mutate([
      insert(element("1", "maibuk-slider", { properties: { value: 1.5 } })),
    ]);
    expect(missingLabel.violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-slider",
      prop: "label",
      message: "maibuk-slider is missing the required prop label",
    });
    expect(missingLabel.receiver.root.children).toHaveLength(0);

    const nonFinite = setup();
    nonFinite.connection.mutate([
      insert(
        element("1", "maibuk-slider", {
          properties: { label: "Strength", value: Number.POSITIVE_INFINITY },
        })
      ),
    ]);
    expect(nonFinite.violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-slider",
      prop: "value",
      message: "The prop maibuk-slider.value must be a number",
    });

    const reversedRange = setup();
    reversedRange.connection.mutate([
      insert(
        element("1", "maibuk-slider", {
          properties: { label: "Strength", minValue: 5, maxValue: 5 },
        })
      ),
    ]);
    expect(reversedRange.violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-slider",
      prop: "minValue",
      message: "The prop maibuk-slider.minValue must be smaller than maxValue",
    });
    expect(reversedRange.receiver.root.children).toHaveLength(0);

    const zeroStep = setup();
    zeroStep.connection.mutate([
      insert(
        element("1", "maibuk-slider", {
          properties: { label: "Strength", step: 0 },
        })
      ),
    ]);
    expect(zeroStep.violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-slider",
      prop: "step",
      message: "The prop maibuk-slider.step must be greater than 0",
    });
    expect(zeroStep.receiver.root.children).toHaveLength(0);
  });

  it("refuses a Slider update that reverses the range", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-slider", {
          properties: { label: "Strength", minValue: 0, maxValue: 5 },
        })
      ),
    ]);
    expect(violations).toEqual([]);
    connection.mutate([[MUTATION_TYPE_UPDATE_PROPERTY, "1", "maxValue", -1]]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-slider",
      prop: "minValue",
      message: "The prop maibuk-slider.minValue must be smaller than maxValue",
    });
    expect(receiver.root.children).toHaveLength(1);
  });

  it("accepts a View grow boolean and refuses a non-boolean grow", () => {
    const accepted = setup();
    accepted.connection.mutate([
      insert(element("1", "maibuk-view", { properties: { direction: "row", grow: true } })),
    ]);
    expect(accepted.violations).toEqual([]);
    expect(accepted.receiver.root.children).toHaveLength(1);

    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-view", { properties: { direction: "row", grow: "yes" } })),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-view",
      prop: "grow",
      message: "The prop maibuk-view.grow must be a boolean",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts the static feedback and organization components with their documented props", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-stat", {
          properties: { label: "Words", value: 12345, delta: 3, tone: "success" },
        })
      ),
      insert(element("2", "maibuk-badge", { properties: { label: "Draft", tone: "neutral" } }), 1),
      insert(
        element("3", "maibuk-card", {
          properties: { title: "Summary" },
          children: [element("4", "maibuk-text")],
        }),
        2
      ),
      insert(
        element("5", "maibuk-timeline", {
          properties: { label: "History" },
          children: [
            element("6", "maibuk-timeline-item", {
              properties: { title: "Created", time: 1_700_000_000_000 },
              children: [element("7", "maibuk-text")],
            }),
          ],
        }),
        3
      ),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(4);
  });

  it("refuses an unknown prop on a badge", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-badge", { properties: { label: "Draft", icon: "star" } })),
    ]);
    expect(violations[0]).toMatchObject({
      code: "unknown-prop",
      tag: "maibuk-badge",
      prop: "icon",
      message: "maibuk-badge does not have the prop icon",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a missing required label on a stat", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-stat", { properties: { value: 3 } }))]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-stat",
      prop: "label",
      message: "maibuk-stat is missing the required prop label",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a string value on a stat", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-stat", { properties: { label: "Words", value: "12345" } })),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-stat",
      prop: "value",
      message: "The prop maibuk-stat.value must be a number",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a badge tone outside the enum", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-badge", { properties: { label: "Draft", tone: "purple" } })),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-badge",
      prop: "tone",
      message: "The prop maibuk-badge.tone is not one of its allowed values",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts a chart with labels, a series, and a null gap", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-chart", {
          properties: {
            title: "Monthly words",
            type: "bar",
            labels: ["Jan", "Feb"],
            series: [{ name: "Words", values: [1200, null] }],
            stacked: true,
            unit: "words",
            height: "lg",
          },
        })
      ),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses a chart series whose values length differs from labels", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-chart", {
          properties: {
            title: "Monthly words",
            type: "bar",
            labels: ["Jan", "Feb"],
            series: [{ name: "Words", values: [1200] }],
          },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-chart",
      prop: "series",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a stacked chart that is not bar or area", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-chart", {
          properties: {
            title: "Monthly words",
            type: "line",
            labels: ["Jan", "Feb"],
            series: [{ name: "Words", values: [1200, 1300] }],
            stacked: true,
          },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-chart",
      prop: "stacked",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a pie or donut chart with more than one series", () => {
    for (const type of ["pie", "donut"]) {
      const { receiver, violations, connection } = setup();
      connection.mutate([
        insert(
          element("1", "maibuk-chart", {
            properties: {
              title: "Shares",
              type,
              labels: ["Jan", "Feb"],
              series: [
                { name: "Words", values: [1200, 1300] },
                { name: "Pages", values: [10, 20] },
              ],
            },
          })
        ),
      ]);
      expect(violations[0]).toMatchObject({
        code: "invalid-prop",
        tag: "maibuk-chart",
        prop: "series",
      });
      expect(receiver.root.children).toHaveLength(0);
    }
  });

  it("refuses a pie or donut chart with more than 6 labels", () => {
    for (const type of ["pie", "donut"]) {
      const labels = ["a", "b", "c", "d", "e", "f", "g"];
      const { receiver, violations, connection } = setup();
      connection.mutate([
        insert(
          element("1", "maibuk-chart", {
            properties: {
              title: "Shares",
              type,
              labels,
              series: [{ name: "Words", values: [1, 2, 3, 4, 5, 6, 7] }],
            },
          })
        ),
      ]);
      expect(violations[0]).toMatchObject({
        code: "invalid-prop",
        tag: "maibuk-chart",
        prop: "labels",
      });
      expect(receiver.root.children).toHaveLength(0);
    }
  });

  it("refuses a pie or donut chart with a negative value", () => {
    for (const type of ["pie", "donut"]) {
      const { receiver, violations, connection } = setup();
      connection.mutate([
        insert(
          element("1", "maibuk-chart", {
            properties: {
              title: "Shares",
              type,
              labels: ["Jan", "Feb"],
              series: [{ name: "Words", values: [-1, 2] }],
            },
          })
        ),
      ]);
      expect(violations[0]).toMatchObject({
        code: "invalid-prop",
        tag: "maibuk-chart",
        prop: "series",
      });
      expect(receiver.root.children).toHaveLength(0);
    }
  });

  it("refuses a radar chart with fewer than 3 labels", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-chart", {
          properties: {
            title: "Skills",
            type: "radar",
            labels: ["Jan", "Feb"],
            series: [{ name: "Words", values: [1, 2] }],
          },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-chart",
      prop: "labels",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a chart series with a non-finite or non-number value", () => {
    for (const value of [Number.POSITIVE_INFINITY, "2"]) {
      const { receiver, violations, connection } = setup();
      connection.mutate([
        insert(
          element("1", "maibuk-chart", {
            properties: {
              title: "Monthly words",
              type: "bar",
              labels: ["Jan"],
              series: [{ name: "Words", values: [value] }],
            },
          })
        ),
      ]);
      expect(violations[0]).toMatchObject({
        code: "invalid-prop",
        tag: "maibuk-chart",
        prop: "series",
      });
      expect(receiver.root.children).toHaveLength(0);
    }
  });

  it("refuses a chart series without a name", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-chart", {
          properties: {
            title: "Monthly words",
            type: "bar",
            labels: ["Jan"],
            series: [{ values: [1] }],
          },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-chart",
      prop: "series",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a chart with more than 6 series", () => {
    const series = Array.from({ length: 7 }, (_, index) => ({
      name: `Series ${index}`,
      values: [index],
    }));
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-chart", {
          properties: {
            title: "Monthly words",
            type: "bar",
            labels: ["Jan"],
            series,
          },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-chart",
      prop: "series",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts a data table with typed columns, rows, and its sort, filter, and selection events", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-data-table", {
          properties: {
            label: "Words",
            columns: DATA_TABLE_COLUMNS,
            rows: [
              { id: "c1", name: "Alpha", words: 1200, created: "2024-03-15", done: true },
              { id: "c2", name: "Beta", words: null, created: 1_710_000_000_000, done: false },
            ],
            selectable: true,
          },
          eventListeners: { sort: () => {}, filter: () => {}, selection: () => {} },
        })
      ),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses data table rows over the row cap and names the cap", () => {
    const rows = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
    ];
    const { receiver, violations, connection } = setup({ ...PLUGIN_UI_LIMITS, maxRows: 2 });
    connection.mutate([insert(dataTableElement(rows))]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "rows",
      message: "The prop maibuk-data-table.rows has more than 2 rows",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts rows at exactly the JSON byte cap and refuses one byte over it", () => {
    const rows = [{ id: "a", name: "Alpha" }];
    const atCap = setup({
      ...PLUGIN_UI_LIMITS,
      maxRowsBytes: new TextEncoder().encode(JSON.stringify(rows)).length,
    });
    atCap.connection.mutate([insert(dataTableElement(rows))]);
    expect(atCap.violations).toEqual([]);
    expect(atCap.receiver.root.children).toHaveLength(1);

    const { receiver, violations, connection } = setup({
      ...PLUGIN_UI_LIMITS,
      maxRowsBytes: new TextEncoder().encode(JSON.stringify(rows)).length - 1,
    });
    connection.mutate([insert(dataTableElement(rows))]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "rows",
    });
    expect(violations[0]?.message).toContain("bytes of JSON");
    expect(receiver.root.children).toHaveLength(0);
  });

  it.each([
    [{ id: 42, name: "Numeric" }],
    [{ name: "Missing" }],
    [{ id: "", name: "Empty" }],
    [{ id: null, name: "Null" }],
  ])("refuses data table rows with a bad id %j", (row) => {
    const { receiver, violations, connection } = setup();
    connection.mutate([insert(dataTableElement([row]))]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "rows",
      message: "The prop maibuk-data-table.rows has a row without a string id",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses duplicate data table row ids and a non-JSON cell value", () => {
    const duplicate = setup();
    duplicate.connection.mutate([
      insert(
        dataTableElement([
          { id: "a", name: "A" },
          { id: "a", name: "Again" },
        ])
      ),
    ]);
    expect(duplicate.violations[0]).toMatchObject({
      code: "invalid-prop",
      prop: "rows",
      message: "The prop maibuk-data-table.rows has duplicate row ids",
    });

    const nested = setup();
    nested.connection.mutate([insert(dataTableElement([{ id: "a", name: { text: "A" } }]))]);
    expect(nested.violations[0]?.code).toBe("invalid-prop");
    expect(nested.violations[0]?.prop).toBe("rows");
  });

  it("refuses a data table upsert past the row cap", () => {
    const { violations, connection } = setup({ ...PLUGIN_UI_LIMITS, maxRows: 2 });
    connection.mutate([
      insert(
        dataTableElement([
          { id: "a", name: "Alpha" },
          { id: "b", name: "Beta" },
        ])
      ),
    ]);
    expect(violations).toEqual([]);

    expect(connection.call("1", "upsertRows", [{ id: "c", name: "Gamma" }])).toBeUndefined();
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "rows",
      message: "The prop maibuk-data-table.rows has more than 2 rows",
    });
  });

  it("refuses a data table column without an id, header, or a known kind", () => {
    for (const columns of [
      [{ header: "Name" }],
      [{ id: "name" }],
      [{ id: "name", header: "Name", kind: "bogus" }],
      [{ id: "name", header: "Name", sortable: "yes" }],
    ]) {
      const { receiver, violations, connection } = setup();
      connection.mutate([insert(dataTableElement([{ id: "a", name: "A" }], columns))]);
      expect(violations[0]).toMatchObject({
        code: "invalid-prop",
        tag: "maibuk-data-table",
        prop: "columns",
      });
      expect(receiver.root.children).toHaveLength(0);
    }
  });

  it("accepts data table tree rows, itemKind, moreLabel, and the grid events", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-data-table", {
          properties: {
            label: "Outline",
            columns: DATA_TABLE_COLUMNS,
            rows: [
              { id: "root", name: "Root", parentId: null, hasChildren: true },
              { id: "child", name: "Child", parentId: "root" },
            ],
            itemKind: "plugin.sample.entry",
            moreLabel: "Show more rows",
          },
          eventListeners: {
            sort: () => {},
            filter: () => {},
            selection: () => {},
            query: () => {},
            expand: () => {},
            rowaction: () => {},
            more: () => {},
            celledit: () => {},
          },
        })
      ),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses a data table moreLabel over the length cap", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-data-table", {
          properties: {
            label: "Words",
            columns: DATA_TABLE_COLUMNS,
            rows: [{ id: "a", name: "A" }],
            moreLabel: "x".repeat(513),
          },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "moreLabel",
      message: "The prop maibuk-data-table.moreLabel is longer than allowed",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts custom data table columns with and without a sort value", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        dataTableElement(
          [{ id: "a", title: "Alpha" }],
          [
            { id: "cover", header: "Cover", kind: "custom" },
            { id: "title", header: "Title", kind: "custom", value: "title" },
          ]
        )
      ),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses a custom data table column whose value is not a row field name", () => {
    for (const value of [3, "", "x".repeat(513)]) {
      const { receiver, violations, connection } = setup();
      connection.mutate([
        insert(
          dataTableElement([{ id: "a" }], [{ id: "cover", header: "Cover", kind: "custom", value }])
        ),
      ]);
      expect(violations[0]).toMatchObject({
        code: "invalid-prop",
        tag: "maibuk-data-table",
        prop: "columns",
      });
      expect(receiver.root.children).toHaveLength(0);
    }
  });

  it("accepts DataTableCell children under a DataTable and refuses them elsewhere", () => {
    const accepted = setup();
    accepted.connection.mutate([
      insert(
        element("1", "maibuk-data-table", {
          properties: {
            label: "Docs",
            columns: [{ id: "cover", header: "Cover", kind: "custom" }],
            rows: [{ id: "a" }],
          },
          children: [
            element("2", "maibuk-data-table-cell", {
              properties: { row: "a", column: "cover" },
              children: [element("3", "maibuk-text")],
            }),
          ],
        })
      ),
    ]);
    expect(accepted.violations).toEqual([]);

    const refused = setup();
    refused.connection.mutate([
      insert(
        element("1", "maibuk-view", {
          children: [element("2", "maibuk-data-table-cell", { properties: { row: "a" } })],
        })
      ),
    ]);
    expect(refused.violations[0]).toMatchObject({
      code: "invalid-child",
      tag: "maibuk-data-table-cell",
    });
  });

  it("refuses text directly under a DataTable and a DataTableCell at the root", () => {
    const text = setup();
    text.connection.mutate([
      insert(
        element("1", "maibuk-data-table", {
          properties: {
            label: "Docs",
            columns: [{ id: "name", header: "Name" }],
            rows: [{ id: "a" }],
          },
          children: [{ id: "2", type: 3, data: "stray" } as unknown as RemoteNodeSerialization],
        })
      ),
    ]);
    expect(text.violations[0]?.code).toBe("invalid-child");

    const rootCell = setup();
    rootCell.connection.mutate([
      insert(element("1", "maibuk-data-table-cell", { properties: { row: "a", column: "c" } })),
    ]);
    expect(rootCell.violations[0]).toMatchObject({
      code: "invalid-child",
      tag: "maibuk-data-table-cell",
    });
  });

  it("refuses a non-cell child under a DataTable", () => {
    const { violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-data-table", {
          properties: {
            label: "Docs",
            columns: [{ id: "name", header: "Name" }],
            rows: [{ id: "a", name: "A" }],
          },
          children: [element("2", "maibuk-text")],
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({ code: "invalid-child", tag: "maibuk-data-table" });
  });

  it("stops a Data Table whose custom-cell window passes the node budget", () => {
    const cellWith = (children: number): RemoteNodeSerialization =>
      element("2", "maibuk-data-table-cell", {
        properties: { row: "a", column: "cover" },
        children: Array.from({ length: children }, (_, index) =>
          element(`n${index}`, "maibuk-text")
        ),
      });
    const table = (cell: RemoteNodeSerialization): RemoteNodeSerialization =>
      element("1", "maibuk-data-table", {
        properties: {
          label: "Docs",
          columns: [{ id: "cover", header: "Cover", kind: "custom" }],
          rows: [{ id: "a" }],
        },
        children: [cell],
      });

    const within = setup();
    within.connection.mutate([insert(table(cellWith(PLUGIN_UI_LIMITS.maxCustomCellNodes - 1)))]);
    expect(within.violations).toEqual([]);

    const over = setup();
    over.connection.mutate([insert(table(cellWith(PLUGIN_UI_LIMITS.maxCustomCellNodes)))]);
    expect(over.violations[0]).toMatchObject({ code: "too-many-nodes" });
    expect(over.violations[0]?.message).toContain("custom-cell nodes");
  });

  it("refuses a text child under a DataTable and a DataTableCell at the root", () => {
    const text = setup();
    text.connection.mutate([
      insert(
        element("1", "maibuk-data-table", {
          properties: {
            label: "Docs",
            columns: [{ id: "name", header: "Name" }],
            rows: [{ id: "a", name: "A" }],
          },
          children: [{ id: "2", type: 3, data: "stray" } as RemoteNodeSerialization],
        })
      ),
    ]);
    expect(text.violations[0]?.code).toBe("invalid-child");

    const rootCell = setup();
    rootCell.connection.mutate([
      insert(element("1", "maibuk-data-table-cell", { properties: { row: "a", column: "c" } })),
    ]);
    expect(rootCell.violations[0]).toMatchObject({
      code: "invalid-child",
      tag: "maibuk-data-table-cell",
    });
  });

  it("accepts a data table grouped by a column with count and number aggregations", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        dataTableElement(
          [
            { id: "a", name: "Alpha", words: 1200 },
            { id: "b", name: "Beta", words: 300 },
          ],
          DATA_TABLE_COLUMNS,
          {
            groupBy: "name",
            aggregations: [
              { column: "words", fn: "sum" },
              { column: "name", fn: "count" },
            ],
          }
        )
      ),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses a data table groupBy that names no column", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        dataTableElement([{ id: "a", name: "Alpha", words: 1200 }], DATA_TABLE_COLUMNS, {
          groupBy: "ghost",
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "groupBy",
      message: "The prop maibuk-data-table.groupBy must name one of the table's columns",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a data table aggregation that names no column", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        dataTableElement([{ id: "a", name: "Alpha", words: 1200 }], DATA_TABLE_COLUMNS, {
          aggregations: [{ column: "ghost", fn: "sum" }],
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "aggregations",
      message: "The prop maibuk-data-table.aggregations must name one of the table's columns",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it.each(["sum", "avg", "min", "max"])(
    "refuses a data table %s aggregation on a non-number column",
    (fn) => {
      const { receiver, violations, connection } = setup();
      connection.mutate([
        insert(
          dataTableElement([{ id: "a", name: "Alpha", words: 1200 }], DATA_TABLE_COLUMNS, {
            aggregations: [{ column: "name", fn }],
          })
        ),
      ]);
      expect(violations[0]).toMatchObject({
        code: "invalid-prop",
        tag: "maibuk-data-table",
        prop: "aggregations",
        message: `The prop maibuk-data-table.aggregations needs a number column for ${fn}`,
      });
      expect(receiver.root.children).toHaveLength(0);
    }
  );

  it("refuses a data table aggregation list over 32 entries or with an unknown function", () => {
    const tooMany = setup();
    tooMany.connection.mutate([
      insert(
        dataTableElement([{ id: "a", name: "Alpha", words: 1200 }], DATA_TABLE_COLUMNS, {
          aggregations: Array.from({ length: 33 }, () => ({ column: "words", fn: "sum" })),
        })
      ),
    ]);
    expect(tooMany.violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "aggregations",
      message: "The prop maibuk-data-table.aggregations has more than 32 entries",
    });

    const badFn = setup();
    badFn.connection.mutate([
      insert(
        dataTableElement([{ id: "a", name: "Alpha", words: 1200 }], DATA_TABLE_COLUMNS, {
          aggregations: [{ column: "words", fn: "median" }],
        })
      ),
    ]);
    expect(badFn.violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "aggregations",
      message:
        "The prop maibuk-data-table.aggregations has an aggregation with an unknown function",
    });
  });

  it("refuses a data table groupBy outside client mode", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        dataTableElement([{ id: "a", name: "Alpha", words: 1200 }], DATA_TABLE_COLUMNS, {
          groupBy: "name",
          mode: "manual",
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "groupBy",
      message: "The prop maibuk-data-table.groupBy can only be set in client mode",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a data table groupBy on tree rows", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        dataTableElement(
          [{ id: "a", name: "Alpha", words: 1200, parentId: null }],
          DATA_TABLE_COLUMNS,
          { groupBy: "name" }
        )
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "groupBy",
      message: "The prop maibuk-data-table.groupBy cannot be set on a tree: rows have parentId",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts data table columns with editor specs", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        dataTableElement(
          [
            {
              id: "a",
              name: "Alpha",
              words: 1200,
              status: "draft",
              done: true,
              created: "2026-01-02",
            },
          ],
          [
            { id: "name", header: "Name", kind: "text", editor: { kind: "text" } },
            { id: "words", header: "Words", kind: "number", editor: { kind: "number" } },
            {
              id: "status",
              header: "Status",
              kind: "text",
              editor: {
                kind: "select",
                options: [
                  { value: "draft", label: "Draft" },
                  { value: "done", label: "Done" },
                ],
              },
            },
            { id: "done", header: "Done", kind: "boolean", editor: { kind: "switch" } },
            { id: "created", header: "Created", kind: "date", editor: { kind: "date" } },
          ]
        )
      ),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses a data table column with an unknown editor kind", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        dataTableElement(
          [{ id: "a", name: "Alpha" }],
          [{ id: "name", header: "Name", kind: "text", editor: { kind: "markdown" } }]
        )
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "columns",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a data table column editor with a malformed option list", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        dataTableElement(
          [{ id: "a", name: "Alpha" }],
          [
            {
              id: "name",
              header: "Name",
              kind: "text",
              editor: { kind: "select", options: [{ value: "alpha" }] },
            },
          ]
        )
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-data-table",
      prop: "columns",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts inline text, strong, emphasis, code, and links inside Text", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-text", {
          children: [
            { id: "2", type: 3, data: "Hello " },
            element("3", "maibuk-strong", {
              children: [
                element("4", "maibuk-emphasis", {
                  children: [{ id: "5", type: 3, data: "world" }],
                }),
              ],
            }),
            element("6", "maibuk-code", { children: [{ id: "7", type: 3, data: "npm" }] }),
            element("8", "maibuk-link", {
              properties: { href: "https://example.com" },
              children: [{ id: "9", type: 3, data: "docs" }],
            }),
          ],
        })
      ),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses non-inline and block children inside Text", () => {
    const view = setup();
    view.connection.mutate([
      insert(
        element("1", "maibuk-text", {
          children: [element("2", "maibuk-view")],
        })
      ),
    ]);
    expect(view.violations[0]).toMatchObject({
      code: "invalid-child",
      tag: "maibuk-view",
      message:
        "The element maibuk-view cannot be a child of maibuk-text: maibuk-text accepts only inline children",
    });
    expect(view.receiver.root.children).toHaveLength(0);

    const button = setup();
    button.connection.mutate([
      insert(
        element("1", "maibuk-text", {
          children: [element("2", "maibuk-button", { properties: { label: "Go" } })],
        })
      ),
    ]);
    expect(button.violations[0]).toMatchObject({
      code: "invalid-child",
      tag: "maibuk-button",
      message:
        "The element maibuk-button cannot be a child of maibuk-text: maibuk-text accepts only inline children",
    });
    expect(button.receiver.root.children).toHaveLength(0);

    const blockCode = setup();
    blockCode.connection.mutate([
      insert(
        element("1", "maibuk-text", {
          children: [element("2", "maibuk-code", { properties: { block: true } })],
        })
      ),
    ]);
    expect(blockCode.violations[0]).toMatchObject({
      code: "invalid-child",
      tag: "maibuk-code",
      message:
        "The element maibuk-code cannot be a child of maibuk-text: a block Code is not allowed inside inline content",
    });
    expect(blockCode.receiver.root.children).toHaveLength(0);
  });

  it("refuses a View child inside Strong", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-strong", {
          children: [element("2", "maibuk-view")],
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-child",
      tag: "maibuk-view",
      message:
        "The element maibuk-view cannot be a child of maibuk-strong: maibuk-strong accepts only inline children",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses inserting a View under an existing Text in a later batch", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-text"))]);
    expect(violations).toEqual([]);
    connection.mutate([[MUTATION_TYPE_INSERT_CHILD, "1", element("2", "maibuk-view"), 0]]);
    expect(violations[0]).toMatchObject({
      code: "invalid-child",
      tag: "maibuk-view",
      message:
        "The element maibuk-view cannot be a child of maibuk-text: maibuk-text accepts only inline children",
    });
    expect(receiver.root.children).toHaveLength(1);
    expect((receiver.root.children[0] as RemoteReceiverElement).children).toHaveLength(0);
  });

  it("refuses updating an inline Code inside Text to a block", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-text", {
          children: [element("2", "maibuk-code")],
        })
      ),
    ]);
    expect(violations).toEqual([]);
    connection.mutate([[MUTATION_TYPE_UPDATE_PROPERTY, "2", "block", true]]);
    expect(violations[0]).toMatchObject({
      code: "invalid-child",
      tag: "maibuk-code",
      prop: "block",
      message:
        "The element maibuk-code cannot be a child of maibuk-text: a block Code is not allowed inside inline content",
    });
    expect(receiver.root.children).toHaveLength(1);
  });

  it("accepts a block Code outside Text", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-view", {
          children: [element("2", "maibuk-code", { properties: { block: true } })],
        })
      ),
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses a string time on a timeline item", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-timeline-item", {
          properties: { title: "Created", time: "2026-01-01" },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-timeline-item",
      prop: "time",
      message: "The prop maibuk-timeline-item.time must be a number",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a timeline item time outside the range a Date can hold, so the renderer never throws", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-timeline-item", {
          properties: { title: "Created", time: 8_640_000_000_000_001 },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-timeline-item",
      prop: "time",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts the icon button's and popover's state props and refuses a non-boolean", () => {
    const accepted = setup();
    accepted.connection.mutate([
      insert(
        element("1", "maibuk-icon-button", {
          properties: { label: "Pencil", icon: "pencil", isSelected: true },
        })
      ),
      insert(
        element("2", "maibuk-popover", {
          properties: { label: "Map style", icon: "palette", iconOnly: true },
        }),
        1
      ),
    ]);
    expect(accepted.violations).toEqual([]);
    expect(accepted.receiver.root.children).toHaveLength(2);

    const selected = setup();
    selected.connection.mutate([
      insert(
        element("1", "maibuk-icon-button", {
          properties: { label: "Pencil", icon: "pencil", isSelected: "yes" },
        })
      ),
    ]);
    expect(selected.violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-icon-button",
      prop: "isSelected",
      message: "The prop maibuk-icon-button.isSelected must be a boolean",
    });
    expect(selected.receiver.root.children).toHaveLength(0);

    const iconOnly = setup();
    iconOnly.connection.mutate([
      insert(
        element("1", "maibuk-popover", {
          properties: { label: "Map style", iconOnly: "yes" },
        })
      ),
    ]);
    expect(iconOnly.violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-popover",
      prop: "iconOnly",
      message: "The prop maibuk-popover.iconOnly must be a boolean",
    });
    expect(iconOnly.receiver.root.children).toHaveLength(0);
  });

  it("accepts a Frame fill boolean and refuses a non-boolean fill", () => {
    const accepted = setup();
    accepted.connection.mutate([
      insert(
        element("1", "maibuk-frame", {
          properties: { src: "ui/report.html", title: "Report", fill: true },
        })
      ),
    ]);
    expect(accepted.violations).toEqual([]);
    expect(accepted.receiver.root.children).toHaveLength(1);

    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-frame", {
          properties: { src: "ui/report.html", title: "Report", fill: "yes" },
        })
      ),
    ]);
    expect(violations[0]).toMatchObject({
      code: "invalid-prop",
      tag: "maibuk-frame",
      prop: "fill",
      message: "The prop maibuk-frame.fill must be a boolean",
    });
    expect(receiver.root.children).toHaveLength(0);
  });

  it("accepts the internal openSeq count on a modal", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-modal", { properties: { title: "Details", openSeq: 2 } })),
    ]);
    expect(violations).toEqual([]);
    expect((receiver.root.children[0] as RemoteReceiverElement).properties.openSeq).toBe(2);
  });

  it("refuses a negative openSeq", () => {
    const { violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-modal", { properties: { title: "Details", openSeq: -1 } })),
    ]);
    expect(violations[0]?.code).toBe("invalid-prop");
    expect(violations[0]?.prop).toBe("openSeq");
  });

  it("refuses a non-integer openSeq", () => {
    const { violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-modal", { properties: { title: "Details", openSeq: 1.5 } })),
    ]);
    expect(violations[0]?.code).toBe("invalid-prop");
    expect(violations[0]?.prop).toBe("openSeq");
  });

  it("refuses a string openSeq", () => {
    const { violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-modal", { properties: { title: "Details", openSeq: "2" } })),
    ]);
    expect(violations[0]?.code).toBe("invalid-prop");
    expect(violations[0]?.prop).toBe("openSeq");
  });

  it("refuses an image source that is not a data URL", () => {
    const { violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-image", { properties: { src: "https://x/y.png", alt: "x" } })),
    ]);
    expect(violations[0]?.code).toBe("invalid-prop");
    expect(violations[0]?.prop).toBe("src");
  });

  it("refuses a required prop that is missing", () => {
    const { violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-text-field", { properties: { value: "x" } }))]);
    expect(violations[0]?.code).toBe("invalid-prop");
    expect(violations[0]?.prop).toBe("label");
  });

  it("accepts a required prop set by an update in the same batch", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-text-field")),
      [MUTATION_TYPE_UPDATE_PROPERTY, "1", "label", "Search"],
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
    expect((receiver.root.children[0] as RemoteReceiverElement).properties.label).toBe("Search");
  });

  it("accepts a required prop set on a descendant of an inserted subtree", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-view", { children: [element("2", "maibuk-text-field")] })),
      [MUTATION_TYPE_UPDATE_PROPERTY, "2", "label", "Search"],
    ]);
    expect(violations).toEqual([]);
    const view = receiver.root.children[0] as RemoteReceiverElement;
    expect((view.children[0] as RemoteReceiverElement).properties.label).toBe("Search");
  });

  it("does not require a prop for an element removed later in the batch", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-text-field")),
      [MUTATION_TYPE_REMOVE_CHILD, ROOT, 0],
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(0);
  });

  it("refuses a script URL in a link", () => {
    const { violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-link", { properties: { href: "javascript:alert(1)" } })),
    ]);
    expect(violations[0]?.code).toBe("invalid-prop");
    expect(violations[0]?.prop).toBe("href");
  });

  it("refuses an unknown event", () => {
    const { violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-button", { eventListeners: { bogus: () => {} } })),
    ]);
    expect(violations[0]?.code).toBe("unknown-event");
  });

  it("validates a later property update against the inserted element", () => {
    const { violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-button"))]);
    connection.mutate([[MUTATION_TYPE_UPDATE_PROPERTY, "1", "nope", 1]]);
    expect(violations[0]?.code).toBe("unknown-prop");
  });

  it("validates an update for an element inserted in the same batch", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-button")),
      [MUTATION_TYPE_UPDATE_PROPERTY, "1", "isDisabled", true],
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("keeps an element re-inserted after its removal in the same batch", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-button"))]);
    connection.mutate([
      [MUTATION_TYPE_REMOVE_CHILD, ROOT, 0],
      [MUTATION_TYPE_INSERT_CHILD, ROOT, element("1", "maibuk-button"), 0],
    ]);
    connection.mutate([[MUTATION_TYPE_UPDATE_PROPERTY, "1", "isDisabled", true]]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("applies a move and the moved element's update in one batch", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("row-a", "maibuk-button"), 0),
      insert(element("row-b", "maibuk-button"), 1),
    ]);
    connection.mutate([
      [MUTATION_TYPE_REMOVE_CHILD, ROOT, 1],
      [MUTATION_TYPE_INSERT_CHILD, ROOT, element("row-b", "maibuk-button"), 0],
      [MUTATION_TYPE_UPDATE_PROPERTY, "row-b", "isDisabled", true],
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children.map((child) => child.id)).toEqual(["row-b", "row-a"]);
  });

  it("does not commit any part of a batch that fails", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-button")),
      insert(element("2", "maibuk-evil"), 1),
    ]);
    expect(violations[0]?.code).toBe("unknown-element");
    connection.mutate([[MUTATION_TYPE_UPDATE_PROPERTY, "1", "isDisabled", true]]);
    expect(receiver.root.children).toHaveLength(0);
  });

  it("updates a descendant inserted as part of a subtree in the same batch", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-view", {
          children: [element("2", "maibuk-button")],
        })
      ),
      [MUTATION_TYPE_UPDATE_PROPERTY, "2", "isDisabled", true],
    ]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("refuses an attribute update", () => {
    const { violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-button"))]);
    connection.mutate([
      [MUTATION_TYPE_UPDATE_PROPERTY, "1", "title", "x", UPDATE_PROPERTY_TYPE_ATTRIBUTE],
    ]);
    expect(violations[0]?.code).toBe("unknown-prop");
  });

  it("refuses a property update for an element the interface never inserted", () => {
    const { violations, connection } = setup();
    connection.mutate([[MUTATION_TYPE_UPDATE_PROPERTY, "missing", "label", "x"]]);
    expect(violations[0]?.code).toBe("unknown-element");
  });

  it("accepts a removal and keeps validating the rest of the tree", () => {
    const { receiver, violations, connection } = setup();
    connection.mutate([
      insert(
        element("1", "maibuk-view", {
          children: [
            element("2", "maibuk-list", {
              children: [element("3", "maibuk-text")],
            }),
          ],
        })
      ),
    ]);
    connection.mutate([[MUTATION_TYPE_REMOVE_CHILD, "1", 0]]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(1);
  });

  it("accepts a declared event listener update", () => {
    const { violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-button"))]);
    connection.mutate([
      [MUTATION_TYPE_UPDATE_PROPERTY, "1", "press", () => {}, UPDATE_PROPERTY_TYPE_EVENT_LISTENER],
    ]);
    expect(violations).toEqual([]);
  });

  it("refuses a method the element does not declare", () => {
    const { violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-button"))]);
    connection.call("1", "focus");
    expect(violations[0]?.code).toBe("unknown-method");
  });

  it("refuses a batch with too many records", () => {
    const { violations, connection } = setup({
      ...PLUGIN_UI_LIMITS,
      maxNodes: 10,
      maxRecordsPerBatch: 1,
      maxBatchesPerSecond: 120,
    });
    connection.mutate([
      insert(element("1", "maibuk-text")),
      insert(element("2", "maibuk-text"), 1),
    ]);
    expect(violations[0]?.code).toBe("too-many-records");
  });

  it("accepts 120 batches in one second", () => {
    let t = 0;
    const { receiver, violations, connection } = setup(undefined, () => t);
    for (let i = 0; i < 120; i++) {
      t = i * 8;
      connection.mutate([insert(element(`${i}`, "maibuk-text"), i)]);
    }
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(120);
  });

  it("refuses the 121st batch inside one second", () => {
    const { violations, connection } = setup(undefined, () => 0);
    for (let i = 0; i < 121; i++) {
      connection.mutate([insert(element(`${i}`, "maibuk-text"), i)]);
    }
    expect(violations[0]?.code).toBe("too-many-batches");
  });

  it("accepts again once the window slides", () => {
    let t = 0;
    const { receiver, violations, connection } = setup(undefined, () => t);
    for (let i = 0; i < 120; i++) {
      connection.mutate([insert(element(`${i}`, "maibuk-text"), i)]);
    }
    t = 1000;
    connection.mutate([insert(element("last", "maibuk-text"), 120)]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(121);
  });

  it("accepts back-to-back batches at the same instant under the cap", () => {
    const { receiver, violations, connection } = setup(undefined, () => 0);
    connection.mutate([insert(element("1", "maibuk-text"))]);
    connection.mutate([insert(element("2", "maibuk-text"), 1)]);
    expect(violations).toEqual([]);
    expect(receiver.root.children).toHaveLength(2);
  });

  it("carries the #401 Remote UI budget", () => {
    expect(PLUGIN_UI_LIMITS).toEqual({
      maxNodes: 10_000,
      maxCustomCellNodes: 750,
      maxRecordsPerBatch: 2_000,
      maxBatchesPerSecond: 120,
      maxOptions: 2_000,
      maxRows: 10_000,
      maxRowsBytes: 4_194_304,
    });
  });

  it("refuses a tree over the node budget", () => {
    const { violations, connection } = setup({
      ...PLUGIN_UI_LIMITS,
      maxNodes: 1,
      maxRecordsPerBatch: 10,
      maxBatchesPerSecond: 120,
    });
    connection.mutate([
      insert(element("1", "maibuk-text")),
      insert(element("2", "maibuk-text"), 1),
    ]);
    expect(violations[0]?.code).toBe("too-many-nodes");
  });

  it("counts only Plugin nodes toward the node cap, not the receiver root", () => {
    const atBudget = setup({
      ...PLUGIN_UI_LIMITS,
      maxNodes: 3,
      maxRecordsPerBatch: 10,
      maxBatchesPerSecond: 120,
    });
    atBudget.connection.mutate([
      insert(element("1", "maibuk-text")),
      insert(element("2", "maibuk-text"), 1),
      insert(element("3", "maibuk-text"), 2),
    ]);
    expect(atBudget.violations).toEqual([]);
    expect(atBudget.receiver.root.children).toHaveLength(3);

    const overBudget = setup({
      ...PLUGIN_UI_LIMITS,
      maxNodes: 3,
      maxRecordsPerBatch: 10,
      maxBatchesPerSecond: 120,
    });
    overBudget.connection.mutate([
      insert(element("1", "maibuk-text")),
      insert(element("2", "maibuk-text"), 1),
      insert(element("3", "maibuk-text"), 2),
      insert(element("4", "maibuk-text"), 3),
    ]);
    expect(overBudget.violations[0]?.code).toBe("too-many-nodes");
  });

  it("refuses a required prop sent as an explicit undefined", () => {
    const { violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-text-field", { properties: { label: undefined, value: "x" } })),
    ]);
    expect(violations[0]?.code).toBe("invalid-prop");
    expect(violations[0]?.prop).toBe("label");
  });

  it("refuses a required prop cleared to undefined in the same batch", () => {
    const { violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-text-field")),
      [MUTATION_TYPE_UPDATE_PROPERTY, "1", "label", "Search"],
      [MUTATION_TYPE_UPDATE_PROPERTY, "1", "label", undefined],
    ]);
    expect(violations[0]?.code).toBe("invalid-prop");
    expect(violations[0]?.prop).toBe("label");
  });

  it("requires a re-inserted element's props again after a same-batch removal", () => {
    const { violations, connection } = setup();
    connection.mutate([
      insert(element("1", "maibuk-text-field", { properties: { label: "Search" } })),
      [MUTATION_TYPE_REMOVE_CHILD, ROOT, 0],
      [MUTATION_TYPE_INSERT_CHILD, ROOT, element("1", "maibuk-text-field"), 0],
    ]);
    expect(violations[0]?.code).toBe("invalid-prop");
    expect(violations[0]?.prop).toBe("label");
  });

  it("stops reporting after the first refusal", () => {
    const { violations, connection } = setup();
    connection.mutate([insert(element("1", "maibuk-evil"))]);
    connection.mutate([insert(element("2", "maibuk-evil"))]);
    expect(violations).toHaveLength(1);
  });

  describe("data table custom cells", () => {
    const CUSTOM_COLUMNS: unknown[] = [
      { id: "cover", header: "Cover", kind: "custom" },
      { id: "title", header: "Title", kind: "custom", value: "title" },
    ];

    function tableWithChildren(
      children: RemoteNodeSerialization[],
      columns: unknown = CUSTOM_COLUMNS
    ): RemoteNodeSerialization {
      return element("1", "maibuk-data-table", {
        properties: { label: "Library", columns, rows: [{ id: "a", title: "Alpha" }] },
        children,
      });
    }

    function cell(id: string, children: RemoteNodeSerialization[] = []): RemoteNodeSerialization {
      return element(id, "maibuk-data-table-cell", {
        properties: { row: "a", column: "cover" },
        children,
      });
    }

    it("accepts custom columns with and without a sort value", () => {
      const { receiver, violations, connection } = setup();
      connection.mutate([insert(tableWithChildren([cell("2")]))]);
      expect(violations).toEqual([]);
      expect(receiver.root.children).toHaveLength(1);
    });

    it("refuses a custom column whose value is not a row field name", () => {
      const { violations, connection } = setup();
      connection.mutate([
        insert(
          tableWithChildren(
            [cell("2")],
            [{ id: "cover", header: "Cover", kind: "custom", value: 7 }]
          )
        ),
      ]);
      expect(violations[0]?.code).toBe("invalid-prop");
      expect(violations[0]?.prop).toBe("columns");
    });

    it("refuses a DataTable child that is not a DataTableCell", () => {
      const { violations, connection } = setup();
      connection.mutate([insert(tableWithChildren([element("2", "maibuk-text")]))]);
      expect(violations[0]?.code).toBe("invalid-child");
    });

    it("refuses a DataTableCell anywhere but under a DataTable", () => {
      const { violations, connection } = setup();
      connection.mutate([insert(element("1", "maibuk-view", { children: [cell("2")] }))]);
      expect(violations[0]?.code).toBe("invalid-child");
      expect(violations[0]?.tag).toBe("maibuk-data-table-cell");
    });

    it("accepts a window at the custom-cell node budget and refuses one over it", () => {
      const limit = PLUGIN_UI_LIMITS.maxCustomCellNodes;
      const at = setup();
      at.connection.mutate([
        insert(
          tableWithChildren([
            cell(
              "2",
              Array.from({ length: limit - 1 }, (_, index) => element(`n${index}`, "maibuk-text"))
            ),
          ])
        ),
      ]);
      expect(at.violations).toEqual([]);

      const over = setup();
      over.connection.mutate([
        insert(
          tableWithChildren([
            cell(
              "2",
              Array.from({ length: limit }, (_, index) => element(`n${index}`, "maibuk-text"))
            ),
          ])
        ),
      ]);
      expect(over.violations[0]?.code).toBe("too-many-nodes");
      expect(over.violations[0]?.message).toContain(`${limit} custom-cell nodes`);
    });
  });
});

describe("createPluginRemoteUi", () => {
  it("releases the receiver and callbacks on dispose", () => {
    const ui = createPluginRemoteUi({ onViolation: () => {} });
    ui.dispose();
    expect(ui.disposed).toBe(true);
    expect(ui.components.size).toBe(0);
  });

  it("does not report after dispose", () => {
    const violations: PluginUiViolation[] = [];
    const ui = createPluginRemoteUi({ onViolation: (v) => violations.push(v) });
    ui.dispose();
    ui.connection.mutate([insert(element("1", "maibuk-evil"))]);
    expect(violations).toEqual([]);
  });
});
