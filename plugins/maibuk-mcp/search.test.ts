// @vitest-environment jsdom
import type { CallToolResult } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import type { PluginClient } from "@/plugin-sdk";
import { nodeShortId, readCanvas } from "./canvas";
import { connect, mcpRequest, type McpAnswer } from "./test-support";
import { markedExcerpt, searchLibrary } from "./search";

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

function isToolError(answer: McpAnswer): boolean {
  return answer.json?.result?.isError === true && answer.json?.error === undefined;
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

function makeChapter(
  id: string,
  bookId: string,
  order: number,
  title: string,
  text: string,
  updatedAt = Date.UTC(2026, 0, 1)
) {
  return {
    id,
    bookId,
    title,
    order,
    parentId: null,
    chapterType: "chapter" as const,
    wordCount: 10,
    status: "draft" as const,
    updatedAt,
    content: { text, html: `<p>${text}</p>` },
  };
}

function makeNote(
  id: string,
  bookId: string | null,
  title: string,
  text: string,
  updatedAt = 1000
) {
  return {
    id,
    bookId,
    title,
    language: "en",
    tags: [],
    wordCount: 10,
    updatedAt,
    content: { text, html: `<p>${text}</p>` },
  };
}

function makeCanvas(id: string, bookId: string | null, title: string) {
  return { id, bookId, title, updatedAt: Date.UTC(2026, 0, 1) };
}

function makeCanvasNode(id: string, text: string) {
  return {
    id,
    kind: "text" as const,
    position: { x: 10, y: 20 },
    locked: false,
    text,
    html: `<p>${text}</p>`,
    width: 300,
  };
}

function searchStub(options: {
  canvases: Array<{ id: string; title: string; nodeIds: string[] }>;
  results: unknown[];
  getCalls: Array<Record<string, unknown>>;
  missingCanvasIds?: string[];
}): PluginClient {
  return {
    library: {
      books: { list: async () => [] },
      chapters: { list: async () => [] },
      notes: { list: async () => [] },
      canvases: {
        list: async () =>
          options.canvases.map((canvas) => ({
            id: canvas.id,
            bookId: null,
            title: canvas.title,
            updatedAt: Date.UTC(2026, 0, 1),
          })),
        get: async (params: { canvasId: string; includeImageSrc?: boolean }) => {
          options.getCalls.push({ ...params });
          const canvas = options.canvases.find((entry) => entry.id === params.canvasId);
          if (canvas === undefined || options.missingCanvasIds?.includes(canvas.id)) return null;
          return {
            id: canvas.id,
            bookId: null,
            title: canvas.title,
            updatedAt: Date.UTC(2026, 0, 1),
            nodes: canvas.nodeIds.map((nodeId) => makeCanvasNode(nodeId, "Opening beat")),
            edges: [],
          };
        },
      },
      search: async () => ({ results: options.results }),
    },
  } as unknown as PluginClient;
}

function canvasHit(
  canvasId: string,
  title: string,
  options: { nodeId?: string; text?: string; from?: number; to?: number } = {}
) {
  const text = options.text ?? "The opening beat";
  const from = options.from ?? 4;
  return {
    kind: "canvas" as const,
    canvasId,
    ...(options.nodeId === undefined ? {} : { cardId: options.nodeId }),
    title,
    snippet: {
      text,
      highlights: [{ from, to: options.to ?? 11 }],
    },
    firstMatchOffset: from,
    matchCount: 1,
  };
}

function resultText(result: CallToolResult, index = 0): string {
  const item = result.content[index];
  return item?.type === "text" ? item.text : "";
}

function refOf(line: string): { kind: string; ref: string } {
  const [kind, ref] = line.split("  ")[0].split(" ");
  return { kind, ref };
}

describe("search_library", () => {
  it("compact output: one line per item with its reference, count, and marked snippet", async () => {
    const books = [makeBook("bookalpha1", 3000, { title: "Harbour Light" })];
    const chapters = [
      makeChapter("chapteralpha1", "bookalpha1", 1, "Arrival", "The harbour lights glowed.", 2000),
    ];
    const notes = [makeNote("notealpha1", "bookalpha1", "Research", "A pulled harbour note")];
    const { host, key } = await connect({ library: { books, chapters, notes } as any });
    try {
      const answer = await callTool(host, key, "search_library", { query: "harbour" });
      expect(isError(answer)).toBe(false);
      expect(textOf(answer)).toBe(
        [
          'Results 1-3 for "harbour"',
          "book bookalph  Harbour Light  1 match  «Harbour» Light",
          "chapter chaptera  Arrival  1 match  The «harbour» lights glowed.",
          "note notealph  Research  1 match  A pulled «harbour» note",
        ].join("\n")
      );
      expect(answer.json?.result?.structuredContent).toBeUndefined();
    } finally {
      await host.stop();
    }
  });

  it("references feed the read tools: each hit reads back through its own tool", async () => {
    const books = [makeBook("bookalpha1", 1000, { title: "Atlas" })];
    const chapters = [
      makeChapter("chapteralpha1", "bookalpha1", 1, "Maps", "Cartography notes here.", 2000),
    ];
    const notes = [makeNote("notealpha1", "bookalpha1", "Margin", "Cartography margin.")];
    const canvases = [makeCanvas("canvasalpha1", null, "Cartography board")];
    const { host, key } = await connect({ library: { books, chapters, notes, canvases } as any });
    try {
      const found = await callTool(host, key, "search_library", { query: "cartography" });
      expect(isError(found)).toBe(false);
      const lines = textOf(found).split("\n").slice(1);
      expect(lines).toHaveLength(3);

      for (const line of lines) {
        const { kind, ref } = refOf(line);
        if (kind === "chapter") {
          const read = await callTool(host, key, "read_chapter", { chapter: ref });
          expect(isError(read)).toBe(false);
          expect(textOf(read)).toContain("Maps");
        } else if (kind === "note") {
          const read = await callTool(host, key, "read_note", { note: ref });
          expect(isError(read)).toBe(false);
          expect(textOf(read)).toContain("Margin");
        } else if (kind === "canvas") {
          expect(ref.startsWith("canvasal")).toBe(true);
        } else {
          throw new Error(`unexpected search line kind ${kind}`);
        }
      }

      const bookHits = await callTool(host, key, "search_library", { query: "Atlas" });
      expect(isError(bookHits)).toBe(false);
      const bookLines = textOf(bookHits).split("\n");
      expect(bookLines).toHaveLength(2);
      const read = await callTool(host, key, "get_book", { book: refOf(bookLines[1]).ref });
      expect(isError(read)).toBe(false);
      expect(textOf(read)).toContain("Atlas");
    } finally {
      await host.stop();
    }
  });

  it("a Canvas node hit prints the node short id that read_canvas prints", async () => {
    const nodeA = "nodeprefix1a";
    const nodeB = "nodeprefix1b";
    const getCalls: Array<Record<string, unknown>> = [];
    const client = searchStub({
      canvases: [{ id: "canvasalpha1", title: "Plot Board", nodeIds: [nodeA, nodeB] }],
      results: [canvasHit("canvasalpha1", "Plot Board", { nodeId: nodeA })],
      getCalls,
    });
    const answer = await searchLibrary(client, { query: "opening" });
    expect(answer.isError).not.toBe(true);
    const expectedNodeRef = nodeShortId(nodeA, [nodeA, nodeB]);
    expect(expectedNodeRef.length).toBeGreaterThan(8);
    expect(resultText(answer)).toBe(
      [
        'Results 1-1 for "opening"',
        `canvas canvasal node ${expectedNodeRef}  Plot Board  1 match  The «opening» beat`,
      ].join("\n")
    );

    const read = await readCanvas(client, { canvas: "canvasalpha1" });
    expect(read.isError).not.toBe(true);
    expect(resultText(read, 1)).toContain(`Text Box ${expectedNodeRef}  at (10,20)`);
  });

  it("a Canvas title hit prints as before without fetching the Canvas", async () => {
    const getCalls: Array<Record<string, unknown>> = [];
    const client = searchStub({
      canvases: [{ id: "canvasalpha1", title: "Cartography board", nodeIds: [] }],
      results: [
        canvasHit("canvasalpha1", "Cartography board", {
          text: "Cartography board",
          from: 0,
          to: 11,
        }),
      ],
      getCalls,
    });
    const answer = await searchLibrary(client, { query: "cartography" });
    expect(answer.isError).not.toBe(true);
    expect(resultText(answer)).toBe(
      [
        'Results 1-1 for "cartography"',
        "canvas canvasal  Cartography board  1 match  «Cartography» board",
      ].join("\n")
    );
    expect(getCalls).toHaveLength(0);
  });

  it("fetches each Canvas once for node hits and never asks for image src", async () => {
    const getCalls: Array<Record<string, unknown>> = [];
    const client = searchStub({
      canvases: [
        { id: "canvasalpha1", title: "Plot Board", nodeIds: ["nodeprefix1a", "nodeprefix1b"] },
      ],
      results: [
        canvasHit("canvasalpha1", "Plot Board", { nodeId: "nodeprefix1a" }),
        canvasHit("canvasalpha1", "Plot Board", { nodeId: "nodeprefix1b" }),
        canvasHit("canvasalpha1", "Plot Board"),
      ],
      getCalls,
    });
    const answer = await searchLibrary(client, { query: "opening" });
    expect(answer.isError).not.toBe(true);
    expect(getCalls).toEqual([{ canvasId: "canvasalpha1" }]);
    expect(getCalls.some((call) => "includeImageSrc" in call)).toBe(false);
  });

  it("prints the node id's own short form when the Canvas cannot be fetched", async () => {
    const getCalls: Array<Record<string, unknown>> = [];
    const client = searchStub({
      canvases: [{ id: "canvasalpha1", title: "Plot Board", nodeIds: [] }],
      results: [canvasHit("canvasalpha1", "Plot Board", { nodeId: "node12" })],
      getCalls,
      missingCanvasIds: ["canvasalpha1"],
    });
    const answer = await searchLibrary(client, { query: "opening" });
    expect(answer.isError).not.toBe(true);
    expect(resultText(answer)).toBe(
      [
        'Results 1-1 for "opening"',
        "canvas canvasal node node12  Plot Board  1 match  The «opening» beat",
      ].join("\n")
    );
    expect(getCalls).toEqual([{ canvasId: "canvasalpha1" }]);
  });

  it("pages with a cursor without repeating a hit", async () => {
    const books = [makeBook("bookalpha1", 1000)];
    const notes = Array.from({ length: 5 }, (_, index) =>
      makeNote(`notealpha${index}`, null, `Note ${index}`, "common word")
    );
    const { host, key } = await connect({ library: { books, notes } as any });
    try {
      const seen = new Set<string>();
      let cursor: string | undefined;
      let pages = 0;
      for (;;) {
        const answer = await callTool(host, key, "search_library", {
          query: "common",
          kinds: ["note"],
          limit: 2,
          ...(cursor === undefined ? {} : { cursor }),
        });
        expect(isError(answer)).toBe(false);
        const lines = textOf(answer).split("\n");
        expect(lines[0].startsWith("Results 1-")).toBe(true);
        const body = lines.slice(1);
        const more = body[body.length - 1];
        const hits = more.startsWith("More:") ? body.slice(0, -1) : body;
        for (const line of hits) seen.add(refOf(line).ref);
        pages += 1;
        if (!more.startsWith("More:")) break;
        const match = more.match(/cursor "([^"]+)"/);
        expect(match).not.toBeNull();
        cursor = match![1];
      }
      expect(pages).toBe(3);
      expect(seen.size).toBe(5);
    } finally {
      await host.stop();
    }
  });

  it("limit 51 clamps to the first 50 hits", async () => {
    const books = [makeBook("bookalpha1", 1000)];
    const notes = Array.from({ length: 60 }, (_, index) =>
      makeNote(`notealpha${String(index).padStart(4, "0")}`, null, `Note ${index}`, "common word")
    );
    const { host, key } = await connect({ library: { books, notes } as any });
    try {
      const answer = await callTool(host, key, "search_library", { query: "common", limit: 51 });
      expect(isError(answer)).toBe(false);
      const lines = textOf(answer).split("\n");
      expect(lines[0]).toBe('Results 1-50 for "common"');
      expect(lines[lines.length - 1]).toMatch(/^More:/);
    } finally {
      await host.stop();
    }
  });

  it("a book filter keeps only that Book and never returns a Canvas", async () => {
    const books = [
      makeBook("bookalpha1", 1000, { title: "First", subtitle: "A shared harbour tale" }),
      makeBook("bookbeta12", 2000, { title: "Second" }),
    ];
    const chapters = [
      makeChapter("chapteralpha1", "bookalpha1", 1, "One", "shared harbour", 1000),
      makeChapter("chapterbeta1", "bookbeta12", 1, "Two", "shared harbour", 1000),
    ];
    const notes = [makeNote("notealpha1", null, "Unfiled", "shared harbour")];
    const canvases = [makeCanvas("canvasalpha1", null, "shared harbour board")];
    const { host, key } = await connect({ library: { books, chapters, notes, canvases } as any });
    try {
      const answer = await callTool(host, key, "search_library", {
        query: "shared",
        book: "bookalph",
      });
      expect(isError(answer)).toBe(false);
      const lines = textOf(answer).split("\n").slice(1);
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        expect(line.startsWith("canvas")).toBe(false);
      }
      expect(lines.some((line) => line.startsWith("book "))).toBe(true);
      expect(lines.some((line) => line.startsWith("chapter "))).toBe(true);
    } finally {
      await host.stop();
    }
  });

  it("kinds filter narrows to one kind", async () => {
    const books = [makeBook("bookalpha1", 1000, { title: "Harbour novel" })];
    const chapters = [
      makeChapter("chapteralpha1", "bookalpha1", 1, "Arrival", "The harbour.", 1000),
    ];
    const notes = [makeNote("notealpha1", null, "Harbour note", "About the harbour.")];
    const { host, key } = await connect({ library: { books, chapters, notes } as any });
    try {
      const answer = await callTool(host, key, "search_library", {
        query: "harbour",
        kinds: ["note"],
      });
      expect(isError(answer)).toBe(false);
      const lines = textOf(answer).split("\n");
      expect(lines.length).toBeGreaterThan(1);
      for (const line of lines.slice(1)) {
        expect(line.startsWith("note ")).toBe(true);
      }
    } finally {
      await host.stop();
    }
  });

  it("applies Match case, Whole word, and Regex", async () => {
    const books = [makeBook("bookalpha1", 1000)];
    const chapters = [
      makeChapter("chapteralpha1", "bookalpha1", 1, "Case", "The cat sat on the Cat", 1000),
      makeChapter("chapterbeta1", "bookalpha1", 2, "Whole", "cat category cat", 1000),
      makeChapter("chaptergamma1", "bookalpha1", 3, "Pattern", "a1 b2 c3", 1000),
    ];
    const { host, key } = await connect({ library: { books, chapters } as any });
    try {
      const sensitive = await callTool(host, key, "search_library", {
        query: "CAT",
        matchCase: true,
        kinds: ["chapter"],
      });
      expect(isError(sensitive)).toBe(false);
      expect(textOf(sensitive)).toBe('No matches for "CAT".');

      const insensitive = await callTool(host, key, "search_library", {
        query: "CAT",
        kinds: ["chapter"],
      });
      expect(isError(insensitive)).toBe(false);
      expect(textOf(insensitive)).toContain("  2 matches");

      const whole = await callTool(host, key, "search_library", {
        query: "cat",
        wholeWord: true,
        kinds: ["chapter"],
      });
      expect(isError(whole)).toBe(false);
      expect(textOf(whole)).toContain("Whole  2 matches");

      const pattern = await callTool(host, key, "search_library", {
        query: "[a-z]\\d",
        regex: true,
        kinds: ["chapter"],
      });
      expect(isError(pattern)).toBe(false);
      expect(textOf(pattern)).toContain("Pattern  3 matches");
    } finally {
      await host.stop();
    }
  });

  it("an invalid Regex is a tool error, not a protocol error", async () => {
    const books = [makeBook("bookalpha1", 1000)];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const answer = await callTool(host, key, "search_library", {
        query: "[unclosed",
        regex: true,
      });
      expect(answer.json?.error).toBeUndefined();
      expect(isToolError(answer)).toBe(true);
      expect(textOf(answer).length).toBeGreaterThan(0);
    } finally {
      await host.stop();
    }
  });

  it("no matches answers with the query", async () => {
    const books = [makeBook("bookalpha1", 1000, { title: "Plain" })];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const answer = await callTool(host, key, "search_library", { query: "zxqv" });
      expect(isError(answer)).toBe(false);
      expect(textOf(answer)).toBe('No matches for "zxqv".');
    } finally {
      await host.stop();
    }
  });

  it("validation: blank query and unknown Book are tool errors", async () => {
    const books = [makeBook("bookalpha1", 1000)];
    const { host, key } = await connect({ library: { books } as any });
    try {
      const blank = await callTool(host, key, "search_library", { query: "   " });
      expect(isToolError(blank)).toBe(true);

      const unknown = await callTool(host, key, "search_library", {
        query: "x",
        book: "zzzzzzzz",
      });
      expect(isToolError(unknown)).toBe(true);
      expect(textOf(unknown)).toContain("list_books");

      const short = await callTool(host, key, "search_library", { query: "x", book: "abc" });
      expect(isToolError(short)).toBe(true);
    } finally {
      await host.stop();
    }
  });

  it("validation: the schema refuses an empty query, empty kinds, and a bad limit", async () => {
    const books = [makeBook("bookalpha1", 1000)];
    const { host, key } = await connect({ library: { books } as any });
    try {
      for (const [args, field] of [
        [{ query: "" }, "query"],
        [{ query: "x", kinds: [] }, "kinds"],
        [{ query: "x", limit: 0 }, "limit"],
        [{ query: "x", kinds: ["poem"] }, "kinds.0"],
      ] as const) {
        const answer = await callTool(host, key, "search_library", args);
        expect(isToolError(answer)).toBe(true);
        expect(textOf(answer)).toContain(`does not match: ${field}: `);
        expect(textOf(answer)).toContain("input schema: {");
        expect(textOf(answer)).toContain('"properties"');
      }
    } finally {
      await host.stop();
    }
  });

  it("tutorial refusal: an unavailable Library refuses at the endpoint", async () => {
    const books = [makeBook("bookalpha1", 1000)];
    const { host, key } = await connect({ library: { books } as any });
    try {
      host.setLibraryAvailable(false);
      const answer = await callTool(host, key, "search_library", { query: "x" });
      expect(answer.status).toBe(503);
    } finally {
      await host.stop();
    }
  });
});

describe("markedExcerpt", () => {
  it("wraps every match in «»", () => {
    expect(
      markedExcerpt({ text: "The harbour lights glowed.", highlights: [{ from: 4, to: 11 }] })
    ).toBe("The «harbour» lights glowed.");
  });

  it("skips ranges outside the text instead of breaking the line", () => {
    expect(
      markedExcerpt({
        text: "short",
        highlights: [
          { from: -2, to: 2 },
          { from: 1, to: 99 },
          { from: 3, to: 2 },
          { from: 0, to: 5 },
        ],
      })
    ).toBe("«short»");
  });

  it("collapses whitespace and cuts long snippets like every other excerpt", () => {
    expect(
      markedExcerpt({ text: `  Once   upon\n\ta   time  `, highlights: [{ from: 2, to: 6 }] })
    ).toBe("«Once» upon a time");
    const long = markedExcerpt({ text: "a".repeat(200), highlights: [{ from: 0, to: 1 }] });
    expect(long).toBe(`«a»${"a".repeat(147)}…`);
  });
});
