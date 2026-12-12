// @vitest-environment jsdom
import { vi, describe, expect, it, beforeEach } from "vitest";
import { buildBook, buildChapter } from "@/test/support/fixtures";

const { mockToBlob, mockPdf, mockPdfLibLoad, mockEmbedFont } = vi.hoisted(() => {
  const mockToBlob = vi.fn().mockResolvedValue(new Blob(["fake-pdf"], { type: "application/pdf" }));
  const mockPdf = vi.fn().mockReturnValue({ toBlob: mockToBlob });
  const mockWidthOfTextAtSize = vi.fn().mockReturnValue(20);
  const mockEmbedFont = vi.fn().mockResolvedValue({ widthOfTextAtSize: mockWidthOfTextAtSize });
  const mockDrawText = vi.fn();
  const mockGetPages = vi.fn().mockReturnValue([
    { getSize: () => ({ width: 595, height: 842 }), drawText: mockDrawText },
    { getSize: () => ({ width: 595, height: 842 }), drawText: mockDrawText },
  ]);
  const mockSave = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]));
  const mockPdfLibLoad = vi.fn().mockResolvedValue({
    embedFont: mockEmbedFont,
    getPages: mockGetPages,
    save: mockSave,
  });
  return { mockToBlob, mockPdf, mockPdfLibLoad, mockEmbedFont };
});

vi.mock("@react-pdf/renderer", () => ({
  pdf: mockPdf,
  Font: { registerHyphenationCallback: mockPdf },
  Document: "Document",
  Page: "Page",
  View: "View",
  Text: "Text",
  Image: "Image",
  Link: "Link",
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
}));

vi.mock("pdf-lib", () => ({
  PDFDocument: { load: mockPdfLibLoad },
  StandardFonts: { TimesRoman: "TimesRoman", Helvetica: "Helvetica", Courier: "Courier" },
  rgb: (r: number, g: number, b: number) => ({ r, g, b }),
}));

vi.mock("../../../../features/export/pdf-document", () => ({
  PdfDocument: () => null,
}));

import { generatePdf, getPdfFilename } from "@/features/export/pdf-generator";
import { DEFAULT_PDF_OPTIONS } from "@/features/export/types";

describe("generatePdf()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockToBlob.mockResolvedValue(new Blob(["fake-pdf"], { type: "application/pdf" }));
  });

  it("throws when no chapters are selected for export", async () => {
    const book = buildBook();
    const chapters = [buildChapter({ isIncludedInExport: false })];

    await expect(generatePdf(book, chapters, DEFAULT_PDF_OPTIONS)).rejects.toThrow(
      "No chapters selected for export"
    );
  });

  it("returns a Blob when chapters exist", async () => {
    const book = buildBook();
    const chapters = [buildChapter({ isIncludedInExport: true })];

    const blob = await generatePdf(book, chapters, DEFAULT_PDF_OPTIONS);

    expect(blob).toBeInstanceOf(Blob);
  });

  it("calls pdf() to generate the document", async () => {
    const book = buildBook();
    const chapters = [buildChapter()];

    await generatePdf(book, chapters, DEFAULT_PDF_OPTIONS);

    expect(mockPdf).toHaveBeenCalledTimes(1);
    expect(mockToBlob).toHaveBeenCalledTimes(1);
  });

  it("filters out chapters not included in export", async () => {
    const book = buildBook();
    const included = buildChapter({
      title: "Included",
      isIncludedInExport: true,
      order: 1,
    });
    const excluded = buildChapter({
      title: "Excluded",
      isIncludedInExport: false,
      order: 2,
    });

    await generatePdf(book, [included, excluded], DEFAULT_PDF_OPTIONS);

    expect(mockPdf).toHaveBeenCalledTimes(1);
    const element = mockPdf.mock.calls[0][0];
    expect(element.props.chapters).toHaveLength(1);
    expect(element.props.chapters[0].title).toBe("Included");
  });

  it("sorts chapters by order", async () => {
    const book = buildBook();
    const second = buildChapter({ title: "Second", order: 2 });
    const first = buildChapter({ title: "First", order: 1 });

    await generatePdf(book, [second, first], DEFAULT_PDF_OPTIONS);

    const element = mockPdf.mock.calls[0][0];
    expect(element.props.chapters[0].title).toBe("First");
    expect(element.props.chapters[1].title).toBe("Second");
  });

  it("passes options to the PdfDocument element", async () => {
    const book = buildBook();
    const chapters = [buildChapter()];
    const options = { ...DEFAULT_PDF_OPTIONS, pageSize: "A5" as const };

    await generatePdf(book, chapters, options);

    const element = mockPdf.mock.calls[0][0];
    expect(element.props.options.pageSize).toBe("A5");
  });

  it("stamps page numbers via pdf-lib when includePageNumbers is true", async () => {
    const book = buildBook();
    const chapters = [buildChapter()];

    await generatePdf(book, chapters, { ...DEFAULT_PDF_OPTIONS, includePageNumbers: true });

    expect(mockPdfLibLoad).toHaveBeenCalledTimes(1);
    expect(mockEmbedFont).toHaveBeenCalledTimes(1);
    expect(mockEmbedFont).toHaveBeenCalledWith("TimesRoman");
  });

  it("skips page stamping when includePageNumbers is false", async () => {
    const book = buildBook();
    const chapters = [buildChapter()];

    await generatePdf(book, chapters, { ...DEFAULT_PDF_OPTIONS, includePageNumbers: false });

    expect(mockPdfLibLoad).not.toHaveBeenCalled();
  });

  it("calls onProgress callback with status messages", async () => {
    const book = buildBook();
    const chapters = [buildChapter()];
    const onProgress = vi.fn();

    await generatePdf(book, chapters, DEFAULT_PDF_OPTIONS, onProgress);

    expect(onProgress).toHaveBeenCalledWith("Preparing chapters...");
    expect(onProgress).toHaveBeenCalledWith("Generating PDF document...");
    expect(onProgress).toHaveBeenCalledWith("Adding page numbers...");
    expect(onProgress).toHaveBeenCalledWith("PDF generated successfully!");
  });
});

describe("getPdfFilename()", () => {
  it("returns a .pdf filename from book title", () => {
    const book = buildBook({ title: "My Book" });
    expect(getPdfFilename(book)).toBe("My_Book.pdf");
  });

  it("sanitizes special characters", () => {
    const book = buildBook({ title: 'A <Book> "Quoted"' });
    expect(getPdfFilename(book)).toBe("A_Book_Quoted.pdf");
  });

  it("replaces spaces with underscores", () => {
    const book = buildBook({ title: "Hello World Again" });
    expect(getPdfFilename(book)).toBe("Hello_World_Again.pdf");
  });

  it("truncates long titles to 100 characters", () => {
    const longTitle = "A".repeat(200);
    const book = buildBook({ title: longTitle });
    const filename = getPdfFilename(book);
    expect(filename.length).toBe(104);
  });
});
