import { StyleSheet } from "@react-pdf/renderer";
import type { PdfExportOptions, PdfMarginPreset } from "@/features/export/types";
import { PDF_BASE_FONT } from "@/features/export/types";

const MARGIN_PRESETS: Record<
  PdfMarginPreset,
  { top: number; bottom: number; left: number; right: number }
> = {
  standard: { top: 71, bottom: 71, left: 57, right: 57 },
  wide: { top: 85, bottom: 85, left: 85, right: 85 },
  narrow: { top: 43, bottom: 43, left: 43, right: 43 },
};

export function getMargins(preset: PdfMarginPreset) {
  return MARGIN_PRESETS[preset];
}

export function createPdfStyles(options: PdfExportOptions, fontFamilies?: string[]) {
  const margins = MARGIN_PRESETS[options.margins];
  const fontFamily = fontFamilies ?? PDF_BASE_FONT;
  const codeFontFamily = fontFamilies ? ["Courier", ...fontFamilies] : "Courier";
  const baseFontSize = 12;

  return StyleSheet.create({
    coverPage: {
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
    },
    contentPage: {
      paddingTop: margins.top,
      paddingBottom: margins.bottom + 24,
      paddingLeft: margins.left,
      paddingRight: margins.right,
      fontFamily,
      fontSize: baseFontSize,
      color: "#000",
    },

    coverImage: {
      width: "100%",
      height: "100%",
    },
    coverTitle: {
      fontSize: 36,
      fontFamily,
      textAlign: "center",
      marginBottom: 12,
    },
    coverSubtitle: {
      fontSize: 18,
      fontStyle: "italic",
      fontFamily,
      textAlign: "center",
      color: "#555",
      marginBottom: 48,
    },
    coverAuthor: {
      fontSize: 18,
      fontFamily,
      textAlign: "center",
      color: "#333",
      marginTop: 72,
    },

    tocContainer: {
      marginBottom: 24,
    },
    tocTitle: {
      fontSize: 24,
      fontFamily,
      textAlign: "center",
      marginBottom: 48,
    },
    tocEntry: {
      fontSize: 14,
      fontFamily,
      marginBottom: 8,
    },
    tocLink: {
      color: "#000",
      textDecoration: "none",
    },

    chapterContainer: {},
    chapterHeader: {
      textAlign: "center",
      marginBottom: 36,
      paddingTop: 48,
    },
    chapterNumber: {
      fontSize: 14,
      fontFamily,
      letterSpacing: 3,
      color: "#666",
      marginBottom: 8,
      textAlign: "center",
      textTransform: "uppercase",
    },
    chapterTitle: {
      fontSize: 28,
      fontFamily,
      textAlign: "center",
      lineHeight: 1.2,
    },

    paragraph: {
      marginBottom: 9,
      textAlign: "justify",
      fontFamily,
      fontSize: baseFontSize,
      lineHeight: 1.6,
    },
    heading1: {
      fontSize: 24,
      fontFamily,
      marginTop: 18,
      marginBottom: 6,
      minPresenceAhead: 40,
    },
    heading2: {
      fontSize: 20,
      fontFamily,
      marginTop: 18,
      marginBottom: 6,
      minPresenceAhead: 40,
    },
    heading3: {
      fontSize: 16,
      fontFamily,
      marginTop: 18,
      marginBottom: 6,
      minPresenceAhead: 40,
    },
    heading4: {
      fontSize: 14,
      fontFamily,
      marginTop: 18,
      marginBottom: 6,
      minPresenceAhead: 40,
    },
    heading5: {
      fontSize: 12,
      fontFamily,
      marginTop: 18,
      marginBottom: 6,
      minPresenceAhead: 40,
    },
    heading6: {
      fontSize: 10,
      fontFamily,
      marginTop: 18,
      marginBottom: 6,
      minPresenceAhead: 40,
    },

    list: {
      marginTop: 12,
      marginBottom: 12,
      paddingLeft: 24,
    },
    listItem: {
      flexDirection: "row",
      marginBottom: 3,
    },
    bullet: {
      width: 18,
      fontSize: baseFontSize,
      fontFamily,
    },
    listItemContent: {
      flex: 1,
      fontSize: baseFontSize,
      fontFamily,
      lineHeight: 1.6,
    },

    blockquote: {
      marginTop: 18,
      marginBottom: 18,
      marginLeft: 24,
      paddingLeft: 12,
      borderLeftWidth: 3,
      borderLeftColor: "#ccc",
    },
    blockquoteText: {
      fontStyle: "italic",
      color: "#333",
      fontSize: baseFontSize,
      fontFamily,
      lineHeight: 1.6,
    },

    codeBlock: {
      backgroundColor: "#f4f4f5",
      borderRadius: 4,
      padding: 10,
      marginTop: 12,
      marginBottom: 12,
    },
    codeBlockText: {
      fontFamily: codeFontFamily,
      fontSize: 10,
      color: "#1e1e1e",
      lineHeight: 1.5,
    },
    codeInline: {
      fontFamily: codeFontFamily,
      fontSize: 10,
      backgroundColor: "#f4f4f5",
    },

    sceneBreak: {
      marginTop: 24,
      marginBottom: 24,
      alignItems: "center",
    },
    sceneBreakText: {
      fontSize: 14,
      letterSpacing: 8,
      color: "#666",
      textAlign: "center",
    },

    image: {
      maxWidth: "100%",
      marginTop: 18,
      marginBottom: 18,
    },

    table: {
      marginTop: 12,
      marginBottom: 12,
      width: "100%",
    },
    tableRow: {
      flexDirection: "row",
    },
    tableCell: {
      flex: 1,
      borderWidth: 1,
      borderColor: "#ccc",
      padding: 6,
    },
    tableCellHeader: {
      flex: 1,
      borderWidth: 1,
      borderColor: "#ccc",
      padding: 6,
      backgroundColor: "#f5f5f5",
    },
    tableCellText: {
      fontSize: baseFontSize,
      fontFamily,
    },

    endnotes: {
      marginTop: 36,
      borderTopWidth: 1,
      borderTopColor: "#ccc",
      paddingTop: 12,
    },
    endnotesTitle: {
      fontSize: 14,
      fontFamily,
      marginBottom: 12,
    },
    endnote: {
      fontSize: 10,
      fontFamily,
      marginBottom: 6,
      lineHeight: 1.5,
    },

    bold: { fontWeight: "bold" },
    italic: { fontStyle: "italic" },
    underline: { textDecoration: "underline" },
    strikethrough: { textDecoration: "line-through" },
    footnoteRef: { fontSize: 8 },
    link: { color: "#000", textDecoration: "none" },

    pageNumber: {
      position: "absolute",
      bottom: margins.bottom / 2,
      left: 0,
      right: 0,
      textAlign: "center",
      fontSize: 10,
      color: "#666",
      fontFamily,
    },
  });
}

export type PdfStyles = ReturnType<typeof createPdfStyles>;
