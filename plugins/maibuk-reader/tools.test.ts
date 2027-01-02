// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createTestHost } from "@/features/plugins/test-kit";
import { createPluginClient, type PluginMessagePort } from "@/plugin-sdk";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import { startReader } from "./runtime";
import { bookmarksKey, highlightsKey, SHELF_KEY } from "./shelf";
import { readerManifest, readerStorage, shelfEntry } from "./test-support";

const DUNE = "aaaaaaaa-0000-4000-8000-000000000001";
const NEUROMANCER = "bbbbbbbb-0000-4000-8000-000000000002";
const TWIN = "aaaaaaaa-0000-4000-8000-000000000003";
const GONE = "cccccccc-0000-4000-8000-000000000004";

function seededStorage(): Map<string, unknown> {
  const storage = readerStorage();
  storage.set(SHELF_KEY, [
    shelfEntry({
      id: DUNE,
      grant: "g1",
      title: "Dune",
      author: "Frank Herbert",
      format: "epub",
      lastReadAt: 3000,
      progress: { page: 42, pageCount: 210 },
    }),
    shelfEntry({
      id: NEUROMANCER,
      grant: "g2",
      title: "Neuromancer",
      author: "William Gibson",
      format: "pdf",
      lastReadAt: 2000,
      progress: { fraction: 0.5 },
    }),
    shelfEntry({ id: TWIN, grant: "g3", title: "Ambiguous Twin", format: "pdf", lastReadAt: 1000 }),
    shelfEntry({
      id: GONE,
      grant: "g4",
      title: "Gone Book",
      author: "Anon",
      format: "mobi",
      lastReadAt: 500,
      state: "missing",
    }),
  ]);
  storage.set(highlightsKey(DUNE), [
    {
      id: "h1",
      section: 0,
      start: 0,
      end: 5,
      color: "yellow",
      text: "first passage",
      note: "",
      where: "Chapter 1",
      createdAt: 1,
    },
    {
      id: "h2",
      section: 1,
      start: 10,
      end: 20,
      color: "green",
      text: "second\npassage",
      note: "my note\nsecond line",
      where: "",
      createdAt: 2,
    },
    {
      id: "h3",
      section: 2,
      start: 0,
      end: 4,
      color: "blue",
      text: "third",
      note: "",
      where: "",
      createdAt: 3,
    },
  ]);
  storage.set(bookmarksKey(DUNE), [
    {
      id: "b1",
      position: { kind: "page", page: 4, zoom: "width" },
      createdAt: Date.UTC(2026, 2, 4, 12),
      where: "",
      text: "",
    },
    {
      id: "b2",
      position: { kind: "section", index: 1, fraction: 0.5 },
      createdAt: 0,
      where: "Part Two",
      text: "Arrakis",
    },
  ]);
  return storage;
}

function startTools(storage: Map<string, unknown>) {
  const sent: { kind?: string; method?: string }[] = [];
  const host = createTestHost({ manifest: readerManifest(), storage });
  const inner = host.port;
  const port = {
    postMessage(message: string | { kind?: string; method?: string }, transfer?: Transferable[]) {
      sent.push(typeof message === "string" ? JSON.parse(message) : message);
      if (transfer === undefined) inner.postMessage(message);
      else inner.postMessage(message, transfer);
    },
    get onmessage() {
      return inner.onmessage;
    },
    set onmessage(next: ((event: MessageEvent) => void) | null) {
      inner.onmessage = next;
    },
  };
  startReader(createPluginClient(port as unknown as PluginMessagePort), servePluginUi);
  return { host, sent };
}

function cursorOf(answer: string): string | null {
  const match = /\nnext cursor: (\S+)$/.exec(answer);
  return match === null ? null : match[1];
}

async function everyPage(call: (cursor: string | undefined) => Promise<string>): Promise<string[]> {
  const pages: string[] = [];
  let cursor: string | undefined;
  for (let guard = 0; guard < 100; guard++) {
    const answer = await call(cursor);
    pages.push(answer);
    const next = cursorOf(answer);
    if (next === null) return pages;
    cursor = next;
  }
  throw new Error("paging did not finish");
}

describe("Reader Plugin Tools", () => {
  it("listDocuments lists the Shelf with ids, authors, formats, progress and Missing Document state", async () => {
    const { host } = startTools(seededStorage());
    try {
      expect(await host.callTool("listDocuments", {})).toBe(
        [
          "4 of 4 Documents",
          "",
          `${DUNE} | Dune | Frank Herbert | epub | page 42 of 210`,
          "",
          `${NEUROMANCER} | Neuromancer | William Gibson | pdf | 50%`,
          "",
          `${TWIN} | Ambiguous Twin | pdf`,
          "",
          `${GONE} | Gone Book | Anon | mobi | Missing Document`,
        ].join("\n")
      );
    } finally {
      await host.stop();
    }
  });

  it("listDocuments filters by title or author ignoring case", async () => {
    const { host } = startTools(seededStorage());
    try {
      expect(await host.callTool("listDocuments", { query: "GIBSON" })).toBe(
        `1 of 1 Documents\n\n${NEUROMANCER} | Neuromancer | William Gibson | pdf | 50%`
      );
      expect(await host.callTool("listDocuments", { query: "twin" })).toContain(
        `${TWIN} | Ambiguous Twin`
      );
      expect(await host.callTool("listDocuments", { query: "nothing here" })).toBe(
        "0 of 0 Documents\n\nNo Documents match."
      );
    } finally {
      await host.stop();
    }
  });

  it("readHighlights answers with quoted text, color, where, indented multi-line notes and the count", async () => {
    const { host } = startTools(seededStorage());
    try {
      expect(await host.callTool("readHighlights", { document: DUNE })).toBe(
        [
          'Highlights in "Dune": 3 of 3',
          "",
          '"first passage"\ncolor: yellow\nwhere: Chapter 1',
          "",
          '"second\n  passage"\ncolor: green\nnote: my note\n  second line',
          "",
          '"third"\ncolor: blue',
        ].join("\n")
      );
    } finally {
      await host.stop();
    }
  });

  it("readBookmarks answers with where, text, the page fallback and the date", async () => {
    const { host } = startTools(seededStorage());
    try {
      expect(await host.callTool("readBookmarks", { document: DUNE })).toBe(
        [
          'Bookmarks in "Dune": 2 of 2',
          "",
          "where: page 5\ndate: 2026-03-04",
          "",
          "where: Part Two\ntext: Arrakis",
        ].join("\n")
      );
    } finally {
      await host.stop();
    }
  });

  it("answers with an empty count when a Document has no Highlights or Bookmarks", async () => {
    const { host } = startTools(seededStorage());
    try {
      expect(await host.callTool("readHighlights", { document: TWIN })).toBe(
        'Highlights in "Ambiguous Twin": 0 of 0\n\nThis Document has no Highlights.'
      );
      expect(await host.callTool("readBookmarks", { document: TWIN })).toBe(
        'Bookmarks in "Ambiguous Twin": 0 of 0\n\nThis Document has no Bookmarks.'
      );
    } finally {
      await host.stop();
    }
  });

  it("answers for a Missing Document from its stored Highlights", async () => {
    const storage = seededStorage();
    storage.set(highlightsKey(GONE), [
      {
        id: "g1",
        section: 0,
        start: 0,
        end: 3,
        color: "pink",
        text: "kept",
        note: "",
        where: "",
        createdAt: 0,
      },
    ]);
    const { host } = startTools(storage);
    try {
      expect(await host.callTool("readHighlights", { document: GONE })).toBe(
        'Highlights in "Gone Book": 1 of 1\n\n"kept"\ncolor: pink'
      );
    } finally {
      await host.stop();
    }
  });

  it("matches a Document by an unambiguous id prefix of 8 or more characters", async () => {
    const { host } = startTools(seededStorage());
    try {
      expect(await host.callTool("readHighlights", { document: "bbbbbbbb" })).toBe(
        'Highlights in "Neuromancer": 0 of 0\n\nThis Document has no Highlights.'
      );
      await expect(host.callTool("readHighlights", { document: "aaaaaaa" })).rejects.toThrow(
        "No Document matches"
      );
    } finally {
      await host.stop();
    }
  });

  it("refuses an ambiguous prefix and lists the candidate ids and titles", async () => {
    const { host } = startTools(seededStorage());
    try {
      const error = host.callTool("readHighlights", { document: "aaaaaaaa" });
      await expect(error).rejects.toThrow(DUNE);
      await expect(error).rejects.toThrow(TWIN);
      await expect(error).rejects.toThrow("Dune");
      await expect(error).rejects.toThrow("Ambiguous Twin");
    } finally {
      await host.stop();
    }
  });

  it("refuses an unknown Document and says to call listDocuments", async () => {
    const { host } = startTools(seededStorage());
    try {
      await expect(host.callTool("readBookmarks", { document: "zzzzzzzzzz" })).rejects.toThrow(
        'No Document matches "zzzzzzzzzz". Call plugin.maibuk-reader.listDocuments'
      );
    } finally {
      await host.stop();
    }
  });

  it("pages listDocuments with a cursor and returns every Document exactly once", async () => {
    const { host } = startTools(seededStorage());
    try {
      const pages = await everyPage((cursor) =>
        host.callTool("listDocuments", cursor === undefined ? { limit: 3 } : { limit: 3, cursor })
      );
      expect(pages).toHaveLength(2);
      expect(pages[0]).toMatch(/^3 of 4 Documents\n/);
      expect(pages[0]).toMatch(/\nnext cursor: \S+$/);
      expect(pages[1]).toMatch(/^1 of 4 Documents\n/);
      expect(pages[1]).not.toContain("next cursor");
      const ids = pages.join("\n").match(/^[a-f0-9]{8}-\S+/gm);
      expect(ids).toEqual([DUNE, NEUROMANCER, TWIN, GONE]);
    } finally {
      await host.stop();
    }
  });

  it("pages readHighlights with a cursor and returns every Highlight exactly once", async () => {
    const { host } = startTools(seededStorage());
    try {
      const pages = await everyPage((cursor) =>
        host.callTool(
          "readHighlights",
          cursor === undefined ? { document: DUNE, limit: 2 } : { document: DUNE, limit: 2, cursor }
        )
      );
      expect(pages).toHaveLength(2);
      expect(pages[0]).toContain('Highlights in "Dune": 2 of 3');
      const joined = pages.join("\n");
      expect(joined.match(/"first passage"/g)).toHaveLength(1);
      expect(joined.match(/"second\n {2}passage"/g)).toHaveLength(1);
      expect(joined.match(/"third"/g)).toHaveLength(1);
    } finally {
      await host.stop();
    }
  });

  it("keeps each answer under 45,000 characters when a page holds 100 maximum-size Highlights", async () => {
    const storage = seededStorage();
    const highlights = Array.from({ length: 100 }, (_, index) => ({
      id: `big-${index}`,
      section: 0,
      start: index * 10,
      end: index * 10 + 5,
      color: "yellow",
      text: `${String(index).padStart(3, "0")}${"x".repeat(1997)}`,
      note: "n".repeat(10000),
      where: "",
      createdAt: 0,
    }));
    storage.set(highlightsKey(DUNE), highlights);
    const { host } = startTools(storage);
    try {
      const pages = await everyPage((cursor) =>
        host.callTool(
          "readHighlights",
          cursor === undefined ? { document: DUNE } : { document: DUNE, cursor }
        )
      );
      expect(pages.length).toBeGreaterThan(1);
      for (const page of pages) expect(page.length).toBeLessThanOrEqual(45_000);
      const joined = pages.join("\n");
      for (let index = 0; index < 100; index++) {
        const marker = `"${String(index).padStart(3, "0")}x`;
        expect(joined.split(marker)).toHaveLength(2);
      }
    } finally {
      await host.stop();
    }
  });

  it("refuses a bad cursor with an error that says so", async () => {
    const { host } = startTools(seededStorage());
    try {
      for (const cursor of ["!!!", btoa("abc"), btoa("99")]) {
        await expect(host.callTool("listDocuments", { cursor })).rejects.toThrow(
          "The cursor is not valid"
        );
      }
    } finally {
      await host.stop();
    }
  });

  it("refuses input the manifest schema does not allow", async () => {
    const { host } = startTools(seededStorage());
    try {
      await expect(host.callTool("readHighlights", {})).rejects.toThrow();
      await expect(host.callTool("readHighlights", { document: "" })).rejects.toThrow();
      await expect(host.callTool("listDocuments", { limit: 101 })).rejects.toThrow();
      await expect(host.callTool("listDocuments", { limit: 0 })).rejects.toThrow();
      await expect(host.callTool("listDocuments", { extra: true })).rejects.toThrow();
    } finally {
      await host.stop();
    }
  });

  it("reads storage only: no files call is made and storage is unchanged", async () => {
    const storage = seededStorage();
    const before = structuredClone(storage);
    const { host, sent } = startTools(storage);
    try {
      await host.callTool("listDocuments", {});
      await host.callTool("readHighlights", { document: DUNE });
      await host.callTool("readBookmarks", { document: GONE });
      const methods = sent.flatMap((message) => (message.kind === "call" ? [message.method] : []));
      expect(methods).toContain("storage.get");
      expect(methods.filter((method) => method?.startsWith("files."))).toEqual([]);
      expect(storage).toEqual(before);
    } finally {
      await host.stop();
    }
  });
});
