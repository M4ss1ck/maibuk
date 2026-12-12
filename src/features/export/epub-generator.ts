import type { Options, Chapter as EpubChapter } from "epub-gen-memory";
import type { Book } from "@/features/books/types";
import type { Chapter } from "@/features/chapters/types";
import type { EpubExportOptions } from "@/features/export/types";
import { processChapterHtml } from "@/features/export/html-sanitizer";
import { EPUB_STYLES } from "@/features/export/epub-styles";
import { rewriteInternalLinksForExport } from "@/features/export/internal-link-export";
import { loadEpubGen } from "@/features/export/load-epub-gen";

export async function generateEpub(
  book: Book,
  chapters: Chapter[],
  options: EpubExportOptions,
  onProgress?: (message: string) => void
): Promise<Blob> {
  onProgress?.("Preparing chapters...");

  const exportChapters = chapters
    .filter((ch) => ch.isIncludedInExport)
    .sort((a, b) => a.order - b.order);

  if (exportChapters.length === 0) {
    throw new Error("No chapters selected for export");
  }

  onProgress?.("Processing chapter content...");

  const chapterHref = new Map<string, string>();
  exportChapters.forEach((chapter, index) => {
    chapterHref.set(chapter.id, `chapter-${index + 1}.xhtml`);
  });
  const firstChapterHref = chapterHref.get(exportChapters[0].id) ?? "chapter-1.xhtml";

  const epubChapters: EpubChapter[] = exportChapters.map((chapter, index) => {
    const rawContent = chapter.content
      ? rewriteInternalLinksForExport(chapter.content, { chapterHref, firstChapterHref })
      : "";
    const content = processChapterHtml(rawContent, { stripFontStyles: true });

    const beforeToc = chapter.chapterType === "frontmatter";

    let title = chapter.title;
    if (options.numberChapters && chapter.chapterType === "chapter") {
      const chapterNumber =
        exportChapters
          .filter((ch) => ch.chapterType === "chapter")
          .findIndex((ch) => ch.id === chapter.id) + 1;
      if (chapterNumber > 0) {
        title = `Chapter ${chapterNumber}: ${chapter.title}`;
      }
    }

    return {
      title,
      content: content || "<p></p>",
      beforeToc,
      filename: `chapter-${index + 1}.xhtml`,
    };
  });

  onProgress?.("Building EPUB metadata...");

  let cover: string | File | undefined;
  if (book.coverImagePath) {
    if (book.coverImagePath.startsWith("data:")) {
      try {
        const response = await fetch(book.coverImagePath);
        const blob = await response.blob();
        cover = new File([blob], "cover.png", { type: blob.type });
      } catch (error) {
        console.warn("Failed to process cover image:", error);
        cover = undefined;
      }
    } else {
      cover = book.coverImagePath;
    }
  }

  if (book.coverImagePath) {
    const coverHtml = `<div class="cover"><img src="${book.coverImagePath}" alt="Cover" class="cover-image" /></div>`;
    epubChapters.unshift({
      title: "",
      content: coverHtml,
      filename: "cover.xhtml",
      excludeFromToc: true,
    });
  }

  const epubOptions: Options = {
    title: book.title,
    author: book.authorName || "Unknown Author",
    description: book.description,
    lang: book.language || "en",
    cover,
    tocTitle: "Table of Contents",
    tocInTOC: options.includeTableOfContents,
    numberChaptersInTOC: false,
    prependChapterTitles: options.prependChapterTitles,
    css: EPUB_STYLES,
    version: 3,
    verbose: false,
  };

  onProgress?.("Generating EPUB file...");

  const epub = await loadEpubGen();

  const epubBlob = await epub(epubOptions, epubChapters);

  onProgress?.("EPUB generated successfully!");

  return epubBlob;
}

export function getEpubFilename(book: Book): string {
  const sanitizedTitle = book.title
    .replace(/[<>:"/\\|?*]/g, "")
    .replace(/\s+/g, "_")
    .substring(0, 100);

  return `${sanitizedTitle}.epub`;
}
