// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";
import {
  isEntityChange,
  onChange,
  resetChangeFeedForTests,
  type Change,
} from "@/features/sync/change-feed";
import {
  registerPendingEditsFlush,
  resetPendingEditsForTests,
} from "@/features/sync/pending-edits";
import { scanEpub } from "@/features/import/epub-scanner";
import {
  buildEncryptedEpubFixture,
  buildEpubFixture,
  buildMinimalEpubFixture,
} from "@/test/support/epub-fixtures";
import { PluginApiError } from "@/plugin-sdk/protocol";

const { mockGetDatabase } = vi.hoisted(() => ({ mockGetDatabase: vi.fn() }));

vi.mock("@/lib/db", () => ({ getDatabase: mockGetDatabase }));

const {
  createPluginBook,
  createPluginNote,
  fragmentToHtml,
  getPluginChapter,
  getPluginNote,
  importPluginEpub,
  updatePluginChapterContent,
  updatePluginNote,
} = await import("@/features/plugins/library");

function buildLossyEpub(): Uint8Array {
  return buildEpubFixture({
    extraFiles: {
      "EPUB/chapter-1.xhtml": "<html><body><p>One</p></body></html>",
      "EPUB/audio/theme.mp3": new Uint8Array([1, 2, 3]),
    },
    opf: `<?xml version="1.0" encoding="UTF-8"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:title>Lossy Import</dc:title>
          <dc:creator>Author</dc:creator>
          <dc:language>en</dc:language>
        </metadata>
        <manifest>
          <item id="chapter-1" href="chapter-1.xhtml" media-type="application/xhtml+xml" />
          <item id="audio" href="audio/theme.mp3" media-type="audio/mpeg" />
        </manifest>
        <spine><itemref idref="chapter-1" /></spine>
      </package>`,
  });
}

describe("Plugin Library writes", () => {
  let testDb: DatabaseAdapter;
  let changes: Change[];

  async function chapterContent(id: string): Promise<string | null> {
    const rows = await testDb.select<{ content: string | null }[]>(
      "SELECT content FROM chapters WHERE id = ?",
      [id]
    );
    return rows.length > 0 ? rows[0].content : null;
  }

  async function bookRow(id: string): Promise<{
    title: string;
    author_name: string;
    genre: string | null;
    language: string;
    status: string;
  } | null> {
    const rows = await testDb.select<
      {
        title: string;
        author_name: string;
        genre: string | null;
        language: string;
        status: string;
      }[]
    >("SELECT title, author_name, genre, language, status FROM books WHERE id = ?", [id]);
    return rows.length > 0 ? rows[0] : null;
  }

  async function bookCount(): Promise<number> {
    const rows = await testDb.select<{ count: number }[]>("SELECT COUNT(*) AS count FROM books");
    return rows[0].count;
  }

  async function noteRow(id: string): Promise<{
    book_id: string | null;
    title: string;
    content: string;
    tags: string[];
    word_count: number;
  } | null> {
    const rows = await testDb.select<
      {
        book_id: string | null;
        title: string;
        content: string;
        tags: string;
        word_count: number;
      }[]
    >("SELECT book_id, title, content, tags, word_count FROM notes WHERE id = ?", [id]);
    if (rows.length === 0) return null;
    return { ...rows[0], tags: JSON.parse(rows[0].tags) as string[] };
  }

  beforeEach(async () => {
    testDb = await createTestDatabase();
    mockGetDatabase.mockReset();
    mockGetDatabase.mockResolvedValue(testDb);
    resetChangeFeedForTests();
    resetPendingEditsForTests();
    changes = [];
    onChange((signal) => {
      if (isEntityChange(signal)) changes.push(signal);
    });
    await testDb.execute(
      `INSERT INTO books (id, title, subtitle, author_name, language, word_count, created_at, updated_at)
       VALUES ('b1', 'Dune', NULL, 'Frank', 'en', 10, 100, 1000)`
    );
    await testDb.execute(
      `INSERT INTO chapters (id, book_id, title, content, "order", parent_id, word_count, created_at, updated_at)
       VALUES ('c1', 'b1', 'One', '<p>Old</p>', 0, NULL, 2, 100, 2000)`
    );
    await testDb.execute(
      `INSERT INTO notes (id, book_id, title, content, tags, language, word_count, "order", created_at, updated_at)
       VALUES ('n1', 'b1', 'Note', '<p>Body</p>', '[]', 'en', 1, 0, 100, 3000)`
    );
  });

  afterEach(() => {
    resetChangeFeedForTests();
    resetPendingEditsForTests();
  });

  it("writes sanitized HTML and emits a local Change for the Chapter's Book", async () => {
    await updatePluginChapterContent("c1", {
      html: '<p>ok</p><script>alert(1)</script><span onclick="x()">world</span>',
    });

    const stored = await chapterContent("c1");
    expect(stored).toContain("<p>ok</p>");
    expect(stored).toContain("world");
    expect(stored).not.toContain("<script");
    expect(stored).not.toContain("onclick");
    expect(changes).toEqual([{ entity: "book", id: "b1", origin: "local", kind: "content" }]);
  });

  it("escapes a text fragment into paragraphs and leaves a script as text", async () => {
    await updatePluginChapterContent("c1", { text: "One & <two>\n<script>" });

    expect(await chapterContent("c1")).toBe("<p>One &amp; &lt;two&gt;<br>&lt;script&gt;</p>");
  });

  it("writes empty content for an empty text fragment", async () => {
    await updatePluginChapterContent("c1", { text: "" });

    expect(await chapterContent("c1")).toBe("");
    expect(fragmentToHtml({ text: "" })).toBe("");
  });

  it("refuses and writes nothing when a pending-edits Flush fails", async () => {
    const off = registerPendingEditsFlush(() => Promise.reject(new Error("disk full")));
    try {
      await expect(updatePluginChapterContent("c1", { text: "New" })).rejects.toMatchObject({
        name: "PluginApiError",
        code: "library-unavailable",
      });
    } finally {
      off();
    }
    expect(await chapterContent("c1")).toBe("<p>Old</p>");
    expect(changes).toEqual([]);
  });

  it("runs a resolving pending-edits Flush before the write", async () => {
    let contentAtFlush: string | null = null;
    const off = registerPendingEditsFlush(async () => {
      contentAtFlush = await chapterContent("c1");
    });
    try {
      await updatePluginChapterContent("c1", { text: "New" });
    } finally {
      off();
    }
    expect(contentAtFlush).toBe("<p>Old</p>");
    expect(await chapterContent("c1")).toBe("<p>New</p>");
  });

  it("creates an empty Book with the given fields and emits one local Book Change", async () => {
    const { bookId } = await createPluginBook({
      title: "Fresh",
      authorName: "Ada",
      genre: "Mystery",
      language: "es-AR",
    });

    expect(await bookRow(bookId)).toEqual({
      title: "Fresh",
      author_name: "Ada",
      genre: "Mystery",
      language: "es-AR",
      status: "draft",
    });
    expect(changes).toEqual([{ entity: "book", id: bookId, origin: "local", kind: "content" }]);
  });

  it("stores an empty Author Name when authorName is omitted", async () => {
    const { bookId } = await createPluginBook({ title: "No Author" });

    expect((await bookRow(bookId))?.author_name).toBe("");
  });

  it("creates a Book Note and returns a noteId whose row holds sanitized content", async () => {
    const { noteId } = await createPluginNote({
      title: "Fresh",
      bookId: "b1",
      content: { html: "<p>ok</p><script>alert(1)</script>" },
    });

    const row = await noteRow(noteId);
    expect(row?.book_id).toBe("b1");
    expect(row?.title).toBe("Fresh");
    expect(row?.content).toContain("<p>ok</p>");
    expect(row?.content).not.toContain("<script");
  });

  it("creates an Unfiled Note when no bookId is given", async () => {
    const { noteId } = await createPluginNote({ title: "Loose" });

    expect((await noteRow(noteId))?.book_id).toBeNull();
  });

  it("creates a Note with normalized Tags in the one write", async () => {
    const { noteId } = await createPluginNote({
      title: "Tagged",
      bookId: "b1",
      tags: [" a ", "b", "a", "  "],
    });

    const row = await noteRow(noteId);
    expect(row?.tags).toEqual(["a", "b"]);
    expect(changes).toEqual([{ entity: "note", id: noteId, origin: "local", kind: "content" }]);
  });

  it("updates only a Note's title", async () => {
    await updatePluginNote({ noteId: "n1", title: "Renamed" });

    const row = await noteRow("n1");
    expect(row?.title).toBe("Renamed");
    expect(row?.content).toBe("<p>Body</p>");
  });

  it("updates only a Note's content, sanitized", async () => {
    await updatePluginNote({
      noteId: "n1",
      content: { html: "<p>New</p><script>alert(1)</script>" },
    });

    const row = await noteRow("n1");
    expect(row?.title).toBe("Note");
    expect(row?.content).toContain("<p>New</p>");
    expect(row?.content).not.toContain("<script");
  });

  it("refuses to update a Note that does not exist", async () => {
    await expect(updatePluginNote({ noteId: "ghost", title: "x" })).rejects.toBeInstanceOf(
      PluginApiError
    );
    expect(changes).toEqual([]);
  });

  it("refuses to update a Chapter that does not exist", async () => {
    await expect(updatePluginChapterContent("ghost", { text: "x" })).rejects.toBeInstanceOf(
      PluginApiError
    );
    expect(changes).toEqual([]);
  });

  it("writes when expectedUpdatedAt matches the Chapter as read", async () => {
    const read = await getPluginChapter("c1");

    await updatePluginChapterContent("c1", { text: "New" }, read?.updatedAt);

    expect(await chapterContent("c1")).toBe("<p>New</p>");
    expect(changes).toEqual([{ entity: "book", id: "b1", origin: "local", kind: "content" }]);
  });

  it("refuses with conflict when updated_at differs from the read and writes nothing", async () => {
    const read = await getPluginChapter("c1");
    await testDb.execute("UPDATE chapters SET updated_at = ? WHERE id = 'c1'", [2001]);

    await expect(
      updatePluginChapterContent("c1", { text: "New" }, read?.updatedAt)
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "conflict",
      message: "Chapter c1 changed since it was read",
    });

    expect(await chapterContent("c1")).toBe("<p>Old</p>");
    expect(changes).toEqual([]);
  });

  it("refuses with conflict when the flush landed typing in the same second", async () => {
    const read = await getPluginChapter("c1");
    const off = registerPendingEditsFlush(() =>
      testDb.execute("UPDATE chapters SET content = ? WHERE id = 'c1'", ["<p>Typed</p>"])
    );
    try {
      await expect(
        updatePluginChapterContent("c1", { text: "New" }, read?.updatedAt)
      ).rejects.toMatchObject({
        name: "PluginApiError",
        code: "conflict",
        message: "Chapter c1 changed since it was read",
      });
    } finally {
      off();
    }

    expect(await chapterContent("c1")).toBe("<p>Typed</p>");
    expect(changes).toEqual([]);
  });

  it("refuses a Tutorial Library id without writing", async () => {
    await expect(
      updatePluginChapterContent("tutorial-chapter", { text: "x" })
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "library-unavailable",
    });
    await expect(createPluginNote({ title: "x", bookId: "tutorial-book" })).rejects.toMatchObject({
      name: "PluginApiError",
      code: "library-unavailable",
    });

    expect(await chapterContent("tutorial-chapter")).toBeNull();
    expect(changes).toEqual([]);
  });

  it("counts a created Note's words from the content it writes", async () => {
    const { noteId } = await createPluginNote({
      title: "Counted",
      content: { text: "one two three" },
    });

    expect((await noteRow(noteId))?.word_count).toBe(3);
  });

  it("recounts a Note's words when a Plugin writes new content", async () => {
    await updatePluginNote({ noteId: "n1", content: { text: "one two three four" } });

    expect((await noteRow("n1"))?.word_count).toBe(4);
  });

  it("leaves a Note's word count untouched on a title-only update", async () => {
    await updatePluginNote({ noteId: "n1", title: "Renamed" });

    const row = await noteRow("n1");
    expect(row?.title).toBe("Renamed");
    expect(row?.word_count).toBe(1);
  });

  it("writes when expectedUpdatedAt matches the Note as read", async () => {
    const read = await getPluginNote("n1");

    await updatePluginNote({
      noteId: "n1",
      content: { text: "New" },
      expectedUpdatedAt: read?.updatedAt,
    });

    expect((await noteRow("n1"))?.content).toBe("<p>New</p>");
    expect(changes).toEqual([{ entity: "note", id: "n1", origin: "local", kind: "content" }]);
  });

  it("refuses a Note with a stale expectedUpdatedAt and writes nothing", async () => {
    const read = await getPluginNote("n1");
    await testDb.execute("UPDATE notes SET updated_at = ? WHERE id = 'n1'", [3001]);

    await expect(
      updatePluginNote({
        noteId: "n1",
        content: { text: "New" },
        expectedUpdatedAt: read?.updatedAt,
      })
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "conflict",
      message: "Note n1 changed since it was read",
    });

    expect((await noteRow("n1"))?.content).toBe("<p>Body</p>");
    expect(changes).toEqual([]);
  });

  it("refuses with conflict when the flush landed Note typing in the same second", async () => {
    const read = await getPluginNote("n1");
    const off = registerPendingEditsFlush(() =>
      testDb.execute("UPDATE notes SET content = ? WHERE id = 'n1'", ["<p>Typed</p>"])
    );
    try {
      await expect(
        updatePluginNote({
          noteId: "n1",
          content: { text: "New" },
          expectedUpdatedAt: read?.updatedAt,
        })
      ).rejects.toMatchObject({
        name: "PluginApiError",
        code: "conflict",
        message: "Note n1 changed since it was read",
      });
    } finally {
      off();
    }

    expect((await noteRow("n1"))?.content).toBe("<p>Typed</p>");
    expect(changes).toEqual([]);
  });

  it("leaves an unguarded Note write free to replace what is stored", async () => {
    await updatePluginNote({ noteId: "n1", content: { text: "New" } });

    expect((await noteRow("n1"))?.content).toBe("<p>New</p>");
  });

  it("imports an EPUB with acknowledgeWarnings and strips issue details from the report", async () => {
    const bytes = buildLossyEpub();
    expect(scanEpub(bytes).issues.some((issue) => issue.details !== undefined)).toBe(true);

    const result = await importPluginEpub(bytes, true);

    expect(result.status).toBe("imported");
    if (result.status !== "imported") throw new Error("expected the EPUB to import");
    expect(result.report.summary).toEqual(scanEpub(bytes).summary);
    expect(result.report.issues.some((issue) => issue.severity === "lossy")).toBe(true);
    for (const issue of result.report.issues) {
      expect(issue).not.toHaveProperty("details");
    }
    expect(await bookRow(result.bookId)).toMatchObject({
      title: "Lossy Import",
      author_name: "Author",
      language: "en",
    });
  });

  it("returns needs-acknowledgement for warnings and writes no Book", async () => {
    const bytes = buildMinimalEpubFixture();
    const before = await bookCount();

    const result = await importPluginEpub(bytes, false);

    expect(result.status).toBe("needs-acknowledgement");
    expect(result.report.summary).toEqual(scanEpub(bytes).summary);
    expect(await bookCount()).toBe(before);
  });

  it("returns blocked for a blocking EPUB and writes no Book", async () => {
    const bytes = buildEncryptedEpubFixture();
    const before = await bookCount();

    const result = await importPluginEpub(bytes, true);

    expect(result.status).toBe("blocked");
    expect(result.report.summary.blocking).toBeGreaterThan(0);
    expect(await bookCount()).toBe(before);
  });
});
