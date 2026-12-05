import { describe, expect, it } from "vitest";
import { widgetTitle } from "@/features/canvas/widget";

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
