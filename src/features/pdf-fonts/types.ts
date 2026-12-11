import type { PinnedFile } from "@/lib/verified-download";

export type PdfFontId = "latin" | "cjk";

export interface PdfFont {
  id: PdfFontId;
  family: "Noto Serif" | "Noto Serif CJK";
  files: {
    regular: PinnedFile;
    bold: PinnedFile;
    italic?: PinnedFile;
    boldItalic?: PinnedFile;
  };
  coverage: string;
  license: "OFL-1.1";
  source: string;
}

export interface InstalledPdfFont {
  regular: Uint8Array;
  bold: Uint8Array;
  italic?: Uint8Array;
  boldItalic?: Uint8Array;
}

export interface PdfFontPlan {
  stack: PdfFont[];
  missing: boolean;
  offers: PdfFont[];
}
