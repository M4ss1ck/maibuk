import { createElement, cloneElement, type ReactNode } from "react";
import { Document, Page, View, Text, Image, Link } from "@react-pdf/renderer";
import type { Book } from "@/features/books/types";
import type { Chapter } from "@/features/chapters/types";
import type { PdfExportOptions } from "@/features/export/types";
import { createPdfStyles } from "@/features/export/pdf-styles";
import { renderHtmlContent } from "@/features/export/pdf-content-renderer";
import { processPdfHtml, sanitizePdfText } from "@/features/export/pdf-text-support";

export interface PdfDocumentProps {
  book: Book;
  chapters: Chapter[];
  options: PdfExportOptions;
  fontFamilies?: string[];
}

function sanitizeBookText(book: Book): Book {
  return {
    ...book,
    title: sanitizePdfText(book.title),
    authorName: sanitizePdfText(book.authorName),
    subtitle: book.subtitle ? sanitizePdfText(book.subtitle) : book.subtitle,
    language: book.language ? sanitizePdfText(book.language) : book.language,
  };
}

function sanitizeChapterTitles(chapters: Chapter[]): Chapter[] {
  return chapters.map((chapter) => ({ ...chapter, title: sanitizePdfText(chapter.title) }));
}

export function PdfDocument({ book, chapters, options, fontFamilies }: PdfDocumentProps) {
  const styles = createPdfStyles(options, fontFamilies);
  const safeBook = sanitizeBookText(book);
  const safeChapters = sanitizeChapterTitles(chapters);

  const chapterTypeOnly = safeChapters.filter((ch) => ch.chapterType === "chapter");

  return createElement(
    Document,
    {
      title: safeBook.title,
      author: safeBook.authorName,
      language: safeBook.language || "en",
    },

    createElement(
      Page,
      { size: options.pageSize, style: styles.coverPage },
      renderCover(safeBook, styles)
    ),

    createElement(
      Page,
      {
        size: options.pageSize,
        style: styles.contentPage,
        wrap: true,
      },

      ...(options.includeTableOfContents ? [renderToc(safeChapters, styles)] : []),

      ...safeChapters.map((chapter, index) =>
        renderChapter(
          chapter,
          index,
          chapterTypeOnly,
          options,
          styles,
          index > 0 || options.includeTableOfContents
        )
      )
    )
  );
}

function renderCover(book: Book, styles: ReturnType<typeof createPdfStyles>) {
  if (book.coverImagePath) {
    return createElement(Image, {
      src: book.coverImagePath,
      style: styles.coverImage,
    });
  }

  const children: ReactNode[] = [
    createElement(Text, { key: "title", style: styles.coverTitle }, book.title),
  ];

  if (book.subtitle) {
    children.push(
      createElement(Text, { key: "subtitle", style: styles.coverSubtitle }, book.subtitle)
    );
  }

  children.push(createElement(Text, { key: "author", style: styles.coverAuthor }, book.authorName));

  return createElement(View, null, ...children);
}

function renderToc(chapters: Chapter[], styles: ReturnType<typeof createPdfStyles>) {
  const tocChapters = chapters.filter((ch) => ch.chapterType !== "frontmatter");

  const entries = tocChapters.map((ch, i) =>
    createElement(
      View,
      { key: `toc-${i}`, style: styles.tocEntry },
      createElement(
        Link,
        { src: `#chapter-${ch.id}`, style: styles.tocLink },
        createElement(Text, null, ch.title)
      )
    )
  );

  return createElement(
    View,
    { key: "toc", style: styles.tocContainer },
    createElement(Text, { key: "toc-title", style: styles.tocTitle }, "Table of Contents"),
    ...entries
  );
}

function renderChapter(
  chapter: Chapter,
  index: number,
  chapterTypeOnly: Chapter[],
  options: PdfExportOptions,
  styles: ReturnType<typeof createPdfStyles>,
  addBreak: boolean
) {
  const content = chapter.content ? processPdfHtml(chapter.content) : "<p></p>";

  const contentNodes = renderHtmlContent(content, styles);

  const chapterNumber =
    options.numberChapters && chapter.chapterType === "chapter"
      ? chapterTypeOnly.findIndex((ch) => ch.id === chapter.id) + 1
      : null;

  const keyedContent = contentNodes.map((node, i) => {
    if (node && typeof node === "object" && "type" in node) {
      return cloneElement(node as React.ReactElement, { key: `content-${i}` });
    }
    return node;
  });

  return createElement(
    View,
    {
      key: `chapter-${index}`,
      id: `chapter-${chapter.id}`,
      break: addBreak,
    },

    createElement(
      View,
      { key: "header", style: styles.chapterHeader, minPresenceAhead: 100 },

      ...(chapterNumber !== null
        ? [
            createElement(
              Text,
              { key: "ch-num", style: styles.chapterNumber },
              `Chapter ${chapterNumber}`
            ),
          ]
        : []),

      createElement(Text, { key: "ch-title", style: styles.chapterTitle }, chapter.title)
    ),

    ...keyedContent
  );
}
