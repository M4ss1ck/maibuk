import {
  createPresentationDoc,
  createSlide,
  type LayoutNames,
} from "@/features/presentations/slides";
import type { PresentationDoc, SlideSize } from "@/features/presentations/types";

export interface SourceBook {
  title: string;
  subtitle?: string;
  authorName?: string;
}

export interface SourceChapter {
  title: string;
  content: string | null;
}

export function chapterHeadings(html: string | null): string[] {
  if (!html) return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  return [...doc.body.querySelectorAll("h1, h2, h3, h4, h5, h6")]
    .map((heading) => (heading.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter((text) => text !== "");
}

export function createFromBook(
  book: SourceBook,
  chapters: readonly SourceChapter[],
  themeId: string,
  size: SlideSize,
  names: LayoutNames
): PresentationDoc {
  const subtitle = [book.subtitle, book.authorName].filter(Boolean).join(" · ");
  const title = createSlide("title", themeId, size, names, { title: book.title, subtitle });
  if (subtitle === "") title.scene.layers.pop();
  const rest = chapters.map((chapter) => {
    const headings = chapterHeadings(chapter.content);
    const slide = createSlide("titleBody", themeId, size, names, {
      title: chapter.title,
      body: headings.join("\n"),
    });
    if (headings.length === 0) slide.scene.layers.pop();
    return slide;
  });
  return createPresentationDoc(themeId, size, [title, ...rest]);
}
