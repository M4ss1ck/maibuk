import { describe, expect, it } from "vitest";
import { CURRENT_CANVAS_SCHEMA_VERSION, DEFAULT_CANVAS_DOC_JSON } from "@/lib/canvas/defaultDoc";
import {
  normalizeParsedCanvasDoc,
  parseCanvasDoc,
  serializeCanvasDoc,
} from "@/features/canvas/serialization";
import { createDefaultCanvasDoc } from "@/features/canvas/types";

describe("canvas document serialization", () => {
  it("round-trips a valid document", () => {
    const doc = {
      ...createDefaultCanvasDoc(),
      nodes: [{ id: "a", kind: "text" as const, html: "<p>Idea</p>", position: { x: 1, y: 2 } }],
      viewport: { x: 10, y: -20, zoom: 1.5 },
    };
    expect(parseCanvasDoc(serializeCanvasDoc(doc))).toEqual({ ok: true, doc, migrated: false });
  });

  it.each([undefined, null, "", "   "])("returns the default for missing input %s", (raw) => {
    expect(parseCanvasDoc(raw)).toEqual({
      ok: true,
      doc: createDefaultCanvasDoc(),
      migrated: false,
    });
  });

  it("returns a protected failure for corrupt JSON", () => {
    const result = parseCanvasDoc("{");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("corrupt-json");
    expect(result.doc).toEqual(createDefaultCanvasDoc());
  });

  it("rejects a future schema version", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 999,
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("unsupported-version");
  });

  it("drops invalid nodes and edges connected to missing nodes", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 1,
      nodes: [
        { id: "valid", kind: "text", text: "yes", position: { x: 0, y: 0 } },
        { id: "invalid", kind: "text", position: { x: 0, y: 0 } },
      ],
      edges: [
        { id: "dangling", source: "valid", target: "missing" },
        { id: "also-invalid", source: 3, target: "valid" },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    expect(result.doc.nodes.map((node) => node.id)).toEqual(["valid"]);
    expect(result.doc.edges).toEqual([]);
  });

  it("preserves references without resolving their targets", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 1,
      nodes: [
        {
          id: "ref",
          kind: "reference",
          source: "note",
          targetId: "deleted-note",
          label: "  Cached title  ",
          position: { x: 2, y: 3 },
        },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    expect(result.doc.nodes[0]).toMatchObject({
      source: "note",
      targetId: "deleted-note",
      label: "Cached title",
    });
  });

  it("normalizes empty edge labels and restores viewport", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 1,
      nodes: [
        { id: "a", kind: "text", text: "a", position: { x: 0, y: 0 } },
        { id: "b", kind: "text", text: "b", position: { x: 1, y: 1 } },
      ],
      edges: [{ id: "edge", source: "a", target: "b", label: "   " }],
      viewport: { x: 12, y: 34, zoom: 2 },
    });
    expect(result.ok).toBe(true);
    expect(result.doc.edges[0].label).toBeUndefined();
    expect(result.doc.viewport).toEqual({ x: 12, y: 34, zoom: 2 });
  });

  it("keeps valid connection styles", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        { id: "a", kind: "text", html: "<p>a</p>", position: { x: 0, y: 0 } },
        { id: "b", kind: "text", html: "<p>b</p>", position: { x: 1, y: 1 } },
      ],
      edges: [
        { id: "edge", source: "a", target: "b", color: "#ef4444", width: 4, lineStyle: "dotted" },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    expect(result.doc.edges[0]).toMatchObject({
      color: "#ef4444",
      width: 4,
      lineStyle: "dotted",
    });
  });

  it.each([
    { name: "width 3", style: { width: 3 } },
    { name: 'width "4"', style: { width: "4" } },
    { name: "width 1", style: { width: 1 } },
    { name: 'lineStyle "solid"', style: { lineStyle: "solid" } },
    { name: 'lineStyle "wavy"', style: { lineStyle: "wavy" } },
    { name: 'color "  "', style: { color: "  " } },
  ])("drops an invalid connection style ($name) and keeps the connection", ({ style }) => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        { id: "a", kind: "text", html: "<p>a</p>", position: { x: 0, y: 0 } },
        { id: "b", kind: "text", html: "<p>b</p>", position: { x: 1, y: 1 } },
      ],
      edges: [{ id: "edge", source: "a", target: "b", ...style }],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    expect(result.doc.edges.map((edge) => edge.id)).toEqual(["edge"]);
    expect(result.doc.edges[0]).toMatchObject({
      color: undefined,
      width: undefined,
      lineStyle: undefined,
    });
  });

  it("leaves connection styles undefined when absent", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        { id: "a", kind: "text", html: "<p>a</p>", position: { x: 0, y: 0 } },
        { id: "b", kind: "text", html: "<p>b</p>", position: { x: 1, y: 1 } },
      ],
      edges: [{ id: "edge", source: "a", target: "b" }],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    expect(result.doc.edges[0]).toMatchObject({
      color: undefined,
      width: undefined,
      lineStyle: undefined,
    });
  });

  it("uses the canonical default JSON", () => {
    expect(serializeCanvasDoc(createDefaultCanvasDoc())).toBe(DEFAULT_CANVAS_DOC_JSON);
  });

  it("keeps valid Text Box widths and drops invalid ones", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        { id: "valid", kind: "text", html: "<p>a</p>", position: { x: 0, y: 0 }, width: 320 },
        { id: "small", kind: "text", html: "<p>b</p>", position: { x: 0, y: 0 }, width: 100 },
        {
          id: "nonfinite",
          kind: "text",
          html: "<p>c</p>",
          position: { x: 0, y: 0 },
          width: Number.POSITIVE_INFINITY,
        },
        { id: "nonnumber", kind: "text", html: "<p>d</p>", position: { x: 0, y: 0 }, width: "320" },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    expect(result.doc.nodes).toMatchObject([
      { id: "valid", width: 320 },
      { id: "small", width: undefined },
      { id: "nonfinite", width: undefined },
      { id: "nonnumber", width: undefined },
    ]);
  });
});

describe("a Canvas saved before the Text Box rename (#1083)", () => {
  // Written as v0.29.0 stored it: the Text Box's stored kind is still "text".
  const savedBeforeRename = JSON.stringify({
    schemaVersion: 6,
    nodes: [
      {
        id: "box",
        kind: "text",
        html: "<p>An <strong>idea</strong></p>",
        textColor: "#1d4ed8",
        backgroundColor: "#fef3c7",
        width: 320,
        position: { x: 40, y: -12 },
      },
      { id: "ref", kind: "reference", source: "note", targetId: "n1", position: { x: 400, y: 0 } },
    ],
    edges: [{ id: "e1", source: "box", target: "ref" }],
    strokes: [],
    viewport: { x: 5, y: 6, zoom: 1.25 },
  });

  it("opens with every Text Box field as saved and nothing migrated", () => {
    const result = parseCanvasDoc(savedBeforeRename);
    expect(result).toMatchObject({ ok: true, migrated: false });
    expect(result.doc.nodes[0]).toEqual(JSON.parse(savedBeforeRename).nodes[0]);
  });

  it("saves back to the same document at the current schema version", () => {
    const result = parseCanvasDoc(savedBeforeRename);
    expect(JSON.parse(serializeCanvasDoc(result.doc))).toEqual({
      ...JSON.parse(savedBeforeRename),
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
    });
  });
});

describe("canvas schema v1 -> v2 migration", () => {
  it("migrates v1 Text Boxes to html and adds an empty strokes array", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 1,
      nodes: [
        {
          id: "a",
          kind: "text",
          text: "Hello <world>",
          position: { x: 1, y: 2 },
        },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.migrated).toBe(true);
      expect(result.doc.schemaVersion).toBe(CURRENT_CANVAS_SCHEMA_VERSION);
      expect(result.doc.nodes[0]).toMatchObject({
        id: "a",
        kind: "text",
        html: "<p>Hello &lt;world&gt;</p>",
      });
      expect(result.doc.strokes).toEqual([]);
    }
  });

  it("keeps valid v2 strokes and drops malformed ones", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 2,
      nodes: [],
      edges: [],
      strokes: [
        {
          id: "s1",
          points: [
            { x: 0, y: 0 },
            { x: 5, y: 5 },
          ],
          color: "#f00",
          width: 3,
        },
        { id: "s2", points: "nope", color: "#f00", width: 3 },
        { id: "s3", points: [{ x: 0, y: 0 }], color: "#f00", width: 0 },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.doc.strokes.map((s) => s.id)).toEqual(["s1"]);
  });
});

describe("canvas image nodes (#813)", () => {
  const imageNode = {
    id: "img",
    kind: "image" as const,
    src: "data:image/png;base64,iVBORw0KGgo=",
    width: 320,
    height: 200,
    position: { x: 4, y: 5 },
  };

  it("round-trips an image node with its alt text and file name", () => {
    const doc = {
      ...createDefaultCanvasDoc(),
      nodes: [{ ...imageNode, alt: "A cat", fileName: "cat.png" }],
    };
    expect(parseCanvasDoc(serializeCanvasDoc(doc))).toEqual({ ok: true, doc, migrated: false });
  });

  it("drops an empty alt text and keeps the file name", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [{ ...imageNode, alt: "   ", fileName: "  cat.png  " }],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    expect(result.doc.nodes[0]).toMatchObject({ alt: undefined, fileName: "cat.png" });
  });

  it.each([
    { name: "a hotlinked source", override: { src: "https://example.com/cat.png" } },
    { name: "a zero width", override: { width: 0 } },
    { name: "a negative height", override: { height: -120 } },
    { name: "a NaN width", override: { width: Number.NaN } },
    { name: "a non-number height", override: { height: "200" } },
  ])("drops an image node with $name and its Connections", ({ override }) => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        { id: "text", kind: "text", html: "<p>t</p>", position: { x: 0, y: 0 } },
        { ...imageNode, ...override },
      ],
      edges: [{ id: "edge", source: "img", target: "text" }],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    expect(result.doc.nodes.map((node) => node.id)).toEqual(["text"]);
    expect(result.doc.edges).toEqual([]);
  });

  it("reads a v3 document's text and reference nodes at the current version", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 3,
      nodes: [
        {
          id: "text",
          kind: "text",
          html: "<p>Idea</p>",
          textColor: "#ef4444",
          position: { x: 1, y: 2 },
        },
        {
          id: "ref",
          kind: "noteRef",
          noteId: "note-1",
          label: "Note",
          position: { x: 3, y: 4 },
        },
      ],
      edges: [],
      strokes: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(CURRENT_CANVAS_SCHEMA_VERSION).toBe(7);
      expect(result.doc.schemaVersion).toBe(CURRENT_CANVAS_SCHEMA_VERSION);
      expect(result.migrated).toBe(true);
      expect(result.doc.nodes).toMatchObject([
        { id: "text", kind: "text", html: "<p>Idea</p>", textColor: "#ef4444" },
        { id: "ref", kind: "reference", source: "note", targetId: "note-1", label: "Note" },
      ]);
    }
  });

  it("does not flag a v4 document without noteRef nodes as migrated", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 4,
      nodes: [{ ...imageNode }],
      edges: [],
      strokes: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result).toMatchObject({
      ok: true,
      migrated: false,
      doc: { schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION },
    });
  });

  it("rejects a schema version 8 document as future", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 8,
      nodes: [{ ...imageNode }],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("unsupported-version");
    expect(result.doc).toEqual(createDefaultCanvasDoc());
  });
});

describe("canvas schema v4 -> v5 migration", () => {
  it("renames a noteRef node to a reference node with source note", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 4,
      nodes: [
        {
          id: "ref",
          kind: "noteRef",
          noteId: "note-1",
          label: "  Note  ",
          position: { x: 1, y: 2 },
        },
      ],
      edges: [],
      strokes: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.migrated).toBe(true);
    expect(result.doc.schemaVersion).toBe(CURRENT_CANVAS_SCHEMA_VERSION);
    expect(result.doc.nodes[0]).toEqual({
      id: "ref",
      kind: "reference",
      source: "note",
      targetId: "note-1",
      label: "Note",
      position: { x: 1, y: 2 },
    });

    const raw = serializeCanvasDoc(result.doc);
    expect(raw).not.toContain("noteRef");
    expect(JSON.parse(raw).schemaVersion).toBe(CURRENT_CANVAS_SCHEMA_VERSION);
    expect(parseCanvasDoc(raw)).toEqual({ ok: true, doc: result.doc, migrated: false });
  });

  it("keeps an unknown reference source and round-trips it unchanged", () => {
    const doc = {
      ...createDefaultCanvasDoc(),
      nodes: [
        {
          id: "ref",
          kind: "reference" as const,
          source: "plugin.maps.maps",
          targetId: "map-1",
          position: { x: 1, y: 2 },
        },
      ],
    };
    const parsed = parseCanvasDoc(serializeCanvasDoc(doc));
    expect(parsed).toEqual({ ok: true, doc, migrated: false });
    if (parsed.ok) {
      expect(parsed.doc.nodes[0]).toMatchObject({ source: "plugin.maps.maps" });
      expect(parseCanvasDoc(serializeCanvasDoc(parsed.doc))).toEqual(parsed);
    }
  });

  it("drops a reference node without a targetId or with an empty source", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        { id: "no-target", kind: "reference", source: "note", position: { x: 0, y: 0 } },
        {
          id: "empty-source",
          kind: "reference",
          source: "",
          targetId: "note-1",
          position: { x: 0, y: 0 },
        },
        {
          id: "kept",
          kind: "reference",
          source: "note",
          targetId: "note-1",
          position: { x: 0, y: 0 },
        },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.doc.nodes.map((node) => node.id)).toEqual(["kept"]);
  });
});

describe("canvas schema v2 -> v3 migration", () => {
  it("renames the existing text color and keeps the background transparent", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: 2,
      nodes: [
        {
          id: "a",
          kind: "text",
          html: "<p>Idea</p>",
          color: "#ef4444",
          position: { x: 1, y: 2 },
        },
      ],
      edges: [],
      strokes: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.migrated).toBe(true);
      expect(result.doc.nodes[0]).toMatchObject({
        textColor: "#ef4444",
        backgroundColor: undefined,
      });
      expect(result.doc.nodes[0]).not.toHaveProperty("color");
    }
  });
});

describe("canvas widget nodes (schema v6)", () => {
  const widgetNode = {
    id: "widget",
    kind: "widget" as const,
    html: "<p>Timer</p>",
    width: 320,
    height: 240,
    live: true,
    permissions: {
      network: true,
      forms: false,
      modals: true,
      popups: false,
      downloads: false,
    },
    fitLimits: { minWidth: 200, maxWidth: 800, minHeight: 150, maxHeight: 600 },
    storage: { title: "Pomodoro", lastRun: "2026-12-04" },
    position: { x: 6, y: 7 },
  };

  const noPermissions = {
    network: false,
    forms: false,
    modals: false,
    popups: false,
    downloads: false,
  };

  function parseWidgetNode(node: unknown) {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [node],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("widget document was rejected");
    return result.doc.nodes[0];
  }

  it("round-trips a widget node with permissions, storage and fit limits unchanged", () => {
    const doc = { ...createDefaultCanvasDoc(), nodes: [widgetNode] };
    expect(parseCanvasDoc(serializeCanvasDoc(doc))).toEqual({ ok: true, doc, migrated: false });
  });

  it("writes the current schema version", () => {
    expect(CURRENT_CANVAS_SCHEMA_VERSION).toBe(7);
    expect(JSON.parse(serializeCanvasDoc(createDefaultCanvasDoc())).schemaVersion).toBe(7);
  });

  it("accepts a widget node with only an id and a position and fills in defaults", () => {
    expect(parseWidgetNode({ id: "widget", kind: "widget", position: { x: 6, y: 7 } })).toEqual({
      id: "widget",
      kind: "widget",
      position: { x: 6, y: 7 },
      html: "",
      width: 320,
      height: 240,
      live: false,
      permissions: noPermissions,
      storage: {},
    });
  });

  it("drops a widget node without a valid id or position", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        { id: "kept", kind: "widget", position: { x: 0, y: 0 } },
        { kind: "widget", position: { x: 0, y: 0 } },
        { id: "no-position", kind: "widget" },
        { id: "bad-position", kind: "widget", position: { x: "0", y: 0 } },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.doc.nodes.map((node) => node.id)).toEqual(["kept"]);
  });

  it.each([
    undefined,
    null,
    7,
    ["<p>x</p>"],
  ])("defaults a non-string html (%s) to an empty string", (html) => {
    expect(parseWidgetNode({ ...widgetNode, html })).toMatchObject({ html: "" });
  });

  it.each([
    undefined,
    null,
    "320",
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])("defaults a non-finite size (%s) to 320x240", (size) => {
    expect(parseWidgetNode({ ...widgetNode, width: size, height: size })).toMatchObject({
      width: 320,
      height: 240,
    });
  });

  it("clamps finite sizes to the default fit limits", () => {
    expect(
      parseWidgetNode({
        ...widgetNode,
        width: 10,
        height: 10,
        fitLimits: { minWidth: 10, maxWidth: 2000, minHeight: 10, maxHeight: 2000 },
      })
    ).toMatchObject({ width: 160, height: 120 });
    expect(parseWidgetNode({ ...widgetNode, width: 2000, height: 2000 })).toMatchObject({
      width: 960,
      height: 800,
    });
  });

  it.each([
    true,
    false,
    1,
    "true",
    undefined,
    null,
  ])("sets live only for a literal true (%s)", (live) => {
    expect(parseWidgetNode({ ...widgetNode, live })).toMatchObject({ live: live === true });
  });

  it.each([
    undefined,
    null,
    true,
    "all",
    1,
  ])("defaults non-object permissions (%s) to all false", (permissions) => {
    expect(parseWidgetNode({ ...widgetNode, permissions })).toMatchObject({
      permissions: noPermissions,
    });
  });

  it("keeps only permission flags that are literally true", () => {
    expect(
      parseWidgetNode({
        ...widgetNode,
        permissions: { network: 1, forms: true, modals: "yes", popups: false, downloads: {} },
      })
    ).toMatchObject({
      permissions: { network: false, forms: true, modals: false, popups: false, downloads: false },
    });
  });

  it.each([
    { name: "missing", fitLimits: undefined },
    { name: "not an object", fitLimits: "big" },
    {
      name: "a non-finite bound",
      fitLimits: { minWidth: 160, maxWidth: Infinity, minHeight: 120, maxHeight: 800 },
    },
    {
      name: "a zero bound",
      fitLimits: { minWidth: 0, maxWidth: 960, minHeight: 120, maxHeight: 800 },
    },
    {
      name: "a negative bound",
      fitLimits: { minWidth: 160, maxWidth: 960, minHeight: -1, maxHeight: 800 },
    },
    {
      name: "an inverted width range",
      fitLimits: { minWidth: 500, maxWidth: 200, minHeight: 120, maxHeight: 800 },
    },
    {
      name: "an inverted height range",
      fitLimits: { minWidth: 160, maxWidth: 960, minHeight: 700, maxHeight: 100 },
    },
  ])("omits invalid fit limits ($name)", ({ fitLimits }) => {
    expect(parseWidgetNode({ ...widgetNode, fitLimits })).not.toHaveProperty("fitLimits");
  });

  it("keeps valid fit limits", () => {
    expect(parseWidgetNode(widgetNode)).toMatchObject({ fitLimits: widgetNode.fitLimits });
  });

  it("keeps only string-valued storage entries", () => {
    expect(
      parseWidgetNode({
        ...widgetNode,
        storage: { keep: "yes", number: 4, nil: null, nested: { a: "b" }, flag: false },
      })
    ).toMatchObject({ storage: { keep: "yes" } });
  });

  it.each([
    undefined,
    null,
    "remember",
    42,
  ])("defaults non-object storage (%s) to empty", (storage) => {
    expect(parseWidgetNode({ ...widgetNode, storage })).toMatchObject({ storage: {} });
  });

  it("drops a storage bag whose JSON is larger than 64 KiB", () => {
    expect(parseWidgetNode({ ...widgetNode, storage: { big: "x".repeat(70_000) } })).toMatchObject({
      storage: {},
    });
  });
});

describe("canvas schema v7", () => {
  const v6Doc = {
    schemaVersion: 6,
    nodes: [
      {
        id: "box",
        kind: "text",
        html: "<p>An <strong>idea</strong></p>",
        textColor: "#1d4ed8",
        backgroundColor: "#fef3c7",
        width: 320,
        position: { x: 40, y: -12 },
      },
      { id: "ref", kind: "reference", source: "note", targetId: "n1", position: { x: 400, y: 0 } },
    ],
    edges: [{ id: "e1", source: "box", target: "ref" }],
    strokes: [],
    viewport: { x: 5, y: 6, zoom: 1.25 },
  };

  const labelNode = {
    id: "label",
    kind: "label" as const,
    text: "Two\nlines",
    font: "Garamond",
    size: 48,
    color: "#123456",
    weight: "bold" as const,
    align: "left" as const,
    sizing: "fixed" as const,
    width: 300,
    bend: 12,
    rotation: 30,
    position: { x: 10, y: 20 },
  };

  const lockedTextNode = {
    id: "text",
    kind: "text" as const,
    html: "<p>Locked</p>",
    position: { x: 0, y: 0 },
    locked: true as const,
  };

  const lockedImageNode = {
    id: "img",
    kind: "image" as const,
    src: "data:image/png;base64,iVBORw0KGgo=",
    width: 320,
    height: 200,
    position: { x: 0, y: 0 },
    locked: true as const,
  };

  it("opens a v6 document without migrating it and writes it at v7", () => {
    const result = parseCanvasDoc(JSON.stringify(v6Doc));
    expect(result).toMatchObject({ ok: true, migrated: false });
    if (!result.ok) return;
    expect(result.doc.schemaVersion).toBe(CURRENT_CANVAS_SCHEMA_VERSION);
    expect(result.doc.nodes).toEqual(v6Doc.nodes);
  });

  it("round-trips a fully specified Label and locked nodes", () => {
    const doc = {
      ...createDefaultCanvasDoc(),
      nodes: [labelNode, lockedTextNode, lockedImageNode],
    };
    const parsed = parseCanvasDoc(serializeCanvasDoc(doc));
    expect(parsed).toEqual({ ok: true, doc, migrated: false });
    if (!parsed.ok) return;
    expect(parsed.doc.nodes[0]).toEqual(labelNode);
    expect(parsed.doc.nodes[1].locked).toBe(true);
    expect(parsed.doc.nodes[2].locked).toBe(true);
  });

  it("repairs garbage Label fields", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        {
          id: "label",
          kind: "label",
          text: "garbage",
          font: "   ",
          size: -1,
          color: "  ",
          weight: "heavy",
          align: "justify",
          sizing: "x",
          width: 0,
          bend: "NaN",
          rotation: 390,
          position: { x: 0, y: 0 },
        },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.nodes[0]).toEqual({
      id: "label",
      kind: "label",
      text: "garbage",
      font: "Georgia",
      size: 32,
      color: undefined,
      weight: "normal",
      align: "center",
      sizing: "auto",
      width: 240,
      bend: 0,
      rotation: 30,
      position: { x: 0, y: 0 },
    });
  });

  it.each([false, "yes", 1, null])("drops a non-true locked flag (%s)", (locked) => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        { ...lockedTextNode, locked },
        { ...lockedImageNode, locked },
        { id: "widget", kind: "widget", position: { x: 0, y: 0 }, locked },
        {
          id: "ref",
          kind: "reference",
          source: "note",
          targetId: "n1",
          position: { x: 0, y: 0 },
          locked,
        },
        { ...labelNode, locked },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.nodes).toHaveLength(5);
    for (const node of result.doc.nodes) expect(node).not.toHaveProperty("locked");
  });

  it("keeps a literal true locked flag on every node kind", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        lockedTextNode,
        lockedImageNode,
        { id: "widget", kind: "widget", position: { x: 0, y: 0 }, locked: true },
        {
          id: "ref",
          kind: "reference",
          source: "note",
          targetId: "n1",
          position: { x: 0, y: 0 },
          locked: true,
        },
        { ...labelNode, locked: true },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.nodes).toHaveLength(5);
    for (const node of result.doc.nodes) expect(node).toHaveProperty("locked", true);
  });

  it("drops a Label whose text is not a string, with its Connections", () => {
    const result = normalizeParsedCanvasDoc({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        { ...labelNode, id: "kept" },
        { ...labelNode, id: "dropped", text: 42 },
      ],
      edges: [{ id: "edge", source: "dropped", target: "kept" }],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.nodes.map((node) => node.id)).toEqual(["kept"]);
    expect(result.doc.edges).toEqual([]);
  });
});
