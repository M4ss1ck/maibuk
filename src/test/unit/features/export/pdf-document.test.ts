// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-pdf/renderer", () => ({
  Document: "Document",
  Page: "Page",
  View: "View",
  Text: "Text",
  Image: "Image",
  Link: "Link",
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
}));

import { PdfDocument } from "@/features/export/pdf-document";
import { DEFAULT_PDF_OPTIONS } from "@/features/export/types";
import { buildBook, buildChapter } from "@/test/support/fixtures";

function collectText(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string") {
    out.push(node);
  } else if (Array.isArray(node)) {
    node.forEach((child) => {
      collectText(child, out);
    });
  } else if (node && typeof node === "object" && "props" in node) {
    collectText((node as { props?: { children?: unknown } }).props?.children, out);
  }
  return out;
}

const CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

describe("PdfDocument() text sanitization", () => {
  it("sanitizes cover metadata and document properties", () => {
    const book = buildBook({
      title: "My\x00Book",
      authorName: "Au\uD800thor",
      subtitle: "Sub\x01title",
    });

    const tree = PdfDocument({ book, chapters: [], options: DEFAULT_PDF_OPTIONS });
    const props = (tree as { props?: { title?: string; author?: string } }).props;

    expect(props?.title).toBe("MyBook");
    expect(props?.author).toBe("Author");

    const text = collectText(tree).join("");
    expect(text).toContain("MyBook");
    expect(text).toContain("Author");
    expect(text).toContain("Subtitle");
    expect(text).not.toMatch(CONTROL_CHARS);
    expect(text).not.toMatch(LONE_SURROGATE);
  });

  it("sanitizes table-of-contents entries, chapter titles and chapter bodies", () => {
    const chapters = [buildChapter({ title: "Cha\x00pter", content: "<p>Bo\x00dy\uD800</p>" })];

    const tree = PdfDocument({
      book: buildBook(),
      chapters,
      options: { ...DEFAULT_PDF_OPTIONS, includeTableOfContents: true },
    });

    const text = collectText(tree).join("");
    expect(text).toContain("Chapter");
    expect(text).toContain("Body");
    expect(text).not.toMatch(CONTROL_CHARS);
    expect(text).not.toMatch(LONE_SURROGATE);
  });
});
