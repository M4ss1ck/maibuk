import type { PluginClient, PluginToolHandler } from "@/plugin-sdk";
import type { Bookmark, Highlight } from "./frame-protocol";
import {
  DEFAULT_READER_SETTINGS,
  SHELF_KEY,
  bookmarksKey,
  highlightsKey,
  parseShelf,
  progressSummary,
  sortShelf,
  type ShelfEntry,
} from "./shelf";
import { readBookmarks as parseBookmarks, readHighlights as parseHighlights } from "./session";

const ANSWER_LIMIT = 45_000;
const DEFAULT_LIMIT = 50;
const CURSOR_RESERVE = 64;

interface ListInput {
  cursor?: string;
  limit?: number;
}

interface DocumentInput extends ListInput {
  document: string;
}

interface ListDocumentsInput extends ListInput {
  query?: string;
}

interface PagedBlocks {
  head(shown: number, total: number): string;
  empty: string;
  blocks: string[];
}

function oneLine(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, " ");
}

function indent(text: string): string {
  return text.replace(/\r\n|\r|\n/g, "\n  ");
}

function invalidCursor(tool: string): Error {
  return new Error(`The cursor is not valid; call ${tool} without a cursor to start again.`);
}

function startAt(cursor: string | undefined, total: number, tool: string): number {
  if (cursor === undefined) return 0;
  let decoded: string;
  try {
    decoded = atob(cursor);
  } catch {
    throw invalidCursor(tool);
  }
  if (!/^\d+$/.test(decoded)) throw invalidCursor(tool);
  const offset = Number(decoded);
  if (!Number.isSafeInteger(offset)) throw invalidCursor(tool);
  if (total === 0 ? offset !== 0 : offset >= total) throw invalidCursor(tool);
  return offset;
}

function pagedAnswer(tool: string, input: ListInput, paged: PagedBlocks): string {
  const start = startAt(input.cursor, paged.blocks.length, tool);
  if (paged.blocks.length === 0) return `${paged.head(0, 0)}\n\n${paged.empty}`;
  const limit = input.limit ?? DEFAULT_LIMIT;
  const budget =
    ANSWER_LIMIT - paged.head(paged.blocks.length, paged.blocks.length).length - CURSOR_RESERVE;
  const items: string[] = [];
  let used = 0;
  let index = start;
  while (index < paged.blocks.length && items.length < limit) {
    const block = paged.blocks[index];
    if (items.length > 0 && used + block.length + 2 > budget) break;
    items.push(block);
    used += block.length + 2;
    index++;
  }
  let text = [paged.head(items.length, paged.blocks.length), ...items].join("\n\n");
  if (index < paged.blocks.length) text += `\n\nnext cursor: ${btoa(String(index))}`;
  return text;
}

function documentBlock(entry: ShelfEntry): string {
  const parts = [entry.id, oneLine(entry.title)];
  if (entry.author.trim() !== "") parts.push(oneLine(entry.author));
  parts.push(entry.format);
  const progress = progressSummary(entry.progress);
  if (progress !== null) {
    parts.push(
      progress.kind === "page"
        ? `page ${progress.page} of ${progress.pageCount}`
        : `${progress.percent}%`
    );
  }
  if (entry.state === "missing") parts.push("Missing Document");
  else if (entry.state !== undefined && entry.state !== "ok") parts.push(`state: ${entry.state}`);
  return parts.join(" | ");
}

function highlightBlock(highlight: Highlight): string {
  const lines = [`"${indent(highlight.text)}"`, `color: ${highlight.color}`];
  if (highlight.where !== "") lines.push(`where: ${indent(highlight.where)}`);
  if (highlight.note !== "") lines.push(`note: ${indent(highlight.note)}`);
  return lines.join("\n");
}

function bookmarkBlock(bookmark: Bookmark): string {
  const where =
    bookmark.where !== ""
      ? bookmark.where
      : bookmark.position.kind === "page"
        ? `page ${bookmark.position.page + 1}`
        : "";
  const lines: string[] = [];
  if (where !== "") lines.push(`where: ${indent(where)}`);
  if (bookmark.text !== "") lines.push(`text: ${indent(bookmark.text)}`);
  if (bookmark.createdAt > 0) {
    lines.push(`date: ${new Date(bookmark.createdAt).toISOString().slice(0, 10)}`);
  }
  return lines.join("\n") || "where: not recorded";
}

export function readerTools(
  client: Pick<PluginClient, "storage">
): Record<string, PluginToolHandler> {
  async function shelf(): Promise<ShelfEntry[]> {
    return sortShelf(parseShelf(await client.storage.get({ key: SHELF_KEY })));
  }

  async function documentFor(value: string): Promise<ShelfEntry> {
    const entries = await shelf();
    const exact = entries.find((entry) => entry.id === value);
    if (exact !== undefined) return exact;
    const matches = value.length >= 8 ? entries.filter((entry) => entry.id.startsWith(value)) : [];
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      const candidates = matches.map((entry) => `${entry.id} "${oneLine(entry.title)}"`);
      throw new Error(
        `"${value}" matches ${matches.length} Documents: ${candidates.join("; ")}. Use a longer prefix or a full id.`
      );
    }
    throw new Error(
      `No Document matches "${value}". Call plugin.maibuk-reader.listDocuments to find its id; a prefix needs 8 or more characters.`
    );
  }

  return {
    async listDocuments(input: ListDocumentsInput) {
      const query = input.query?.trim().toLowerCase() ?? "";
      const entries = (await shelf()).filter(
        (entry) =>
          query === "" ||
          entry.title.toLowerCase().includes(query) ||
          entry.author.toLowerCase().includes(query)
      );
      return pagedAnswer("listDocuments", input, {
        head: (shown, total) => `${shown} of ${total} Documents`,
        empty: "No Documents match.",
        blocks: entries.map(documentBlock),
      });
    },

    async readHighlights(input: DocumentInput) {
      const entry = await documentFor(input.document);
      const highlights = parseHighlights(
        await client.storage.get({ key: highlightsKey(entry.id) })
      );
      return pagedAnswer("readHighlights", input, {
        head: (shown, total) => `Highlights in "${oneLine(entry.title)}": ${shown} of ${total}`,
        empty: "This Document has no Highlights.",
        blocks: highlights.map(highlightBlock),
      });
    },

    async readBookmarks(input: DocumentInput) {
      const entry = await documentFor(input.document);
      const bookmarks = parseBookmarks(
        await client.storage.get({ key: bookmarksKey(entry.id) }),
        DEFAULT_READER_SETTINGS
      );
      return pagedAnswer("readBookmarks", input, {
        head: (shown, total) => `Bookmarks in "${oneLine(entry.title)}": ${shown} of ${total}`,
        empty: "This Document has no Bookmarks.",
        blocks: bookmarks.map(bookmarkBlock),
      });
    },
  };
}
