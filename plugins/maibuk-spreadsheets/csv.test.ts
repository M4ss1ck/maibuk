import { describe, expect, it } from "vitest";
import { csvBytes, decodeCsv, parseCsv, toCsv } from "./csv";

describe("parseCsv", () => {
  it("reads quoted delimiters, quotes, newlines, a BOM, and CRLF or LF", () => {
    const text = '\uFEFFa,"b,c","say ""hi""","two\nlines"\r\n1,,3,\n';
    expect(parseCsv(text).rows).toEqual([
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
    [
      "semicolon beside more decimal commas",
      "1,5;2,5;3,5\n4,5;5,5;6,5",
      [
        ["1,5", "2,5", "3,5"],
        ["4,5", "5,5", "6,5"],
      ],
    ],
    [
      "semicolon in rows of different length",
      "1,5;2,5;3,5\n4,5;5,5",
      [
        ["1,5", "2,5", "3,5"],
        ["4,5", "5,5"],
      ],
    ],
    [
      "comma in rows of numbers of different length",
      "1,2,3\n4,5",
      [
        ["1", "2", "3"],
        ["4", "5"],
      ],
    ],
  ])("detects a %s delimiter", (_name, text, rows) => {
    expect(parseCsv(text).rows).toEqual(rows);
  });

  it("returns no rows for an empty file and keeps a blank line between rows", () => {
    expect(parseCsv("").rows).toEqual([]);
    expect(parseCsv("a\n\nb").rows).toEqual([["a"], [""], ["b"]]);
  });
});

describe("the decimal separator of a CSV file", () => {
  it.each([
    ["a;b\n1,250;2", ","],
    ["a;b\n1,250;0,5", ","],
    ["a;b\n1,250;0.5", "."],
    ["a;b\n1.250;2", ","],
    ["a\tb\n1,250\t2", "."],
    ["a\tb\n1,250\t1,5", ","],
    ["a\tb\n1,250\t1.234,5", ","],
    ['a,b\n"1,250",2', "."],
    ['a,b\n"1,250","0,125"', ","],
    ['a,b\n"1,5",x', ","],
    ['a,b\n"1,250",1.5', "."],
    ['a,b\n"1,234.56",1', "."],
    ["a;b\n1.234.567;1", ","],
    ['a,b\n"1,234,567",1', "."],
    ["a;b\n12.5%;1", "."],
    ["a;b\n$1.5;1", "."],
    ["a;b\n1.2.2024;007.5", ","],
  ])("%j has %j", (text, decimal) => {
    expect(parseCsv(text).decimal).toBe(decimal);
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

  it("separates with a semicolon beside a decimal comma, also when there is one column", () => {
    expect(toCsv([["1,5", "a;b"]], ",")).toBe('1,5;"a;b"\r\n');
    expect(toCsv([["1,250"], ["2,5"]], ",")).toBe("1,250;\r\n2,5;\r\n");
  });

  it("quotes what another reader could take for a delimiter", () => {
    expect(toCsv([["a;b", "c\td"]])).toBe('"a;b","c\td"\r\n');
  });

  it("starts the bytes with a UTF-8 BOM", () => {
    expect([...csvBytes("á")]).toEqual([0xef, 0xbb, 0xbf, 0xc3, 0xa1]);
  });

  it("decodes UTF-8, and Windows-1252 when the bytes are not UTF-8", () => {
    expect(decodeCsv(csvBytes("año"))).toBe("año");
    expect(decodeCsv(new Uint8Array([0x61, 0xf1, 0x6f]))).toBe("año");
  });
});
