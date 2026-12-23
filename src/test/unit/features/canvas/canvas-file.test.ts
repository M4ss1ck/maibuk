import { WIDGET_STORAGE_LIMIT_BYTES } from "@/features/canvas/widget";
import { describe, expect, it } from "vitest";
import { CURRENT_CANVAS_SCHEMA_VERSION } from "@/lib/canvas/defaultDoc";
import {
  CANVAS_FILE_FORMAT,
  parseCanvasFile,
  serializeCanvasFile,
} from "@/features/canvas/canvasFile";
import { normalizeParsedCanvasDoc } from "@/features/canvas/serialization";

const VIEWPORT = { x: 0, y: 0, zoom: 1 };

const fullDoc: unknown = {
  schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
  nodes: [
    {
      id: "text-1",
      kind: "text",
      position: { x: 1, y: 2 },
      html: '<p>Idea <img src="data:image/png;base64,AAAA"></p>',
      textColor: "#ff0000",
      backgroundColor: "#eeeeee",
      width: 300,
    },
    {
      id: "image-1",
      kind: "image",
      position: { x: 0, y: 0 },
      src: "data:image/png;base64,iVBORw0KGgo=",
      width: 100,
      height: 50,
      alt: "  a cat ",
      fileName: "cat.png",
      locked: true,
    },
    {
      id: "widget-1",
      kind: "widget",
      position: { x: 5, y: 5 },
      html: "<p>hi</p>",
      width: 320,
      height: 240,
      live: true,
      permissions: { network: true, forms: false, modals: false, popups: false, downloads: true },
      storage: { counter: "3" },
    },
    {
      id: "label-1",
      kind: "label",
      position: { x: 9, y: 9 },
      text: "Chapter",
      font: "Georgia",
      size: 32,
      weight: "bold",
      align: "center",
      sizing: "auto",
      width: 240,
      bend: 0,
      rotation: 0,
    },
    {
      id: "reference-1",
      kind: "reference",
      position: { x: 3, y: 3 },
      source: "note",
      targetId: "note-1",
      label: "See note",
      locked: true,
    },
  ],
  edges: [
    {
      id: "edge-1",
      source: "text-1",
      target: "reference-1",
      label: "leads",
      directed: true,
      width: 2,
      lineStyle: "dashed",
    },
  ],
  strokes: [
    {
      id: "stroke-1",
      points: [
        { x: 0, y: 0 },
        { x: 4, y: 4 },
      ],
      color: "#123456",
      width: 3,
    },
  ],
  viewport: VIEWPORT,
};

function normalizedOf(doc: unknown) {
  const result = normalizeParsedCanvasDoc(doc);
  if (!result.ok) throw new Error(`fixture does not normalize: ${result.error.message}`);
  return result.doc;
}

function fileOf(text: string): { format: string; title: string; doc: Record<string, unknown> } {
  return JSON.parse(text) as { format: string; title: string; doc: Record<string, unknown> };
}

describe("canvas file", () => {
  it("round-trips every node kind, an edge and a stroke to the normalized document", () => {
    const text = serializeCanvasFile("Book map", fullDoc);
    expect(parseCanvasFile(text)).toEqual({
      ok: true,
      title: "Book map",
      doc: normalizedOf(fullDoc),
    });
  });

  it("keeps a title with accents and quotes", () => {
    const title = 'Capítulo "uno" ñandú';
    const result = parseCanvasFile(serializeCanvasFile(title, fullDoc));
    expect(result).toMatchObject({ ok: true, title });
  });

  it("writes the file without the viewport", () => {
    const doc = { ...(fullDoc as Record<string, unknown>), viewport: { x: 10, y: -20, zoom: 2 } };
    const file = fileOf(serializeCanvasFile("T", doc));
    expect(file.format).toBe(CANVAS_FILE_FORMAT);
    expect(Object.keys(file.doc)).not.toContain("viewport");
  });

  it("serializes a newer-version document untouched except viewport, and refuses it on parse", () => {
    const newer = {
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION + 1,
      nodes: [
        { id: "future-1", kind: "hologram", position: { x: 1, y: 1 }, mystery: { deep: [1, 2] } },
      ],
      edges: [],
      strokes: [],
      futureField: "keep me",
      viewport: { x: 1, y: 1, zoom: 1 },
    };
    const text = serializeCanvasFile("Later", newer);
    expect(fileOf(text).doc).toEqual({
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION + 1,
      nodes: newer.nodes,
      edges: [],
      strokes: [],
      futureField: "keep me",
    });
    expect(parseCanvasFile(text)).toEqual({
      ok: false,
      reason: "newer-version",
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION + 1,
    });
  });

  it("refuses text that is not JSON", () => {
    expect(parseCanvasFile("{")).toEqual({ ok: false, reason: "not-json" });
  });

  it.each([
    ["an array", "[]"],
    ["null", "null"],
    ["a number", "5"],
    ["a different format", JSON.stringify({ format: "other", title: "T", doc: {} })],
    ["no format", JSON.stringify({ title: "T", doc: {} })],
  ])("refuses %s as not a canvas file", (_label, text) => {
    expect(parseCanvasFile(text)).toEqual({ ok: false, reason: "not-canvas-file" });
  });

  it.each([
    ["a non-string title", { title: 3, doc: { schemaVersion: 7, nodes: [], edges: [] } }],
    ["a missing doc", { title: "T" }],
    ["a doc that is an array", { title: "T", doc: [] }],
    ["schemaVersion 0", { title: "T", doc: { schemaVersion: 0, nodes: [], edges: [] } }],
    [
      "a fractional schemaVersion",
      { title: "T", doc: { schemaVersion: 1.5, nodes: [], edges: [] } },
    ],
    ["a string schemaVersion", { title: "T", doc: { schemaVersion: "7", nodes: [], edges: [] } }],
  ])("refuses a file with %s as damaged", (_label, body) => {
    expect(parseCanvasFile(JSON.stringify({ format: CANVAS_FILE_FORMAT, ...body }))).toEqual({
      ok: false,
      reason: "damaged",
    });
  });

  it.each([
    ["nodes not an array", { nodes: {}, edges: [] }],
    ["edges not an array", { nodes: [], edges: "none" }],
    ["strokes not an array", { nodes: [], edges: [], strokes: "x" }],
  ])("refuses a current-version doc with %s as damaged", (_label, rest) => {
    const text = JSON.stringify({
      format: CANVAS_FILE_FORMAT,
      title: "T",
      doc: { schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION, ...rest },
    });
    expect(parseCanvasFile(text)).toEqual({
      ok: false,
      reason: "damaged",
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
    });
  });

  it("counts exactly the unreadable items per kind", () => {
    const doc = {
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        {
          id: "a",
          kind: "image",
          position: { x: 0, y: 0 },
          src: "https://x/y.png",
          width: 1,
          height: 1,
        },
        { id: "b", kind: "hologram", position: { x: 0, y: 0 } },
        null,
        {
          id: "c",
          kind: "widget",
          position: { x: 0, y: 0 },
          html: 5,
          width: 320,
          height: 240,
          live: false,
          permissions: {},
          storage: {},
        },
        { id: "d", kind: "text", position: { x: 0, y: 0 }, html: "<p>ok</p>" },
        { id: "d", kind: "text", position: { x: 0, y: 0 }, html: "<p>dup</p>" },
        { id: "f", kind: "text", position: "nowhere", html: "x" },
        { id: "g", kind: "label", position: { x: 0, y: 0 }, text: 3 },
      ],
      edges: [
        { id: "e1", source: "d", target: "gone" },
        { id: "e2", source: "d", target: "d" },
        { id: "e2", source: "d", target: "d", label: "dup" },
        { id: "e3", source: 5, target: "d" },
      ],
      strokes: [
        { id: "s1", points: [{ x: 0, y: 0 }], color: "#000000", width: 2 },
        { id: "s1", points: [{ x: 0, y: 0 }], color: "#000000", width: 2 },
        { id: "s2", points: [], color: "#000000", width: 2 },
      ],
      viewport: VIEWPORT,
    };
    expect(
      parseCanvasFile(JSON.stringify({ format: CANVAS_FILE_FORMAT, title: "T", doc }))
    ).toEqual({
      ok: false,
      reason: "damaged",
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      unreadable: { image: 1, unknown: 2, widget: 1, text: 2, label: 1, connection: 3, drawing: 2 },
    });
  });

  it("drops a dangling edge on export so the file imports", () => {
    const stored = {
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [{ id: "a", kind: "text", position: { x: 0, y: 0 }, html: "<p>a</p>" }],
      edges: [{ id: "e", source: "a", target: "gone" }],
      strokes: [],
      viewport: VIEWPORT,
    };
    const text = serializeCanvasFile("Dangling", stored);
    expect(fileOf(text).doc.edges).toEqual([]);
    expect(parseCanvasFile(text)).toMatchObject({ ok: true, doc: { edges: [] } });
  });

  it("imports a version 1 document, migrating text to html", () => {
    const text = JSON.stringify({
      format: CANVAS_FILE_FORMAT,
      title: "Old",
      doc: {
        schemaVersion: 1,
        nodes: [{ id: "t", kind: "text", position: { x: 0, y: 0 }, text: "Hi <b>" }],
        edges: [],
        viewport: VIEWPORT,
      },
    });
    const result = parseCanvasFile(text);
    expect(result).toMatchObject({
      ok: true,
      title: "Old",
      doc: {
        schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
        nodes: [{ id: "t", kind: "text", html: "<p>Hi &lt;b&gt;</p>" }],
      },
    });
  });

  it("imports a version 4 noteRef as a note reference", () => {
    const text = JSON.stringify({
      format: CANVAS_FILE_FORMAT,
      title: "Notes",
      doc: {
        schemaVersion: 4,
        nodes: [{ id: "n", kind: "noteRef", position: { x: 0, y: 0 }, noteId: "note-9" }],
        edges: [],
        strokes: [],
        viewport: VIEWPORT,
      },
    });
    expect(parseCanvasFile(text)).toMatchObject({
      ok: true,
      doc: {
        nodes: [{ id: "n", kind: "reference", source: "note", targetId: "note-9" }],
      },
    });
  });

  it("does not mutate the input document", () => {
    const input = {
      ...(fullDoc as Record<string, unknown>),
      edges: [{ id: "e", source: "text-1", target: "gone" }],
    };
    const before = structuredClone(input);
    serializeCanvasFile("T", input);
    expect(input).toEqual(before);
  });

  it("throws when the document cannot be normalized", () => {
    expect(() => serializeCanvasFile("T", null)).toThrow();
    expect(() => serializeCanvasFile("T", { schemaVersion: 1.5, nodes: [], edges: [] })).toThrow();
  });

  it("throws instead of exporting a file that Import would refuse as damaged", () => {
    const node = { id: "twin", kind: "text", position: { x: 0, y: 0 }, html: "<p>a</p>" };
    const doc = { schemaVersion: 7, nodes: [node, node], edges: [], strokes: [] };
    expect(() => serializeCanvasFile("T", doc)).toThrow();
  });

  it.each(["nodes", "edges", "strokes"])(
    "throws instead of exporting an empty file when stored %s is not a list",
    (key) => {
      const doc = { schemaVersion: 7, nodes: [], edges: [], strokes: [], [key]: "x" };
      expect(() => serializeCanvasFile("T", doc)).toThrow();
    }
  );

  it.each([
    ["not a record", "x"],
    ["holding a non-string value", { a: 1 }],
    ["over the size limit", { a: "x".repeat(WIDGET_STORAGE_LIMIT_BYTES) }],
  ])("refuses a widget whose stored data is %s", (_label, storage) => {
    const node = { id: "w", kind: "widget", position: { x: 0, y: 0 }, html: "<p>w</p>", storage };
    const doc = { schemaVersion: 7, nodes: [node], edges: [], strokes: [] };
    expect(
      parseCanvasFile(JSON.stringify({ format: CANVAS_FILE_FORMAT, title: "T", doc }))
    ).toEqual({ ok: false, reason: "damaged", schemaVersion: 7, unreadable: { widget: 1 } });
  });
});
