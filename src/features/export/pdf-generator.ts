import { createElement, type ReactElement } from "react";
import { pdf, Font, type DocumentProps } from "@react-pdf/renderer";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Book } from "@/features/books/types";
import type { Chapter } from "@/features/chapters/types";
import type { PdfExportOptions } from "@/features/export/types";
import { PdfDocument } from "@/features/export/pdf-document";
import { embeddedPdfFontFamilies } from "@/features/export/pdf-font-registration";
import { getMargins } from "@/features/export/pdf-styles";
import { bookPdfText, hyphenateWord } from "@/features/export/pdf-text-support";

export function sanitizePdfText(text: string): string {
  let clean = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, "");
  clean = clean.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, "");
  clean = clean.replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
  return clean;
}

let hyphenationRegistered = false;

function ensureHyphenation() {
  if (hyphenationRegistered) return;
  Font.registerHyphenationCallback(hyphenateWord);
  hyphenationRegistered = true;
}

async function stampPageNumbers(
  rawBlob: Blob,
  options: PdfExportOptions,
  skipFirstPage: boolean
): Promise<Blob> {
  const bytes = new Uint8Array(await rawBlob.arrayBuffer());
  const pdfDoc = await PDFDocument.load(bytes);
  const font = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const margins = getMargins(options.margins);
  const fontSize = 10;
  const pages = pdfDoc.getPages();

  const startIndex = skipFirstPage ? 1 : 0;

  for (let i = startIndex; i < pages.length; i++) {
    const page = pages[i];
    const { width } = page.getSize();
    const displayNumber = skipFirstPage ? i : i + 1;
    const text = String(displayNumber);
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    page.drawText(text, {
      x: (width - textWidth) / 2,
      y: margins.bottom * 0.45,
      size: fontSize,
      font,
      color: rgb(0.4, 0.4, 0.4),
    });
  }

  const stampedBytes = await pdfDoc.save();
  return new Blob([stampedBytes.buffer as ArrayBuffer], { type: "application/pdf" });
}

export async function generatePdf(
  book: Book,
  chapters: Chapter[],
  options: PdfExportOptions,
  onProgress?: (message: string) => void
): Promise<Blob> {
  ensureHyphenation();

  onProgress?.("Preparing chapters...");

  const exportChapters = chapters
    .filter((ch) => ch.isIncludedInExport)
    .sort((a, b) => a.order - b.order);

  if (exportChapters.length === 0) {
    throw new Error("No chapters selected for export");
  }

  const sanitizedBook: Book = {
    ...book,
    title: sanitizePdfText(book.title),
    authorName: sanitizePdfText(book.authorName),
    subtitle: book.subtitle ? sanitizePdfText(book.subtitle) : book.subtitle,
  };

  onProgress?.("Generating PDF document...");

  const fontFamilies = await embeddedPdfFontFamilies(bookPdfText(sanitizedBook, exportChapters));

  const element = createElement(PdfDocument, {
    book: sanitizedBook,
    chapters: exportChapters,
    options,
    fontFamilies,
  });

  let blob = await pdf(element as ReactElement<DocumentProps>).toBlob();

  if (options.includePageNumbers) {
    onProgress?.("Adding page numbers...");
    blob = await stampPageNumbers(blob, options, true);
  }

  onProgress?.("PDF generated successfully!");

  return blob;
}

export function getPdfFilename(book: Book): string {
  const sanitizedTitle = book.title
    .replace(/[<>:"/\\|?*]/g, "")
    .replace(/\s+/g, "_")
    .substring(0, 100);

  return `${sanitizedTitle}.pdf`;
}
