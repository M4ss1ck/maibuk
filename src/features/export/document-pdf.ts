import { createElement } from "react";
import { pdf, Font, Document, Page, Text, View } from "@react-pdf/renderer";
import { createPdfStyles } from "@/features/export/pdf-styles";
import { processChapterHtml } from "@/features/export/html-sanitizer";
import { renderHtmlContent } from "@/features/export/pdf-content-renderer";
import { embeddedPdfFontFamilies } from "@/features/export/pdf-font-registration";
import { documentPdfText, hyphenateWord } from "@/features/export/pdf-text-support";
import { sanitizePdfText } from "@/features/export/pdf-generator";
import { DEFAULT_PDF_OPTIONS } from "@/features/export/types";

let hyphenationRegistered = false;

function ensureHyphenation() {
  if (hyphenationRegistered) return;
  Font.registerHyphenationCallback(hyphenateWord);
  hyphenationRegistered = true;
}

export async function generateDocumentPdf(html: string, title: string): Promise<Blob> {
  ensureHyphenation();

  const options = DEFAULT_PDF_OPTIONS;
  const fontFamilies = await embeddedPdfFontFamilies(documentPdfText(html, title));
  const styles = createPdfStyles(options, fontFamilies);
  const content = renderHtmlContent(processChapterHtml(html), styles);
  const safeTitle = sanitizePdfText(title).trim();

  const element = createElement(
    Document,
    { title: safeTitle || undefined },
    createElement(
      Page,
      { size: options.pageSize, style: styles.contentPage, wrap: true },
      safeTitle
        ? createElement(
            View,
            { style: styles.chapterHeader },
            createElement(Text, { style: styles.chapterTitle }, safeTitle)
          )
        : null,
      ...content
    )
  );

  return pdf(element).toBlob();
}
