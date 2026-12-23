// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildBook, buildChapter } from "@/test/support/fixtures";

const mockEpub = vi.hoisted(() => vi.fn());
vi.mock("epub-gen-memory", () => ({
  EPub: class {
    constructor(
      private options: unknown,
      private content: unknown
    ) {}
    genEpub = () => mockEpub(this.options, this.content);
  },
}));

import { generateEpub } from "@/features/export/epub-generator";
import type { EpubExportOptions } from "@/features/export/types";

const defaultOptions: EpubExportOptions = {
  includeTableOfContents: true,
  numberChapters: false,
  prependChapterTitles: false,
};

describe("generateEpub() font stripping", () => {
  beforeEach(() => {
    mockEpub.mockReset();
    mockEpub.mockResolvedValue(new Blob(["epub-content"]));
  });

  it("removes author font declarations from the generated chapter XHTML", async () => {
    const book = buildBook();
    const chapters = [
      buildChapter({
        content:
          '<p style="font-family: Georgia; font-size: 14px; color: red">Styled</p><p style="line-height: 1.4">Kept</p>',
      }),
    ];

    await generateEpub(book, chapters, defaultOptions);

    const epubChapters = mockEpub.mock.calls[0][1];
    const content = epubChapters.find((ch: { title: string }) => ch.title !== "").content;

    expect(content).toContain('<p style="color: red">Styled</p>');
    expect(content).toContain('<p style="line-height: 1.4">Kept</p>');
    expect(content).not.toContain("font-family");
    expect(content).not.toContain("font-size");
  });
});
