// @vitest-environment jsdom
import { vi, describe, expect, it, beforeEach } from "vitest";

const { mockToBlob, mockPdf } = vi.hoisted(() => {
  const mockToBlob = vi.fn().mockResolvedValue(new Blob(["fake-pdf"], { type: "application/pdf" }));
  const mockPdf = vi.fn().mockReturnValue({ toBlob: mockToBlob });
  return { mockToBlob, mockPdf };
});

vi.mock("@react-pdf/renderer", () => ({
  pdf: mockPdf,
  Font: { registerHyphenationCallback: vi.fn() },
  Document: "Document",
  Page: "Page",
  View: "View",
  Text: "Text",
  Image: "Image",
  Link: "Link",
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
}));

import { generateDocumentPdf } from "@/features/export/document-pdf";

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

describe("generateDocumentPdf()", () => {
  beforeEach(() => {
    mockPdf.mockClear();
    mockToBlob.mockClear();
  });

  it("returns the rendered PDF blob", async () => {
    const blob = await generateDocumentPdf("<p>Hello</p>", "My Note");
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(mockPdf).toHaveBeenCalledTimes(1);
    expect(mockToBlob).toHaveBeenCalledTimes(1);
  });

  it("renders without throwing when the title is empty", async () => {
    await expect(generateDocumentPdf("<p>Body only</p>", "")).resolves.toBeInstanceOf(Blob);
    expect(mockPdf).toHaveBeenCalledTimes(1);
  });

  it("sanitizes the title and the body text before rendering", async () => {
    await generateDocumentPdf("<p>Bo\x00dy\uD800</p>", "My\x00 Title\uDC00");

    const element = mockPdf.mock.calls[0][0] as { props?: { title?: string } };
    expect(element.props?.title).toBe("My Title");

    const text = collectText(element).join("");
    expect(text).toContain("My Title");
    expect(text).toContain("Body");
    expect(text).not.toMatch(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/);
    expect(text).not.toMatch(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
    );
  });
});
