export type LinkTargetType =
  "note" | "book" | "chapter" | "heading" | "noteHeading" | "presentation";

export type ParsedLink =
  | { targetType: "note"; targetId: string }
  | { targetType: "noteHeading"; targetId: string; headingId: string }
  | { targetType: "book"; targetId: string }
  | { targetType: "chapter"; targetId: string }
  | { targetType: "presentation"; targetId: string }
  | { targetType: "heading"; targetId: string; headingId: string };

export type ExtractedLink = ParsedLink & { label: string };

export interface LinkPreviewSnippet {
  html: string;
  truncated: boolean;
}

export interface LinkPreviewHeading {
  text: string;
  snippet: LinkPreviewSnippet;
}

export type LinkPreviewData =
  | { kind: "note"; title: string; snippet: LinkPreviewSnippet }
  | { kind: "presentation"; title: string; slideCount: number }
  | { kind: "chapter"; bookTitle: string; chapterTitle: string; snippet: LinkPreviewSnippet }
  | {
      kind: "heading";
      bookTitle: string;
      chapterTitle: string;
      heading: LinkPreviewHeading | null;
    }
  | { kind: "noteHeading"; noteTitle: string; heading: LinkPreviewHeading | null }
  | {
      kind: "book";
      bookId: string;
      title: string;
      author: string;
      description: string | null;
      coverSrc: string | null;
    }
  | { kind: "web"; scheme: "web" | "mail" | "other"; href: string; host: string | null }
  | { kind: "missing" }
  | { kind: "error" };
