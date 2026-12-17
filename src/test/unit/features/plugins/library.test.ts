// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";

const { mockGetDatabase } = vi.hoisted(() => ({ mockGetDatabase: vi.fn() }));

vi.mock("@/lib/db", () => ({ getDatabase: mockGetDatabase }));

const {
  getPluginBook,
  getPluginCanvas,
  getPluginChapter,
  getPluginNote,
  htmlToPlainText,
  listPluginBooks,
  listPluginCanvases,
  listPluginChapters,
  listPluginNotes,
  sanitizePluginHtml,
} = await import("@/features/plugins/library");

describe("Plugin Library reads", () => {
  let testDb: DatabaseAdapter;

  beforeEach(async () => {
    testDb = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(testDb);
    await testDb.execute(
      `INSERT INTO books (id, title, subtitle, author_name, genre, status, target_word_count, language, word_count, created_at, updated_at)
       VALUES ('b1', 'Dune', NULL, 'Frank', 'Space Opera', 'in-progress', 90000, 'en', 10, 100, 1000)`
    );
    await testDb.execute(
      `INSERT INTO chapters (id, book_id, title, content, "order", parent_id, chapter_type, word_count, status, created_at, updated_at)
       VALUES ('c1', 'b1', 'One', '<p>Hello <script>alert(1)</script><span onclick="x()">world</span></p>', 0, NULL, 'part', 2, 'revised', 100, 2000)`
    );
    await testDb.execute(
      `INSERT INTO notes (id, book_id, title, content, tags, language, word_count, "order", created_at, updated_at)
       VALUES ('n1', 'b1', 'Note', '<p>Body</p>', '["a","b"]', 'es', 1, 0, 100, 3000)`
    );
    await testDb.execute(
      `INSERT INTO notes (id, book_id, title, content, tags, language, word_count, "order", created_at, updated_at)
       VALUES ('n2', NULL, 'Unfiled', '', NULL, NULL, 0, 1, 100, 4000)`
    );
    await testDb.execute(
      `INSERT INTO canvases (id, title, doc, pinned, "order", created_at, updated_at, content_updated_at)
       VALUES ('cv1', 'Board', ?, 0, 0, 100, 5000, 5000)`,
      [
        JSON.stringify({
          schemaVersion: 7,
          nodes: [
            {
              id: "t1",
              kind: "text",
              position: { x: 10, y: 20 },
              html: '<p>Hello <script>alert(1)</script><span onclick="x()">world</span></p>',
              textColor: "#111111",
              backgroundColor: "#222222",
              width: 300,
              locked: true,
            },
            {
              id: "r1",
              kind: "reference",
              position: { x: 30, y: 40 },
              source: "note",
              targetId: "n1",
              label: "Margin",
            },
            {
              id: "i1",
              kind: "image",
              position: { x: 50, y: 60 },
              src: "data:image/png;base64,AAAA",
              width: 120,
              height: 80,
              alt: "Map",
              fileName: "map.png",
            },
            {
              id: "l1",
              kind: "label",
              position: { x: 70, y: 80 },
              text: "Title",
              font: "Georgia",
              size: 24,
              color: "#333333",
              weight: "bold",
              align: "left",
              sizing: "fixed",
              width: 240,
              bend: 15,
              rotation: 45,
            },
            {
              id: "w1",
              kind: "widget",
              position: { x: 90, y: 100 },
              html: "<html><script>alert(1)</script>widget</html>",
              width: 320,
              height: 240,
              live: true,
              permissions: {
                network: true,
                forms: false,
                modals: true,
                popups: false,
                downloads: true,
              },
              fitLimits: { minWidth: 160, maxWidth: 600, minHeight: 120, maxHeight: 400 },
              storage: { secret: "keep" },
            },
          ],
          edges: [
            {
              id: "e1",
              source: "t1",
              target: "r1",
              sourceHandle: "out",
              targetHandle: "in",
              label: "See",
              directed: true,
              color: "#ef4444",
              width: 4,
              lineStyle: "dashed",
            },
            { id: "e2", source: "r1", target: "i1" },
          ],
          strokes: [
            {
              id: "s1",
              points: [
                { x: 1, y: 2 },
                { x: 3, y: 4 },
              ],
              color: "#000000",
              width: 2,
            },
          ],
          viewport: { x: 5, y: 6, zoom: 2 },
        }),
      ]
    );
  });

  it("maps a Book's row to the API shape with its Genre and Book Status", async () => {
    expect(await getPluginBook("b1")).toEqual({
      id: "b1",
      title: "Dune",
      subtitle: null,
      authorName: "Frank",
      genre: "Space Opera",
      language: "en",
      wordCount: 10,
      targetWordCount: 90_000,
      status: "in-progress",
      updatedAt: 1_000_000,
    });
    expect(await getPluginBook("absent")).toBeNull();
    expect(await listPluginBooks()).toHaveLength(1);
  });

  it("lists a Book's Chapters in order and returns one with sanitized content", async () => {
    expect(await listPluginChapters("b1")).toEqual([
      {
        id: "c1",
        bookId: "b1",
        title: "One",
        order: 0,
        parentId: null,
        wordCount: 2,
        chapterType: "part",
        status: "revised",
        updatedAt: 2_000_000,
      },
    ]);

    const chapter = await getPluginChapter("c1");
    expect(chapter?.content.text).toBe("Hello world");
    expect(chapter?.content.html).not.toContain("<script");
    expect(chapter?.content.html).not.toContain("onclick");
    expect(chapter?.content.html).toContain("world");
    expect(await getPluginChapter("absent")).toBeNull();
  });

  it("lists every Note or one Book's, and parses tags for a Note's content read", async () => {
    await expect(listPluginNotes()).resolves.toHaveLength(2);
    await expect(listPluginNotes("b1")).resolves.toEqual([
      {
        id: "n1",
        bookId: "b1",
        title: "Note",
        language: "es",
        tags: ["a", "b"],
        wordCount: 1,
        updatedAt: 3_000_000,
      },
    ]);

    const note = await getPluginNote("n1");
    expect(note?.language).toBe("es");
    expect(note?.tags).toEqual(["a", "b"]);
    expect(note?.content).toEqual({ text: "Body", html: "<p>Body</p>" });
    expect(await getPluginNote("absent")).toBeNull();

    const unfiled = (await listPluginNotes()).find((entry) => entry.id === "n2");
    expect(unfiled?.language).toBeNull();
  });

  it("returns Canvas metadata with no Book association, lists it with no nodes, and gets it with its nodes", async () => {
    expect(await listPluginCanvases()).toEqual([
      { id: "cv1", bookId: null, title: "Board", updatedAt: 5_000_000 },
    ]);
    expect(await listPluginCanvases("b1")).toEqual([]);
    const canvas = await getPluginCanvas("cv1");
    expect(canvas).toMatchObject({
      id: "cv1",
      bookId: null,
      title: "Board",
      updatedAt: 5_000_000,
    });
    expect(canvas?.nodes).toHaveLength(5);
    expect(canvas?.edges).toHaveLength(2);
    expect(await getPluginCanvas("absent")).toBeNull();
  });

  it("maps a Text Box node to plain text and sanitized HTML with its position and lock", async () => {
    const nodes = (await getPluginCanvas("cv1"))?.nodes ?? [];
    const node = nodes.find((entry) => entry.id === "t1");
    expect(node).toMatchObject({
      id: "t1",
      kind: "text",
      position: { x: 10, y: 20 },
      locked: true,
      text: "Hello world",
      textColor: "#111111",
      backgroundColor: "#222222",
      width: 300,
    });
    expect(node?.kind).toBe("text");
    const html = node?.kind === "text" ? node.html : "";
    expect(html).toContain("world");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onclick");
  });

  it("maps a Canvas Reference node with its source, target, and label", async () => {
    const nodes = (await getPluginCanvas("cv1"))?.nodes ?? [];
    expect(nodes.find((entry) => entry.id === "r1")).toEqual({
      id: "r1",
      kind: "reference",
      position: { x: 30, y: 40 },
      locked: false,
      source: "note",
      targetId: "n1",
      label: "Margin",
    });
  });

  it("maps a Canvas Image without src unless includeImageSrc is true", async () => {
    const withoutSrc = ((await getPluginCanvas("cv1"))?.nodes ?? []).find(
      (entry) => entry.id === "i1"
    );
    expect(withoutSrc).toEqual({
      id: "i1",
      kind: "image",
      position: { x: 50, y: 60 },
      locked: false,
      width: 120,
      height: 80,
      alt: "Map",
      fileName: "map.png",
    });
    expect(withoutSrc).not.toHaveProperty("src");

    const withSrc = ((await getPluginCanvas("cv1", { includeImageSrc: true }))?.nodes ?? []).find(
      (entry) => entry.id === "i1"
    );
    expect(withSrc).toEqual({
      id: "i1",
      kind: "image",
      position: { x: 50, y: 60 },
      locked: false,
      width: 120,
      height: 80,
      alt: "Map",
      fileName: "map.png",
      src: "data:image/png;base64,AAAA",
    });
  });

  it("maps a Canvas Label with its style and transform fields", async () => {
    const nodes = (await getPluginCanvas("cv1"))?.nodes ?? [];
    expect(nodes.find((entry) => entry.id === "l1")).toEqual({
      id: "l1",
      kind: "label",
      position: { x: 70, y: 80 },
      locked: false,
      text: "Title",
      font: "Georgia",
      size: 24,
      color: "#333333",
      weight: "bold",
      align: "left",
      sizing: "fixed",
      width: 240,
      bend: 15,
      rotation: 45,
    });
  });

  it("maps a Canvas Widget with raw HTML, permissions, and fit limits but never storage", async () => {
    const nodes = (await getPluginCanvas("cv1"))?.nodes ?? [];
    const widget = nodes.find((entry) => entry.id === "w1");
    expect(widget).toEqual({
      id: "w1",
      kind: "widget",
      position: { x: 90, y: 100 },
      locked: false,
      html: "<html><script>alert(1)</script>widget</html>",
      width: 320,
      height: 240,
      live: true,
      permissions: {
        network: true,
        forms: false,
        modals: true,
        popups: false,
        downloads: true,
      },
      fitLimits: { minWidth: 160, maxWidth: 600, minHeight: 120, maxHeight: 400 },
    });
    expect(widget).not.toHaveProperty("storage");
  });

  it("maps Connections between nodes with their optional styling", async () => {
    expect((await getPluginCanvas("cv1"))?.edges).toEqual([
      {
        id: "e1",
        source: "t1",
        target: "r1",
        sourceHandle: "out",
        targetHandle: "in",
        label: "See",
        directed: true,
        color: "#ef4444",
        width: 4,
        lineStyle: "dashed",
      },
      { id: "e2", source: "r1", target: "i1" },
    ]);
  });

  it("never exposes Drawings or the viewport", async () => {
    const canvas = await getPluginCanvas("cv1");
    expect(canvas).not.toBeNull();
    expect(canvas).not.toHaveProperty("strokes");
    expect(canvas).not.toHaveProperty("viewport");
    expect(canvas).not.toHaveProperty("doc");
  });

  it("strips scripts and event handlers from the HTML it hands a Plugin", () => {
    const html = '<p>ok</p><script>alert(1)</script><img src="x" onerror="steal()">';
    const sanitized = sanitizePluginHtml(html);
    expect(sanitized).toContain("<p>ok</p>");
    expect(sanitized).not.toContain("<script");
    expect(sanitized).not.toContain("onerror");
    expect(sanitizePluginHtml(null)).toBe("");
  });

  it("separates block elements and turns a hard break into a newline", () => {
    expect(htmlToPlainText("<h1>Title</h1><p>Body</p>")).toBe("Title\n\nBody");
    expect(htmlToPlainText("<p>a<br>b</p>")).toBe("a\nb");
    const list = htmlToPlainText("<ul><li>one</li><li>two</li></ul>");
    expect(list).not.toBe("onetwo");
    expect(list).toContain("one");
    expect(list).toContain("two");
    const quote = htmlToPlainText("<blockquote><p>q</p></blockquote><p>after</p>");
    expect(quote).not.toBe("qafter");
    expect(htmlToPlainText("<p>Hello <strong>world</strong></p>")).toBe("Hello world");
    expect(htmlToPlainText(null)).toBe("");
    expect(htmlToPlainText("")).toBe("");
  });

  it("matches the real editor's getText for a fixture document", () => {
    const html =
      "<h1>Title</h1><p>Intro <strong>bold</strong>.</p>" +
      "<ul><li>one</li><li>two</li></ul>" +
      "<blockquote><p>Quote</p></blockquote><p>a<br>b</p>";
    const editor = new Editor({ extensions: createRichTextExtensions(), content: html });
    try {
      expect(htmlToPlainText(html)).toBe(editor.getText());
    } finally {
      editor.destroy();
    }
  });
});
