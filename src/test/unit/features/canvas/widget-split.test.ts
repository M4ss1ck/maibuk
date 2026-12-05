/**
 * Pure string tests for the Canvas Widget CSS/JS split. No DOM, no parsing
 * library: the document is only ever treated as text.
 */

import { describe, expect, it } from "vitest";
import { findWidgetParts, readWidgetPart, writeWidgetPart } from "@/features/canvas/widget-split";

const FULL =
  "<!doctype html><html><head><style>body{color:red}</style></head><body><div>hi</div><script>const x = 1;</script></body></html>";
const NO_STYLE = "<html><head><title>T</title></head><body><script>var a=1;</script></body></html>";
const MANY_SCRIPTS =
  "<head><style>.a{}</style></head><body><script>one()</script><script>two()</script><script>three()</script></body>";
const LAST_SRC =
  '<head><style>.a{}</style></head><body><script>inline()</script><script src="x.js">ignored()</script></body>';
const UPPER =
  '<HTML><HEAD><STYLE TYPE="text/css">.up{color:blue}</STYLE></HEAD><BODY><SCRIPT>UP()</SCRIPT></BODY></HTML>';
const COMMENT =
  "<!-- <style>.hidden{}</style><script>hidden()</script> --><html><head><style>.real{}</style></head><body><script>real()</script></body></html>";
const CDATA =
  "<html><head><style>.c{}</style></head><body><script>//<![CDATA[\nif (a < b) { run(); }\n//]]></script></body></html>";
const RAW =
  '<html><head><style>.raw{}</style></head><body><script>const s = "</div><style>.fake{}</style>"; run();</script></body></html>';
const EMPTY = "";
const CRLF =
  "<!doctype html>\r\n<html>\r\n<head>\r\n<style>\r\n.a { color: red; }\r\n</style>\r\n</head>\r\n<body>\r\n<script>\r\nf();\r\n</script>\r\n</body>\r\n</html>\r\n";

const FIXTURES = [FULL, NO_STYLE, MANY_SCRIPTS, LAST_SRC, UPPER, COMMENT, CDATA, RAW, EMPTY, CRLF];

describe("Canvas Widget parts", () => {
  it("round-trips every fixture byte-exactly for both parts", () => {
    for (const doc of FIXTURES) {
      for (const part of ["css", "js"] as const) {
        expect(writeWidgetPart(doc, part, readWidgetPart(doc, part))).toBe(doc);
      }
    }
  });

  it("reads the first style body and the last inline script body", () => {
    expect(readWidgetPart(FULL, "css")).toBe("body{color:red}");
    expect(readWidgetPart(FULL, "js")).toBe("const x = 1;");
    expect(readWidgetPart(MANY_SCRIPTS, "js")).toBe("three()");
    expect(readWidgetPart(LAST_SRC, "js")).toBe("inline()");
  });

  it("matches tag names case-insensitively", () => {
    expect(readWidgetPart(UPPER, "css")).toBe(".up{color:blue}");
    expect(readWidgetPart(UPPER, "js")).toBe("UP()");
  });

  it("ignores style and script tags inside HTML comments", () => {
    expect(readWidgetPart(COMMENT, "css")).toBe(".real{}");
    expect(readWidgetPart(COMMENT, "js")).toBe("real()");
  });

  it("keeps CDATA and raw text inside a script body", () => {
    expect(readWidgetPart(CDATA, "js")).toBe("//<![CDATA[\nif (a < b) { run(); }\n//]]>");
    expect(readWidgetPart(RAW, "js")).toBe('const s = "</div><style>.fake{}</style>"; run();');
    expect(readWidgetPart(RAW, "css")).toBe(".raw{}");
  });

  it("returns an empty string for absent parts", () => {
    expect(readWidgetPart(NO_STYLE, "css")).toBe("");
    expect(readWidgetPart(EMPTY, "css")).toBe("");
    expect(readWidgetPart(EMPTY, "js")).toBe("");
  });

  it("keeps CRLF line endings inside the bodies", () => {
    expect(readWidgetPart(CRLF, "css")).toBe("\r\n.a { color: red; }\r\n");
    expect(readWidgetPart(CRLF, "js")).toBe("\r\nf();\r\n");
  });

  it("reports body offsets, or null for absent parts", () => {
    const css = "body{color:red}";
    const js = "const x = 1;";
    expect(findWidgetParts(FULL)).toEqual({
      css: { from: FULL.indexOf(css), to: FULL.indexOf(css) + css.length },
      js: { from: FULL.indexOf(js), to: FULL.indexOf(js) + js.length },
    });
    expect(findWidgetParts(EMPTY)).toEqual({ css: null, js: null });
  });

  it("inserts CSS immediately before the first </head>", () => {
    expect(
      writeWidgetPart("<html><head><title>T</title></head><body></body></html>", "css", ".new{}")
    ).toBe("<html><head><title>T</title><style>.new{}</style></head><body></body></html>");
  });

  it("inserts CSS immediately after a <head> open tag with no closing tag", () => {
    expect(writeWidgetPart("<head>", "css", ".new{}")).toBe("<head><style>.new{}</style>");
  });

  it("creates a head with the style right after <html> when there is no head", () => {
    expect(writeWidgetPart("<html><body>x</body></html>", "css", ".new{}")).toBe(
      "<html><head><style>.new{}</style></head><body>x</body></html>"
    );
  });

  it("inserts CSS at offset 0 when there is no head or html", () => {
    expect(writeWidgetPart("plain", "css", ".new{}")).toBe("<style>.new{}</style>plain");
    expect(writeWidgetPart("", "css", ".new{}")).toBe("<style>.new{}</style>");
  });

  it("inserts JS immediately before the last </body>", () => {
    expect(writeWidgetPart("<html><body>one</body><body>two</body></html>", "js", "b()")).toBe(
      "<html><body>one</body><body>two<script>b()</script></body></html>"
    );
  });

  it("appends JS at the end when there is no </body>", () => {
    expect(writeWidgetPart("<html><body>x</html>", "js", "b()")).toBe(
      "<html><body>x</html><script>b()</script>"
    );
  });

  it("replaces only the body and keeps the open tag attributes", () => {
    const doc = '<style media="screen">.old{}</style><script type="module">old()</script>';
    expect(writeWidgetPart(doc, "css", ".new{}")).toBe(
      '<style media="screen">.new{}</style><script type="module">old()</script>'
    );
    expect(writeWidgetPart(doc, "js", "new()")).toBe(
      '<style media="screen">.old{}</style><script type="module">new()</script>'
    );
  });

  it("leaves the document unchanged when writing an empty absent part", () => {
    expect(writeWidgetPart(NO_STYLE, "css", "")).toBe(NO_STYLE);
    expect(writeWidgetPart(EMPTY, "js", "")).toBe(EMPTY);
  });

  it("clears the body when writing an empty text to an existing part", () => {
    expect(writeWidgetPart("<style>.x{}</style>", "css", "")).toBe("<style></style>");
  });
});
