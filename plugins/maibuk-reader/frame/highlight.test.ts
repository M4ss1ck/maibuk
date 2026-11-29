/** CodeBlock's highlighter and indenting (#956). */
import { describe, expect, it } from "vitest";
import { indentLines } from "./code-block";
import { highlightCss, highlightHtml, toLines } from "./highlight";

const kinds = (tokens: { kind: string; text: string }[]) =>
  tokens
    .filter((token) => token.text.trim() !== "")
    .map((token) => `${token.kind}:${token.text.trim()}`);

describe("highlightCss", () => {
  it("tells selectors, properties, values, comments, and punctuation apart", () => {
    expect(kinds(highlightCss("/* x */\na:hover { color: red; }"))).toEqual([
      "comment:/* x */",
      "selector:a:hover",
      "punctuation:{",
      "property:color",
      "punctuation::",
      "value:red",
      "punctuation:; }",
    ]);
  });

  it("reads rules inside @media as rules, not declarations", () => {
    expect(kinds(highlightCss("@media print { p { margin: 0 } }"))).toContain("selector:p");
  });
});

describe("highlightHtml", () => {
  it("tells tags, attributes, values, and text apart", () => {
    expect(kinds(highlightHtml('<p class="a">Hi</p><!-- c -->'))).toEqual([
      "punctuation:<",
      "selector:p",
      "property:class",
      "punctuation:=",
      'value:"a"',
      "punctuation:>",
      "text:Hi",
      "punctuation:</",
      "selector:p",
      "punctuation:>",
      "comment:<!-- c -->",
    ]);
  });
});

describe("toLines", () => {
  it("cuts lines and flags the runs and lines a mark covers", () => {
    const source = "a { x: 1; }\nb { y: url(z); }";
    const start = source.indexOf("url(z)");
    const lines = toLines(highlightCss(source), [{ start, end: start + 6 }]);
    expect(lines.map((line) => line.removed)).toEqual([false, true]);
    const removed = lines[1].tokens.filter((token) => token.removed).map((token) => token.text);
    expect(removed.join("")).toBe("url(z)");
  });
});

describe("indentLines", () => {
  it("indents and outdents every selected line, moving the selection with them", () => {
    const value = "a {\nb;\n  c;\n}";
    expect(indentLines(value, 4, 10, false)).toEqual({
      value: "a {\n  b;\n    c;\n}",
      selection: [6, 14],
    });
    expect(indentLines("a {\n  b;\n    c;\n}", 6, 14, true)).toEqual({
      value,
      selection: [4, 10],
    });
  });
});
