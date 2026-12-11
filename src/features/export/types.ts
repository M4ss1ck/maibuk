export interface EpubExportOptions {
  includeTableOfContents: boolean;
  numberChapters: boolean;
  prependChapterTitles: boolean;
}

export interface ExportProgress {
  status: "idle" | "preparing" | "saving" | "complete" | "error";
  message: string;
  progress?: number;
}

export const DEFAULT_EXPORT_OPTIONS: EpubExportOptions = {
  includeTableOfContents: true,
  numberChapters: true,
  prependChapterTitles: true,
};

export type PdfPageSize = "A4" | "LETTER" | "A5";
export type PdfMarginPreset = "standard" | "wide" | "narrow";

export const PDF_BASE_FONT = "Times-Roman";

export interface PdfExportOptions {
  includeTableOfContents: boolean;
  numberChapters: boolean;
  includePageNumbers: boolean;
  pageSize: PdfPageSize;
  margins: PdfMarginPreset;
}

export const DEFAULT_PDF_OPTIONS: PdfExportOptions = {
  includeTableOfContents: true,
  numberChapters: true,
  includePageNumbers: true,
  pageSize: "A4",
  margins: "standard",
};
