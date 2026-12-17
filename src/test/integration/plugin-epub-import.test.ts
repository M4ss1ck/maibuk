// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";
import { buildEpubWithNavFixture } from "@/test/support/epub-fixtures";

let testDb: DatabaseAdapter;

const { mockGetDatabase } = vi.hoisted(() => ({ mockGetDatabase: vi.fn() }));

vi.mock("../../lib/db", () => ({ getDatabase: mockGetDatabase }));

const { createPluginHandlers } = await import("@/features/plugins/handlers");
const { importEpubProject } = await import("@/features/import/epub-import-service");
const { createMemoryPluginFileGrantStore, registerPluginFileGrantStore } = await import(
  "@/features/plugins/file-grants"
);
const { useBookStore } = await import("@/features/books/store");
const { useChapterStore } = await import("@/features/chapters/store");
const { PLUGIN_MANIFEST } = await import("@/test/support/plugin-fixtures");

const PLUGIN_ID = PLUGIN_MANIFEST.id;
let grantStore: ReturnType<typeof createMemoryPluginFileGrantStore>;

interface BookSnapshot {
  id: string;
  title: string;
  author_name: string;
  language: string;
}

interface ChapterSnapshot {
  id: string;
  title: string;
  content: string | null;
  order: number;
}

async function bookRow(id: string): Promise<BookSnapshot> {
  const rows = await testDb.select<BookSnapshot[]>(
    "SELECT id, title, author_name, language FROM books WHERE id = ?",
    [id]
  );
  if (rows.length === 0) throw new Error(`Book ${id} not found`);
  return rows[0];
}

async function chapterRows(bookId: string): Promise<ChapterSnapshot[]> {
  return testDb.select<ChapterSnapshot[]>(
    'SELECT id, title, content, "order" FROM chapters WHERE book_id = ? ORDER BY "order" ASC',
    [bookId]
  );
}

describe("Plugin library.books.importEpub", () => {
  beforeEach(async () => {
    testDb = await createTestDatabase();
    mockGetDatabase.mockReset().mockResolvedValue(testDb);
    useBookStore.setState({ books: [], currentBook: null, isLoading: false, error: null });
    useChapterStore.setState({
      chapters: [],
      currentChapter: null,
      currentBookId: null,
      isLoading: false,
      error: null,
    });
    grantStore = createMemoryPluginFileGrantStore();
    registerPluginFileGrantStore(grantStore);
  });

  afterEach(() => {
    registerPluginFileGrantStore(null);
  });

  it("imports a granted EPUB the same way the Home dialog does", async () => {
    const bytes = buildEpubWithNavFixture();
    const fromHome = await importEpubProject({ bytes, acknowledged: true });

    grantStore.queuePick(PLUGIN_ID, { name: "nav.epub", bytes });
    const grant = await grantStore.pick(PLUGIN_ID, ["epub"]);
    if (!grant) throw new Error("expected a File Grant");
    const importEpub = createPluginHandlers(PLUGIN_MANIFEST)["library.books.importEpub"];
    if (!importEpub) throw new Error("library.books.importEpub is not wired");
    const fromPlugin = await importEpub(
      { grant: grant.grant, acknowledgeWarnings: true },
      { pluginId: PLUGIN_ID }
    );
    expect(fromPlugin.status).toBe("imported");
    if (fromPlugin.status !== "imported") throw new Error("expected the EPUB to import");

    const homeBook = await bookRow(fromHome.bookId);
    const pluginBook = await bookRow(fromPlugin.bookId);
    expect(pluginBook.id).not.toBe(homeBook.id);
    expect(pluginBook.title).toBe(homeBook.title);
    expect(pluginBook.author_name).toBe(homeBook.author_name);
    expect(pluginBook.language).toBe(homeBook.language);

    const homeChapters = await chapterRows(fromHome.bookId);
    const pluginChapters = await chapterRows(fromPlugin.bookId);
    expect(homeChapters.length).toBeGreaterThan(0);
    expect(pluginChapters.map((chapter) => chapter.id)).not.toEqual(
      homeChapters.map((chapter) => chapter.id)
    );
    expect(pluginChapters.map((chapter) => chapter.title)).toEqual(
      homeChapters.map((chapter) => chapter.title)
    );
    expect(pluginChapters.map((chapter) => chapter.content)).toEqual(
      homeChapters.map((chapter) => chapter.content)
    );
  });
});
