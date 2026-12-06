// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  BEND_SNAP,
  type LabelLayoutInput,
  LABEL_LINE_HEIGHT,
  MIN_LABEL_WIDTH,
  bendFromPoint,
  browserLabelMeasure,
  labelBendPath,
  layoutLabel,
} from "@/lib/label-layout";

const measure = (line: string) => line.length * 3;

const label = (over: Partial<LabelLayoutInput> = {}): LabelLayoutInput => ({
  text: "Gulf",
  size: 6,
  width: 55,
  sizing: "auto",
  ...over,
});

describe("host Label layout", () => {
  it("lays out one auto line at its measured width and cap-size height", () => {
    const layout = layoutLabel(label({ text: "Gulf of Mexico" }), measure);
    expect(layout.lines).toEqual(["Gulf of Mexico"]);
    expect(layout.width).toBe(42);
    expect(layout.height).toBe(6);
    expect(layout.lineHeight).toBeCloseTo(6 * LABEL_LINE_HEIGHT, 10);
  });

  it("stacks auto lines at Enter and sizes the box to the longest line", () => {
    const layout = layoutLabel(label({ text: "North\nSea\nCoast" }), measure);
    expect(layout.lines).toEqual(["North", "Sea", "Coast"]);
    expect(layout.width).toBe(15);
    expect(layout.height).toBeCloseTo(6 + 2 * 7.2, 10);
  });

  it("collapses whitespace in auto lines the way the browser does", () => {
    expect(layoutLabel(label({ text: "  Gulf   of  " }), measure).lines).toEqual(["Gulf of"]);
  });

  it("lays out the placeholder when an empty label has one", () => {
    const layout = layoutLabel(label({ text: "" }), measure, "Write your text here");
    expect(layout.lines).toEqual(["Write your text here"]);
    expect(layout.placeholder).toBe(true);
    expect(layout.width).toBe(60);
  });

  it("lays out an empty label as one empty line at the minimum width without a placeholder", () => {
    const layout = layoutLabel(label({ text: "" }), measure);
    expect(layout.lines).toEqual([""]);
    expect(layout.placeholder).toBe(false);
    expect(layout.width).toBe(MIN_LABEL_WIDTH);
    expect(layout.width).toBe(1);
  });

  it("measures a one-letter label at a positive width", () => {
    const layout = layoutLabel(label({ text: "A" }), measure);
    expect(layout.width).toBe(3);
    expect(layout.width).toBeGreaterThan(0);
  });

  it("wraps a fixed label at its stored width without losing words", () => {
    const text = "The Gulf of Mexico and the Caribbean Sea";
    const layout = layoutLabel(label({ text, sizing: "fixed", width: 30 }), measure);
    expect(layout.lines.length).toBeGreaterThan(1);
    for (const line of layout.lines) {
      expect(measure(line)).toBeLessThanOrEqual(30);
    }
    expect(layout.lines.join(" ")).toBe(text);
    expect(layout.width).toBe(30);
    expect(layout.height).toBeCloseTo(6 + (layout.lines.length - 1) * 7.2, 10);
  });

  it("keeps Enter breaks in a fixed label even when the text fits", () => {
    expect(
      layoutLabel(label({ text: "North\nSea", sizing: "fixed", width: 200 }), measure).lines
    ).toEqual(["North", "Sea"]);
  });

  it("breaks a word wider than a fixed box between its letters", () => {
    const layout = layoutLabel(label({ text: "Mississippi", sizing: "fixed", width: 10 }), measure);
    expect(layout.lines.length).toBeGreaterThan(1);
    for (const line of layout.lines) {
      expect(measure(line) <= 10 || line.length === 1).toBe(true);
    }
    expect(layout.lines.join("")).toBe("Mississippi");
  });

  it("falls back to half an em per character when the canvas has no 2d context", () => {
    const measured = browserLabelMeasure({ font: "Georgia", size: 10, weight: "normal" });
    expect(measured("abcd")).toBe(20);
  });
});

describe("Label bend path", () => {
  /** The middle of a 40-unit chord at (20, 30), upright and flat. */
  const chord = (over: Partial<{ x: number; y: number; rotation: number }> = {}) => ({
    x: 20,
    y: 30,
    rotation: 0,
    ...over,
  });

  it("draws the baseline as a quadratic bowed by its bend", () => {
    expect(labelBendPath(40, 0, 30)).toBe("M 0 30 Q 20 30 40 30");
    // A bend of 8 lifts the apex 8 units above the chord, so the control point,
    // which a quadratic only reaches half way to, sits 16 units above it.
    expect(labelBendPath(40, 8, 30)).toBe("M 0 30 Q 20 14 40 30");
    expect(labelBendPath(40, -3, 30)).toBe("M 0 30 Q 20 36 40 30");
  });

  it("rounds path coordinates to hundredths", () => {
    expect(labelBendPath(10, 1 / 3, 0)).toBe("M 0 0 Q 5 -0.67 10 0");
  });

  it("reads a pointer's distance from the chord as the bend it asks for", () => {
    const flat = chord();
    // Eight units straight above the chord's middle is a bend of 8: the same
    // sagitta `labelBendPath` bows the name by.
    expect(bendFromPoint(flat, [20, 22])).toBe(8);
    // The other side of the chord bows the name the other way.
    expect(bendFromPoint(flat, [20, 38])).toBe(-8);
    // A point on the chord's line is a straight name, whether it sits between
    // the ends or past them: the handle measures the chord's line, not its ends.
    expect(bendFromPoint(flat, [20, 30])).toBe(0);
    expect(bendFromPoint(flat, [60, 22])).toBe(8);
  });

  it("reads the bend in the label's own turned frame, not the page's", () => {
    // A quarter turn clockwise makes the label's top face page +x, so eight
    // units that way is the bend, exactly as the baseline bows it.
    const turned = chord({ rotation: 90 });
    expect(bendFromPoint(turned, [28, 30])).toBe(8);
    expect(bendFromPoint(turned, [12, 30])).toBe(-8);
    expect(bendFromPoint(turned, [20, 30])).toBe(0);
    // The apex the baseline draws reads back as the bend it was drawn from.
    const angle = (turned.rotation * Math.PI) / 180;
    const apex: [number, number] = [turned.x + 8 * Math.sin(angle), turned.y - 8 * Math.cos(angle)];
    expect(bendFromPoint(turned, apex)).toBe(8);
  });

  it("rounds the bend to a tenth", () => {
    expect(bendFromPoint(chord(), [20, 30 - 8.26])).toBe(8.3);
  });

  it("snaps a bend too small to see back to straight", () => {
    expect(BEND_SNAP).toBe(0.5);
    expect(bendFromPoint(chord(), [20, 30 - 0.4])).toBe(0);
  });
});
