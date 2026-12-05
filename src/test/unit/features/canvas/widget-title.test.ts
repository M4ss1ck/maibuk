import { describe, expect, it } from "vitest";
import type { WidgetFitLimits, WidgetCanvasNode } from "@/features/canvas/types";
import {
  clampWidgetEdge,
  fitWidgetSize,
  parseWidgetStorage,
  widgetFitLimits,
  widgetTitle,
  WIDGET_DEFAULT_FIT_LIMITS,
  WIDGET_STORAGE_LIMIT_BYTES,
} from "@/features/canvas/widget";

describe("widgetTitle", () => {
  it("reads the first title's text", () => {
    expect(
      widgetTitle("<html><head><title>My widget</title></head><body><p>Hello</p></body></html>")
    ).toBe("My widget");
  });

  it("returns an empty string when there is no title", () => {
    expect(widgetTitle("<p>No title here</p>")).toBe("");
  });

  it("decodes the five supported entities", () => {
    expect(
      widgetTitle("<title>Tom &amp; Jerry &lt;3 &gt;all &quot;hi&quot; &#39;yo&#39;</title>")
    ).toBe("Tom & Jerry <3 >all \"hi\" 'yo'");
  });

  it("leaves an encoded ampersand's own entity encoded", () => {
    expect(widgetTitle("<title>A &amp;lt; B</title>")).toBe("A &lt; B");
  });

  it("collapses whitespace and trims", () => {
    expect(widgetTitle("<title>\n  A   spaced\t title \r\n </title>")).toBe("A spaced title");
  });

  it("matches a TITLE tag case-insensitively", () => {
    expect(widgetTitle("<TITLE>Loud title</TITLE>")).toBe("Loud title");
  });
});

describe("clampWidgetEdge", () => {
  it("keeps a value inside the limits", () => {
    expect(clampWidgetEdge(320, 160, 960)).toBe(320);
  });

  it("raises a value below the minimum", () => {
    expect(clampWidgetEdge(10, 160, 960)).toBe(160);
  });

  it("lowers a value above the maximum", () => {
    expect(clampWidgetEdge(1200, 160, 960)).toBe(960);
  });

  it("takes the minimum for a non-finite value", () => {
    expect(clampWidgetEdge(Number.NaN, 160, 960)).toBe(160);
  });
});

describe("fitWidgetSize", () => {
  const limits: WidgetFitLimits = {
    minWidth: 160,
    maxWidth: 960,
    minHeight: 120,
    maxHeight: 800,
  };

  it("rounds each measured dimension to an integer", () => {
    expect(fitWidgetSize({ width: 320.6, height: 240.4 }, limits)).toEqual({
      width: 321,
      height: 240,
    });
  });

  it("clamps oversized and undersized dimensions into the limits", () => {
    expect(fitWidgetSize({ width: 1200, height: 50 }, limits)).toEqual({
      width: 960,
      height: 120,
    });
    expect(fitWidgetSize({ width: 10, height: 900 }, limits)).toEqual({
      width: 160,
      height: 800,
    });
  });

  it("falls back to the minimum for non-finite measurements", () => {
    expect(fitWidgetSize({ width: Number.NaN, height: Number.POSITIVE_INFINITY }, limits)).toEqual({
      width: 160,
      height: 120,
    });
  });
});

describe("widgetFitLimits", () => {
  const widget = (fitLimits?: WidgetFitLimits): WidgetCanvasNode => ({
    id: "w1",
    kind: "widget",
    html: "<p>original</p>",
    width: 320,
    height: 240,
    position: { x: 0, y: 0 },
    live: false,
    permissions: {
      network: false,
      forms: false,
      modals: false,
      popups: false,
      downloads: false,
    },
    ...(fitLimits ? { fitLimits } : {}),
    storage: {},
  });

  it("returns the node's own limits when it has them", () => {
    const own: WidgetFitLimits = {
      minWidth: 200,
      maxWidth: 800,
      minHeight: 150,
      maxHeight: 600,
    };
    expect(widgetFitLimits(widget(own))).toBe(own);
  });

  it("returns the shipped defaults when the node has none", () => {
    expect(widgetFitLimits(widget())).toEqual({
      minWidth: 160,
      maxWidth: 960,
      minHeight: 120,
      maxHeight: 800,
    });
    expect(widgetFitLimits(widget())).toBe(WIDGET_DEFAULT_FIT_LIMITS);
  });
});

describe("parseWidgetStorage", () => {
  it("returns a copy of a bag whose own values are all strings", () => {
    const input = { theme: "dark", last: "42" };
    const parsed = parseWidgetStorage(input);

    expect(parsed).toEqual({ theme: "dark", last: "42" });
    expect(parsed).not.toBe(input);
    if (parsed) parsed.theme = "light";
    expect(input.theme).toBe("dark");
  });

  it("accepts an empty bag", () => {
    expect(parseWidgetStorage({})).toEqual({});
  });

  it("rejects non-objects", () => {
    expect(parseWidgetStorage(null)).toBeNull();
    expect(parseWidgetStorage(undefined)).toBeNull();
    expect(parseWidgetStorage("a bag")).toBeNull();
    expect(parseWidgetStorage(42)).toBeNull();
  });

  it("rejects arrays", () => {
    expect(parseWidgetStorage(["a", "b"])).toBeNull();
  });

  it("drops non-string entries and keeps the string ones", () => {
    expect(parseWidgetStorage({ theme: "dark", count: 3 })).toEqual({ theme: "dark" });
  });

  it("rejects a bag over the serialized size limit", () => {
    expect(parseWidgetStorage({ big: "x".repeat(WIDGET_STORAGE_LIMIT_BYTES) })).toBeNull();
  });
});
