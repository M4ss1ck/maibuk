// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { connect, mcpRequest, type McpAnswer } from "./test-support";

function initializeBody(id: unknown = 1) {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "mcp-test", version: "0.0.0" },
    },
  };
}

function toolsCall(name: string, args: unknown, id: unknown = 2) {
  return {
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name: "call_tool", arguments: { name, input: args } },
  };
}

async function callTool(host: any, key: string, name: string, args: unknown) {
  await mcpRequest(host, key, initializeBody());
  return mcpRequest(host, key, toolsCall(name, args));
}

function textOf(answer: McpAnswer): string {
  if (answer.json?.error) return `ERROR:${answer.json.error.message}`;
  return answer.json?.result?.content?.[0]?.text ?? "";
}

function isError(answer: McpAnswer): boolean {
  return answer.json?.result?.isError === true || answer.json?.error !== undefined;
}

function makeBook(id: string, updatedAt: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    title: overrides.title ?? `Title ${id}`,
    subtitle: overrides.subtitle ?? null,
    authorName: overrides.authorName ?? "Author",
    genre: null,
    language: "en",
    wordCount: overrides.wordCount ?? 100,
    targetWordCount: null,
    status: overrides.status ?? "draft",
    updatedAt,
  };
}

function makeChapter(id: string, bookId: string, order: number, title: string, wordCount: number) {
  return {
    id,
    bookId,
    title,
    order,
    parentId: null,
    chapterType: "chapter" as const,
    wordCount,
    status: "draft" as const,
    updatedAt: Date.UTC(2026, 0, 1),
  };
}

function makeNote(id: string, bookId: string, title: string) {
  return {
    id,
    bookId,
    title,
    language: "en",
    tags: [],
    wordCount: 10,
    updatedAt: Date.UTC(2026, 0, 1),
  };
}

describe("list_books", () => {
  it("default page: 25 books -> first page 20 and More cursor, then rest", async () => {
    const books = Array.from({ length: 25 }, (_, i) =>
      makeBook(`book-${String(i).padStart(4, "0")}`, Date.UTC(2026, 0, 1))
    );
    const { host, key } = await connect({ library: { books } as any });
    try {
      const first = await callTool(host, key, "list_books", {});
      const firstText = textOf(first);
      const firstLines = firstText.split("\n");
      expect(firstLines[0]).toBe("Books 1-20 of 25");
      expect(firstLines).toHaveLength(22);
      expect(first.json?.result?.structuredContent).toBeUndefined();
      const moreLine = firstLines[firstLines.length - 1];
      const m = moreLine.match(/cursor "([^"]+)"/);
      expect(m).not.toBeNull();
      const cursor = m![1];

      const second = await callTool(host, key, "list_books", { cursor });
      const secondText = textOf(second);
      const secondLines = secondText.split("\n");
      expect(secondLines[0]).toBe("Books 21-25 of 25");
      expect(secondLines).toHaveLength(6);
      expect(secondText).not.toContain("More:");
    } finally {
      await host.stop();
    }
  });

  it("limit 51 clamps to 50 lines on 60 books", async () => {
    const books = Array.from({ length: 60 }, (_, i) =>
      makeBook(`book-${String(i).padStart(4, "0")}`, Date.UTC(2026, 0, 1))
    );
    const { host, key } = await connect({ library: { books } as any });
    try {
      const ok = await callTool(host, key, "list_books", { limit: 50 });
      const lines = textOf(ok).split("\n");
      expect(lines[0]).toBe("Books 1-50 of 60");
      expect(lines.filter((l) => /\d+ words/.test(l))).toHaveLength(50);

      const over = await callTool(host, key, "list_books", { limit: 51 });
      expect(isError(over)).toBe(false);
      const overLines = textOf(over).split("\n");
      expect(overLines[0]).toBe("Books 1-50 of 60");
      expect(overLines.filter((l) => /\d+ words/.test(l))).toHaveLength(50);
    } finally {
      await host.stop();
    }
  });

  it("orders by updatedAt descending", async () => {
    const books = [
      makeBook("book-a", 1000, { title: "Oldest" }),
      makeBook("book-b", 3000, { title: "Newest" }),
      makeBook("book-c", 2000, { title: "Middle" }),
    ];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const answer = await callTool(host, key, "list_books", {});
      const lines = textOf(answer).split("\n");
      expect(lines[1]).toContain("Newest");
      expect(lines[2]).toContain("Middle");
      expect(lines[3]).toContain("Oldest");
    } finally {
      await host.stop();
    }
  });

  it("status filter: only matching books and their total", async () => {
    const books = [
      makeBook("book-a", 1000, { status: "completed", title: "Done1" }),
      makeBook("book-b", 2000, { status: "draft", title: "Draft1" }),
      makeBook("book-c", 3000, { status: "completed", title: "Done2" }),
    ];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const answer = await callTool(host, key, "list_books", { status: "completed" });
      const text = textOf(answer);
      expect(text.split("\n")[0]).toBe("Books 1-2 of 2");
      expect(text).toContain("Done1");
      expect(text).toContain("Done2");
      expect(text).not.toContain("Draft1");
    } finally {
      await host.stop();
    }
  });

  it("empty -> No Books match.", async () => {
    const { host, key } = await connect({ library: { books: [] } as any });
    try {
      const answer = await callTool(host, key, "list_books", {});
      expect(textOf(answer)).toBe("No Books match.");
    } finally {
      await host.stop();
    }
  });

  it("bad cursor -> error sentence", async () => {
    const books = [makeBook("book-a", 1000)];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const answer = await callTool(host, key, "list_books", { cursor: btoa("999") });
      expect(isError(answer)).toBe(true);
      expect(textOf(answer)).toBe(
        "The cursor is not valid; call list_books without a cursor to start again."
      );
    } finally {
      await host.stop();
    }
  });

  it("short ids", async () => {
    const books = [
      makeBook("abcdefghi0-foo", 1000),
      makeBook("abcdefghi1-bar", 2000),
      makeBook("zbcdefgh-baz", 3000),
    ];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const answer = await callTool(host, key, "list_books", {});
      const text = textOf(answer);
      expect(text).toContain("abcdefghi0  ");
      expect(text).toContain("abcdefghi1  ");
      expect(text).toContain("zbcdefgh  ");
    } finally {
      await host.stop();
    }
  });

  it("short ids with real UUID ids sharing a 9-character prefix", async () => {
    const books = [
      makeBook("3f2a9c1b-1a2b-4a2b-8a2b-aaaaaaaaaaaa", 1000, { title: "Alpha" }),
      makeBook("3f2a9c1b-2b3c-4b3c-8b3c-bbbbbbbbbbbb", 2000, { title: "Beta" }),
      makeBook("9e4d2a67-3c4d-4c4d-8c4d-cccccccccccc", 3000, { title: "Gamma" }),
    ];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const answer = await callTool(host, key, "list_books", {});
      const text = textOf(answer);
      expect(text).toContain("3f2a9c1b-1  Alpha");
      expect(text).toContain("3f2a9c1b-2  Beta");
      expect(text).toContain("9e4d2a67  Gamma");

      const byPrefix = await callTool(host, key, "get_book", { book: "9e4d2a67" });
      expect(isError(byPrefix)).toBe(false);
      expect(textOf(byPrefix)).toContain("Gamma");
    } finally {
      await host.stop();
    }
  });
});

describe("get_book", () => {
  it("resolves by 8+ char prefix and by full id", async () => {
    const books = [makeBook("abcdefghi0-foo", 1000, { title: "MyBook" })];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const byPrefix = await callTool(host, key, "get_book", { book: "abcdefghi0" });
      expect(isError(byPrefix)).toBe(false);
      expect(textOf(byPrefix)).toContain("MyBook");

      const byFull = await callTool(host, key, "get_book", { book: "abcdefghi0-foo" });
      expect(isError(byFull)).toBe(false);
      expect(textOf(byFull)).toContain("MyBook");
    } finally {
      await host.stop();
    }
  });

  it("ambiguous prefix -> isError with candidate lines", async () => {
    const books = [
      makeBook("abcdefghi0-foo", 1000, { title: "Book0" }),
      makeBook("abcdefghi1-bar", 2000, { title: "Book1" }),
    ];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const answer = await callTool(host, key, "get_book", { book: "abcdefghi" });
      expect(isError(answer)).toBe(true);
      const text = textOf(answer);
      expect(text).toContain("matches several Books");
      expect(text).toContain("Book0");
      expect(text).toContain("Book1");
    } finally {
      await host.stop();
    }
  });

  it("under 8 chars -> error", async () => {
    const books = [makeBook("abcdefghi0-foo", 1000)];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const answer = await callTool(host, key, "get_book", { book: "abcdefg" });
      expect(isError(answer)).toBe(true);
    } finally {
      await host.stop();
    }
  });

  it("unknown -> error", async () => {
    const books = [makeBook("abcdefghi0-foo", 1000)];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const answer = await callTool(host, key, "get_book", { book: "zzzzzzzz" });
      expect(isError(answer)).toBe(true);
      expect(textOf(answer)).toBe("No Book has the id zzzzzzzz; call list_books to see the Books.");
    } finally {
      await host.stop();
    }
  });

  it("output: chapters in order, note titles, last edited date", async () => {
    const updatedAt = Date.UTC(2026, 5, 15);
    const books = [
      makeBook("abcdefghi0-foo", updatedAt, {
        title: "MyBook",
        subtitle: "Sub",
        authorName: "Auth",
        status: "in-progress",
        wordCount: 42,
      }),
    ];
    const chapters = [
      makeChapter("ch2", "abcdefghi0-foo", 2, "Second", 7),
      makeChapter("ch1", "abcdefghi0-foo", 1, "First", 5),
    ];
    const notes = [
      makeNote("note1", "abcdefghi0-foo", "Note One"),
      makeNote("note2", "abcdefghi0-foo", "Note Two"),
    ];
    const { host, key } = await connect({ library: { books, chapters, notes } as any });
    try {
      const answer = await callTool(host, key, "get_book", { book: "abcdefghi0-foo" });
      const text = textOf(answer);
      expect(answer.json?.result?.structuredContent).toBeUndefined();
      expect(text).toContain("Book ");
      expect(text).toContain("MyBook");
      expect(text).toContain("Subtitle: Sub");
      expect(text).toContain("Author: Auth");
      expect(text).toContain("Status: in-progress");
      expect(text).toContain("Words: 42");
      expect(text).toContain("Last Edited: 2026-06-15");
      expect(text).toContain("Chapters (2):");
      expect(text).toContain("1.");
      expect(text).toContain("First");
      expect(text).toContain("5 words");
      expect(text).toContain("2.");
      expect(text).toContain("Second");
      expect(text).toContain("7 words");
      expect(text).toContain("Notes (2):");
      expect(text).toContain("Note One");
      expect(text).toContain("Note Two");
    } finally {
      await host.stop();
    }
  });

  it("tutorial: setLibraryAvailable(false) refuses tools/call", async () => {
    const { host, key } = await connect({ library: { books: [] } as any });
    try {
      host.setLibraryAvailable(false);
      const answer = await callTool(host, key, "list_books", {});
      expect(answer.status).toBe(503);
    } finally {
      await host.stop();
    }
  });
});

describe("list_books detail", () => {
  const bookId = "book-excerpt-0001";

  function chapterWithContent(id: string, order: number, title: string, text: string) {
    return {
      ...makeChapter(id, bookId, order, title, 5),
      content: { text, html: `<p>${text}</p>` },
    };
  }

  it("excerpts: first Chapter by order, whitespace collapsed", async () => {
    const books = [makeBook(bookId, 1000, { title: "ExcerptBook" })];
    const chapters = [
      chapterWithContent("chapter-0002", 2, "Second", "Second chapter text here"),
      chapterWithContent("chapter-0001", 1, "First", "  Once   upon\n\ta   time  "),
    ];
    const { host, key } = await connect({ library: { books, chapters } as any });
    try {
      const answer = await callTool(host, key, "list_books", { detail: "excerpts" });
      expect(isError(answer)).toBe(false);
      const lines = textOf(answer).split("\n");
      expect(lines[0]).toBe("Books 1-1 of 1");
      expect(lines[1]).toContain("ExcerptBook");
      expect(lines[2]).toBe("  Once upon a time");
    } finally {
      await host.stop();
    }
  });

  it("excerpts: cuts text longer than 150 chars with …", async () => {
    const books = [makeBook(bookId, 1000, { title: "LongBook" })];
    const chapters = [chapterWithContent("chapter-0001", 1, "First", "a".repeat(200))];
    const { host, key } = await connect({ library: { books, chapters } as any });
    try {
      const answer = await callTool(host, key, "list_books", { detail: "excerpts" });
      expect(isError(answer)).toBe(false);
      const lines = textOf(answer).split("\n");
      expect(lines[2]).toBe(`  ${"a".repeat(150)}…`);
    } finally {
      await host.stop();
    }
  });

  it("excerpts: Book without Chapters has no excerpt line", async () => {
    const books = [makeBook(bookId, 1000, { title: "LonelyBook" })];
    const { host, key } = await connect({ library: { books, chapters: [] } as any });
    try {
      const answer = await callTool(host, key, "list_books", { detail: "excerpts" });
      expect(isError(answer)).toBe(false);
      const lines = textOf(answer).split("\n");
      expect(lines).toHaveLength(2);
      expect(lines[0]).toBe("Books 1-1 of 1");
      expect(lines[1]).toContain("LonelyBook");
    } finally {
      await host.stop();
    }
  });

  it("titles default prints no excerpt", async () => {
    const books = [makeBook(bookId, 1000, { title: "PlainBook" })];
    const chapters = [chapterWithContent("chapter-0001", 1, "First", "Chapter body here")];
    const { host, key } = await connect({ library: { books, chapters } as any });
    try {
      const answer = await callTool(host, key, "list_books", {});
      expect(isError(answer)).toBe(false);
      const lines = textOf(answer).split("\n");
      expect(lines).toHaveLength(2);
      expect(textOf(answer)).not.toContain("Chapter body here");
    } finally {
      await host.stop();
    }
  });
});

describe("get_book detail", () => {
  const bookId = "book-excerpt-0002";

  it("excerpts: Chapter and Note lines gain excerpts", async () => {
    const books = [makeBook(bookId, 1000, { title: "DetailBook" })];
    const chapters = [
      {
        ...makeChapter("chapter-0001", bookId, 1, "First", 5),
        content: { text: "Chapter body here", html: "<p>Chapter body here</p>" },
      },
    ];
    const notes = [
      {
        ...makeNote("note-0001", bookId, "Note One"),
        content: { text: "Note body here", html: "<p>Note body here</p>" },
      },
    ];
    const { host, key } = await connect({ library: { books, chapters, notes } as any });
    try {
      const answer = await callTool(host, key, "get_book", { book: bookId, detail: "excerpts" });
      expect(isError(answer)).toBe(false);
      const text = textOf(answer);
      expect(text).toContain("  Chapter body here");
      expect(text).toContain("  Note body here");
    } finally {
      await host.stop();
    }
  });

  it("titles default prints no excerpt", async () => {
    const books = [makeBook(bookId, 1000, { title: "DetailBook" })];
    const chapters = [
      {
        ...makeChapter("chapter-0001", bookId, 1, "First", 5),
        content: { text: "Chapter body here", html: "<p>Chapter body here</p>" },
      },
    ];
    const notes = [
      {
        ...makeNote("note-0001", bookId, "Note One"),
        content: { text: "Note body here", html: "<p>Note body here</p>" },
      },
    ];
    const { host, key } = await connect({ library: { books, chapters, notes } as any });
    try {
      const answer = await callTool(host, key, "get_book", { book: bookId });
      expect(isError(answer)).toBe(false);
      const text = textOf(answer);
      expect(text).not.toContain("Chapter body here");
      expect(text).not.toContain("Note body here");
    } finally {
      await host.stop();
    }
  });
});
