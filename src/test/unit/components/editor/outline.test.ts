import { Schema, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";

import {
  buildOutline,
  findCurrentIndex,
  railLineWidth,
  railPlacement,
  railRowHeight,
  RAIL_GAP,
  RAIL_WIDTH,
  RAIL_ROW_IDEAL,
  RAIL_ROW_MIN,
} from "@/components/editor/outline";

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

describe("railLineWidth()", () => {
  it("shortens the line one step per heading level, with a floor for deep levels", () => {
    expect(railLineWidth(1)).toBe(24);
    expect(railLineWidth(2)).toBe(18);
    expect(railLineWidth(3)).toBe(12);
    expect(railLineWidth(6)).toBe(8); // floors at 8
  });
});

describe("railPlacement()", () => {
  const outerThreshold = RAIL_WIDTH + RAIL_GAP;
  const paddingThreshold = RAIL_WIDTH + 4;

  it("uses the outer margin when the page has enough space beside it", () => {
    expect(railPlacement(100, 140)).toBe(100 - RAIL_GAP - RAIL_WIDTH);
  });

  it("centres the rail in the page padding when the outer margin is too narrow", () => {
    expect(railPlacement(0, 32)).toBe(4);
    expect(railPlacement(20, 20 + 32)).toBe(24);
  });

  it("hides when neither the margin nor the padding fits", () => {
    expect(railPlacement(10, 10)).toBeNull();
    expect(railPlacement(outerThreshold - 1, outerThreshold - 1 + paddingThreshold - 1)).toBeNull();
  });

  it("accepts the exact outer-margin boundary", () => {
    expect(railPlacement(outerThreshold, outerThreshold + 40)).toBe(
      outerThreshold - RAIL_GAP - RAIL_WIDTH
    );
  });

  it("accepts the exact page-padding boundary", () => {
    expect(railPlacement(outerThreshold - 1, outerThreshold - 1 + paddingThreshold)).toBe(
      outerThreshold - 1 + Math.floor((paddingThreshold - RAIL_WIDTH) / 2)
    );
  });
});

describe("findCurrentIndex()", () => {
  it("returns -1 when the view is above the first heading", () => {
    expect(findCurrentIndex([10, 20, 30], 5)).toBe(-1);
  });

  it("returns the last heading at or above the view, with one pixel of slack", () => {
    expect(findCurrentIndex([10, 20, 30], 25)).toBe(1);
    expect(findCurrentIndex([10, 20, 30], 20)).toBe(1);
    expect(findCurrentIndex([10, 20, 30], 21)).toBe(1);
  });

  it("skips headings that are not laid out", () => {
    expect(findCurrentIndex([10, null, 30], 35)).toBe(2);
    expect(findCurrentIndex([10, null, 30], 15)).toBe(0);
    expect(findCurrentIndex([10, null, null, 40], 45)).toBe(3);
  });

  it("returns the last heading when the view is past it", () => {
    expect(findCurrentIndex([10, 20], 100)).toBe(1);
  });

  it("returns -1 when nothing is laid out", () => {
    expect(findCurrentIndex([null, null], 50)).toBe(-1);
  });
});

describe("railRowHeight()", () => {
  it("uses the ideal row height when there is room", () => {
    expect(railRowHeight(2, 100)).toEqual({ rowHeight: RAIL_ROW_IDEAL, overflows: false });
    expect(railRowHeight(0, 200)).toEqual({ rowHeight: RAIL_ROW_IDEAL, overflows: false });
  });

  it("compresses rows below the ideal without overflowing", () => {
    expect(railRowHeight(10, 60)).toEqual({ rowHeight: 6, overflows: false });
  });

  it("floors at the minimum and reports overflow", () => {
    expect(railRowHeight(20, 60)).toEqual({ rowHeight: RAIL_ROW_MIN, overflows: true });
  });
});
