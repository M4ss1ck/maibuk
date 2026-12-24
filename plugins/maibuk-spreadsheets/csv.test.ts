import { describe, expect, it } from "vitest";
import { csvBytes, decodeCsv, parseCsv, toCsv } from "./csv";

describe("parseCsv", () => {
  it("reads quoted delimiters, quotes, newlines, a BOM, and CRLF or LF", () => {
    const text = '\uFEFFa,"b,c","say ""hi""","two\nlines"\r\n1,,3,\n';
    expect(parseCsv(text)).toEqual([
      ["a", "b,c", 'say "hi"', "two\nlines"],
      ["1", "", "3", ""],
    ]);
  });

  it.each([
    [
      "semicolon",
      'a;b;c\n1,5;"x,y,z";3',
      [
        ["a", "b", "c"],
        ["1,5", "x,y,z", "3"],
      ],
    ],
    [
      "tab",
      "a\tb\n1,5\t2",
      [
        ["a", "b"],
        ["1,5", "2"],
      ],
    ],
    [
      "comma",
      "name,note\nAna,a;b",
      [
        ["name", "note"],
        ["Ana", "a;b"],
      ],
    ],
  ])("detects a %s delimiter", (_name, text, rows) => {
    expect(parseCsv(text)).toEqual(rows);
  });

  it("returns no rows for an empty file and keeps a blank line between rows", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("a\n\nb")).toEqual([["a"], [""], ["b"]]);
  });
});

describe("writing CSV", () => {
  it("quotes per RFC 4180 with CRLF and leaves formula-like text as it is", () => {
    expect(
      toCsv([
        ["=1", "+2", "-3", "@x"],
        ['a"b', "c,d", "e\nf", " g "],
      ])
    ).toBe('=1,+2,-3,@x\r\n"a""b","c,d","e\nf", g \r\n');
  });

  it("starts the bytes with a UTF-8 BOM", () => {
    expect([...csvBytes("á")]).toEqual([0xef, 0xbb, 0xbf, 0xc3, 0xa1]);
  });

  it("decodes UTF-8, and Windows-1252 when the bytes are not UTF-8", () => {
    expect(decodeCsv(csvBytes("año"))).toBe("año");
    expect(decodeCsv(new Uint8Array([0x61, 0xf1, 0x6f]))).toBe("año");
  });
});
