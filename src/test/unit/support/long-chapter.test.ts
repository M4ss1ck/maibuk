// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { htmlToPlainText } from "@/components/editor/html-to-text";
import { countWords } from "@/features/metrics/word-count";
import { LONG_CHAPTER_PARAGRAPHS, longChapterHtml } from "@/test/support/long-chapter";

describe("the long Chapter", () => {
  it("is deterministic across calls", () => {
    expect(longChapterHtml()).toBe(longChapterHtml());
  });

  it("emits LONG_CHAPTER_PARAGRAPHS top-level paragraphs outside lists", () => {
    const body = new DOMParser().parseFromString(longChapterHtml(), "text/html").body;
    const paragraphs = Array.from(body.children).filter((el) => el.tagName === "P");
    expect(paragraphs).toHaveLength(LONG_CHAPTER_PARAGRAPHS);
  });

  it("is 19771 words by countWords, the count the #401 frame budget was measured against, so shared copies do not drift", () => {
    expect(countWords(htmlToPlainText(longChapterHtml()))).toBe(19771);
  });
});
