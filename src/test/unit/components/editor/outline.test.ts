import { Schema, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";

import { buildOutline } from "@/components/editor/outline";

const baseNodes = {
  doc: { content: "block+" },
  blockquote: { group: "block", content: "block+" },
  paragraph: { group: "block", content: "text*" },
  sceneBreak: { group: "block" },
  text: {},
};

const schema = new Schema({
  nodes: {
    ...baseNodes,
    heading: { group: "block", content: "text*", attrs: { level: {} } },
  },
});

// A heading node with no `level` attribute at all, to exercise the fallback.
const schemaWithoutLevel = new Schema({
  nodes: {
    ...baseNodes,
    heading: { group: "block", content: "text*" },
  },
});

const h = (text: string, level: number): ProseMirrorNode =>
  schema.nodes.heading.create({ level }, text ? schema.text(text) : null);
const p = (text: string): ProseMirrorNode => schema.nodes.paragraph.create(null, schema.text(text));
const sb = (): ProseMirrorNode => schema.nodes.sceneBreak.create();

describe("buildOutline()", () => {
  it("keeps only headings when only heading is requested", () => {
    const doc = schema.nodes.doc.create(null, [h("One", 1), p("Body"), h("Two", 2), sb()]);

    expect(buildOutline(doc, ["heading"])).toEqual([
      { pos: 0, type: "heading", level: 1, text: "One" },
      { pos: 11, type: "heading", level: 2, text: "Two" },
    ]);
  });

  it("includes scene breaks when requested", () => {
    const doc = schema.nodes.doc.create(null, [h("One", 1), p("Body"), h("Two", 2), sb()]);

    expect(buildOutline(doc, ["heading", "sceneBreak"])).toEqual([
      { pos: 0, type: "heading", level: 1, text: "One" },
      { pos: 11, type: "heading", level: 2, text: "Two" },
      { pos: 16, type: "sceneBreak", level: 0, text: "" },
    ]);
  });

  it("defaults the heading level to 1 when the attribute is missing", () => {
    const doc = schemaWithoutLevel.nodes.doc.create(null, [
      schemaWithoutLevel.nodes.heading.create(null, schemaWithoutLevel.text("No level")),
    ]);

    expect(buildOutline(doc, ["heading"])).toEqual([
      { pos: 0, type: "heading", level: 1, text: "No level" },
    ]);
  });

  it("returns empty text for an empty heading", () => {
    const doc = schema.nodes.doc.create(null, [h("", 2)]);

    expect(buildOutline(doc, ["heading"])).toEqual([
      { pos: 0, type: "heading", level: 2, text: "" },
    ]);
  });

  it("ignores nested headings that are not top-level nodes", () => {
    const doc = schema.nodes.doc.create(null, [
      schema.nodes.blockquote.create(null, [h("Nested", 3)]),
      h("Top", 1),
    ]);

    expect(buildOutline(doc, ["heading", "sceneBreak"])).toEqual([
      { pos: 10, type: "heading", level: 1, text: "Top" },
    ]);
  });
});
