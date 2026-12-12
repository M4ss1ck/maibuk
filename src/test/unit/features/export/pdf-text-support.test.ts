// @vitest-environment jsdom
import { inflateSync } from "node:zlib";
import { Document, Page, pdf, Text } from "@react-pdf/renderer";
import { PDFArray, PDFDocument, PDFRawStream, PDFRef, decodePDFRawStream } from "pdf-lib";
import { createElement } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { generateDocumentPdf } from "@/features/export/document-pdf";
import { generatePdf } from "@/features/export/pdf-generator";
import { DEFAULT_PDF_OPTIONS, PDF_BASE_FONT } from "@/features/export/types";
import {
  bookPdfText,
  builtInFontsCanRender,
  documentPdfText,
  hyphenateWord,
  sanitizePdfText,
} from "@/features/export/pdf-text-support";
import { buildBook, buildChapter } from "@/test/support/fixtures";

const nodeUint8Array = Object.getPrototypeOf(Buffer.prototype).constructor as typeof Uint8Array;

beforeAll(() => {
  vi.stubGlobal("Uint8Array", nodeUint8Array);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const winAnsi = new TextDecoder("windows-1252");
const CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

describe("sanitizePdfText()", () => {
  it("returns normal text unchanged", () => {
    expect(sanitizePdfText("Hello, world!")).toBe("Hello, world!");
  });

  it("preserves tabs, newlines, and carriage returns", () => {
    expect(sanitizePdfText("line1\nline2\ttab\r")).toBe("line1\nline2\ttab\r");
  });

  it("strips C0 control characters (except \\t \\n \\r)", () => {
    expect(sanitizePdfText("abc\x00\x01\x08\x0Bdef")).toBe("abcdef");
  });

  it("strips C1 control characters", () => {
    expect(sanitizePdfText("abc\x80\x9Fdef")).toBe("abcdef");
  });

  it("strips unpaired high surrogates", () => {
    expect(sanitizePdfText("abc\uD800def")).toBe("abcdef");
  });

  it("strips unpaired low surrogates", () => {
    expect(sanitizePdfText("abc\uDC00def")).toBe("abcdef");
  });

  it("preserves valid surrogate pairs (emoji)", () => {
    const emoji = "Hello 😊 World";
    expect(sanitizePdfText(emoji)).toBe(emoji);
  });
});

describe("PDF text extraction sanitization", () => {
  it("strips controls and lone surrogates from the document title and body", () => {
    const text = documentPdfText("<p>Bo\x00dy\uD800</p>", "Ti\x01tle\uDC00");

    expect(text).toContain("Title");
    expect(text).toContain("Body");
    expect(text).not.toMatch(CONTROL_CHARS);
    expect(text).not.toMatch(LONE_SURROGATE);
  });

  it("strips controls and lone surrogates from book metadata and chapter bodies", () => {
    const book = buildBook({
      title: "B\x00ook",
      authorName: "Au\uD800thor",
      subtitle: "Sub\x01title",
    });
    const chapter = buildChapter({
      title: "Cha\x00pter",
      content: "<p>Con\x00tent\uDC00</p>",
      isIncludedInExport: true,
    });

    const text = bookPdfText(book, [chapter]);

    expect(text).toContain("Book");
    expect(text).toContain("Author");
    expect(text).toContain("Subtitle");
    expect(text).toContain("Chapter");
    expect(text).toContain("Content");
    expect(text).not.toMatch(CONTROL_CHARS);
    expect(text).not.toMatch(LONE_SURROGATE);
  });

  it("keeps emoji pairs, tabs and newlines while sanitizing", () => {
    expect(documentPdfText("<p>hi 😊\tthere</p>", "T\x00")).toBe("T\nhi 😊\tthere");
  });
});

function readBackText(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString("latin1");
  const hexes: string[] = [];
  const streamStart = /stream\r?\n/g;
  let match = streamStart.exec(raw);
  while (match) {
    const start = match.index + match[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    let content = raw.slice(start, end);
    if (raw.lastIndexOf("/FlateDecode", match.index) > raw.lastIndexOf("<<", match.index)) {
      try {
        content = inflateSync(Buffer.from(content, "latin1")).toString("latin1");
      } catch {
        match = streamStart.exec(raw);
        continue;
      }
    }
    if (/\bBT\b/.test(content) && /\bET\b/.test(content)) {
      for (const hex of content.matchAll(/<([0-9A-Fa-f]+)>/g)) {
        hexes.push(hex[1] ?? "");
      }
    }
    match = streamStart.exec(raw);
  }
  const decoded: number[] = [];
  for (const hex of hexes) {
    for (let i = 0; i + 1 < hex.length; i += 2) {
      decoded.push(Number.parseInt(hex.slice(i, i + 2), 16));
    }
  }
  return winAnsi.decode(Uint8Array.from(decoded));
}

async function renderAndReadBack(text: string): Promise<string> {
  const element = createElement(
    Document,
    null,
    createElement(
      Page,
      { size: "A4", style: { padding: 20 } },
      createElement(Text, { style: { fontFamily: PDF_BASE_FONT, fontSize: 8 } }, text)
    )
  );
  const blob = await pdf(element).toBlob();
  return readBackText(new Uint8Array(await blob.arrayBuffer()));
}

async function pageTexts(bytes: Uint8Array): Promise<string[]> {
  const document = await PDFDocument.load(bytes);
  return document.getPages().map((page) => {
    const contents = page.node.Contents();
    if (!contents) return "";
    const objects = contents instanceof PDFArray ? contents.asArray() : [contents];
    const chunks: Uint8Array[] = [];
    for (const object of objects) {
      const stream = object instanceof PDFRef ? document.context.lookup(object) : object;
      if (stream instanceof PDFRawStream) chunks.push(decodePDFRawStream(stream).decode());
    }
    return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("latin1");
  });
}

describe("builtInFontsCanRender()", () => {
  it("treats the empty string and whitespace as renderable", () => {
    expect(builtInFontsCanRender("")).toBe(true);
    expect(builtInFontsCanRender("\n\t")).toBe(true);
  });

  it("rejects one Polish word inside otherwise English text", () => {
    expect(builtInFontsCanRender("The word is żółć in Polish")).toBe(false);
  });
});

describe("builtInFontsCanRender() against a real render", () => {
  const samples: Array<[string, string, boolean]> = [
    ["fr", "Où est la forêt ? Ça coûte déjà très cher, œuvre", true],
    ["de", "Größe, Äpfel, Übermut, Straße", true],
    ["pt", "Não há ação no coração de você", true],
    ["pl", "Zażółć gęślą jaźń", false],
    ["tr", "Işık, şeker, dağ, İstanbul", false],
    ["ru", "Съешь ещё этих мягких булок", false],
    ["uk", "Їжак і ґедзь", false],
    ["el", "Καλημέρα κόσμε", false],
    ["zh", "你好世界", false],
    ["ar", "مرحبا بالعالم", false],
    ["en", "The quick brown fox — “quoted” … €5", true],
    ["es", "¿Dónde está el niño? ¡Mañana!", true],
  ];

  it.each(samples)("%s sample matches what the encoder reads back", async (_name, sample) => {
    const readback = await renderAndReadBack(sample);
    expect(builtInFontsCanRender(sample)).toBe(readback === sample);
  });

  it.each(samples)("%s sample keeps its pinned answer", (_name, sample, expected) => {
    expect(builtInFontsCanRender(sample)).toBe(expected);
  });
});

describe("builtInFontsCanRender() character sweep", () => {
  const cp1252Specials = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
  const accepted: string[] = [];
  for (let code = 0x21; code <= 0x7e; code++) {
    accepted.push(String.fromCharCode(code));
  }
  for (let code = 0xa1; code <= 0xff; code++) {
    if (code === 0xad) continue;
    accepted.push(String.fromCharCode(code));
  }
  accepted.push(...cp1252Specials);

  it("is the same set the renderer round-trips", async () => {
    const offenders: string[] = [];
    for (const char of accepted) {
      expect(builtInFontsCanRender(char)).toBe(true);
      const readback = await renderAndReadBack(char);
      if (readback !== char) {
        offenders.push(`U+${char.codePointAt(0)?.toString(16).toUpperCase()} (${char})`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("documentPdfText()", () => {
  it("includes the title, the body text, decoded entities, and moved endnotes", () => {
    const html =
      '<p>Un caf&oacute; con <sup data-footnote="" data-footnote-content="Nota al pie" data-footnote-id="fn-1"></sup></p>';
    const text = documentPdfText(html, "Mi documento");

    expect(text).toContain("Mi documento");
    expect(text).toContain("Un cafó con");
    expect(text).toContain("Nota al pie");
  });
});

describe("endnote backlinks", () => {
  const html =
    '<p>Plain text<sup data-footnote="" data-footnote-content="A note" data-footnote-id="fn-1"></sup></p>';

  it("do not make English text with a footnote warn", () => {
    expect(builtInFontsCanRender(documentPdfText(html, "Title"))).toBe(true);
  });

  it("are left out of the real PDF, where the arrow would print as a copyright sign", async () => {
    const blob = await generateDocumentPdf(html, "Title");
    const readback = readBackText(new Uint8Array(await blob.arrayBuffer()));
    expect(readback).toContain("A note");
    expect(readback).not.toContain("©");
  });
});

describe("bookPdfText()", () => {
  it("includes book metadata and only included chapters", () => {
    const book = buildBook({
      title: "Título del libro",
      authorName: "Ana Pérez",
      subtitle: "Un subtítulo",
    });
    const included = buildChapter({
      title: "Capítulo incluido",
      content: "<p>Texto incluido</p>",
      isIncludedInExport: true,
    });
    const excluded = buildChapter({
      title: "Capítulo excluido",
      content: "<p>Zażółć gęślą jaźń</p>",
      isIncludedInExport: false,
    });

    const text = bookPdfText(book, [included, excluded]);

    expect(text).toContain("Título del libro");
    expect(text).toContain("Ana Pérez");
    expect(text).toContain("Un subtítulo");
    expect(text).toContain("Capítulo incluido");
    expect(text).toContain("Texto incluido");
    expect(text).not.toContain("Capítulo excluido");
    expect(text).not.toContain("Zażółć");
  });

  it("skips the title, subtitle, and author when a cover image replaces them", () => {
    const book = buildBook({
      title: "Zażółć",
      authorName: "Gęślą",
      subtitle: "Jaźń",
      coverImagePath: "data:image/png;base64,AA==",
    });

    expect(builtInFontsCanRender(bookPdfText(book, []))).toBe(true);
  });
});

describe("hyphenateWord()", () => {
  it("leaves a short Latin word whole", () => {
    expect(hyphenateWord("Zażółć")).toEqual(["Zażółć"]);
  });

  it("chunks a long Latin word exactly as before", () => {
    expect(hyphenateWord("a".repeat(30))).toEqual(["a".repeat(16), "a".repeat(14)]);
  });

  it("breaks a Han run after every character", () => {
    expect(hyphenateWord("你好")).toEqual(["你", "", "好", ""]);
  });

  it("breaks a kana run after every character", () => {
    expect(hyphenateWord("かな")).toEqual(["か", "", "な", ""]);
    expect(hyphenateWord("カナ")).toEqual(["カ", "", "ナ", ""]);
  });
});

describe("generatePdf() against a real render", () => {
  const longChapter = (order: number) =>
    buildChapter({
      title: `Chapter ${order}`,
      order,
      content: `<p>${"Maibuk keeps the pages flowing with plain words. ".repeat(200)}</p>`,
    });

  it("paginates a book and numbers pages from the second one", async () => {
    const book = buildBook({ title: "Book", authorName: "Author" });

    const blob = await generatePdf(book, [longChapter(1), longChapter(2)], {
      ...DEFAULT_PDF_OPTIONS,
      includeTableOfContents: false,
      includePageNumbers: true,
    });

    const pages = await pageTexts(new Uint8Array(await blob.arrayBuffer()));

    expect(pages.length).toBeGreaterThan(2);
    expect(pages[0]).not.toMatch(/<31> Tj/);
    expect(pages[1]).toMatch(/<31> Tj/);
    expect(pages[2]).toMatch(/<32> Tj/);
  });
});
