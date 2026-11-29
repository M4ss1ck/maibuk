/**
 * The supported entry point for Plugin tests, built-in and third-party.
 * `createTestHost()` runs the real broker and method table over an in-process
 * MessageChannel with in-memory platform adapters: a Plugin test hands the
 * returned port to its own setup and asserts against the host's records, and
 * never imports the broker, a store, or a platform adapter directly.
 * `renderPage()` goes further and draws one of the Plugin's pages through the
 * real host renderer, over a real Remote UI mount, so a test drives the page
 * with the keyboard and asserts what the host drew.
 *
 * The sandbox itself is not simulated here; the browser lanes prove it. The
 * kit proves the host logic around a Plugin (permissions, the method table,
 * the Library adapter, the Remote UI renderer) in the same jsdom the app's
 * other suites use.
 */

import { wiktionaryPageUrl } from "@/lib/dictionary";
import type { RemoteMutationRecord } from "@remote-dom/core";
import { ThreadMessagePort } from "@quilted/threads";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { countWords } from "@/features/metrics/word-count";
import { createPluginBroker } from "@/features/plugins/broker";
import type { PluginAppearance } from "@/features/plugins/appearance";
import {
  collectEndpointAnswer,
  dispatchEndpointRequest,
  endpointUrlFor,
} from "@/features/plugins/endpoint";
import { createMemoryPluginFileSaver, savePluginFile } from "@/features/plugins/file-save";
import {
  createMemoryPluginFileGrantStore,
  deliverPluginFileDrop,
} from "@/features/plugins/file-grants";
import { assertDeclaredCommand, assertToggleButton } from "@/features/plugins/handlers";
import { fragmentToHtml, htmlToPlainText } from "@/features/plugins/library";
import {
  buildFoldedLiteralRegExp,
  buildSearchRegExp,
  findMatchRanges,
  matchFoldedRanges,
  matchRanges,
} from "@/lib/search/expression";
import { normalizeNoteTags } from "@/features/notes/tags";
import { applyPluginLocale } from "@/features/plugins/manifest-validate";
import { pluginFetch } from "@/features/plugins/network";
import { openPluginUiMount, type PluginUiMount } from "@/features/plugins/remote-ui/mount";
import { createPluginRemoteUi } from "@/features/plugins/remote-ui/receiver";
import { PluginRemoteUiSurface } from "@/features/plugins/remote-ui/surface";
import type { PluginUiViolation } from "@/features/plugins/remote-ui/validate";
import type { PluginSecretStore } from "@/features/plugins/secret-store";
import {
  createMemorySystemNotificationAdapter,
  createPluginSystemNotifications,
} from "@/features/plugins/system-notifications";
import {
  PLUGIN_INIT_MESSAGE,
  PluginApiError,
  base64ToBytes,
  bytesToBase64,
  type PluginUiMountKind,
} from "@/plugin-sdk/protocol";
import type {
  EndpointListenerState,
  PluginApiHandlers,
  PluginApiOutput,
  PluginApproval,
  PluginManifest,
  PluginPermissionId,
  PluginRuntime,
  TestCheckpoint,
  TestEndpointAnswer,
  TestEndpointRequest,
  TestEndpointStream,
  TestHost,
  TestHostOptions,
  TestNavigation,
  TestNotification,
  TestPage,
  TestPageNavigation,
  TestPageOptions,
  TestReturn,
} from "@/features/plugins/types";

/** One refused batch, as the kit logs it and fails the page with. */
function describeRefusal(name: string, violation: PluginUiViolation): string {
  return `The host refused a Remote UI batch from ${name} (${violation.code}: ${violation.message})`;
}

/**
 * Runs a render step inside `act()` only where the test enabled the act
 * environment (Testing Library for React does); elsewhere React warns that
 * act is unsupported, so the step runs directly.
 */
function inAct(step: () => void): void {
  if ((globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT) act(step);
  else step();
}

/** `inAct` for an async step: awaits it inside `act()` where the act environment is on. */
async function inActAsync(step: () => Promise<void>): Promise<void> {
  if ((globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT) {
    await act(step);
  } else await step();
}

/**
 * The approval record the Plugin Endpoint dispatcher reads in a test: enabled,
 * holding the grants this host has right now. The pinned hash and the approved
 * files play no part in routing, so they are placeholders.
 */
function endpointApproval(
  manifest: PluginManifest,
  granted: ReadonlySet<PluginPermissionId>
): PluginApproval {
  return {
    pluginId: manifest.id,
    pinnedHash: "h1:test",
    granted: [...granted],
    enabled: true,
    approvedVersion: manifest.version,
    approvedPermissions: {
      required: [...manifest.permissions.required],
      optional: [...manifest.permissions.optional],
    },
    approvedFiles: {},
  };
}

/**
 * The refusal the app's handler gives for a Chapter no row holds, so a test
 * sees the same error the real Library write produces.
 */
function chapterNotFound(chapterId: string): PluginApiError {
  return new PluginApiError({
    code: "invalid-params",
    message: `Chapter ${chapterId} does not exist`,
  });
}

/**
 * The refusal the app's handler gives for a Book no row holds, so a test sees
 * the same error the real Library write produces.
 */
function bookNotFound(bookId: string): PluginApiError {
  return new PluginApiError({
    code: "invalid-params",
    message: `Book ${bookId} does not exist`,
  });
}

/**
 * The refusal the app's handler gives for a Note no row holds, so a test sees
 * the same error the real Library write produces.
 */
function noteNotFound(noteId: string): PluginApiError {
  return new PluginApiError({
    code: "invalid-params",
    message: `Note ${noteId} does not exist`,
  });
}

type TestSearchKind = "book" | "chapter" | "note" | "canvas";

interface TestSearchRowBase {
  id: string;
  title: string;
  updatedAt: number;
  fields: string[];
}

type TestSearchRow =
  | (TestSearchRowBase & { kind: "book"; bookId: null })
  | (TestSearchRowBase & { kind: "chapter"; bookId: string })
  | (TestSearchRowBase & { kind: "note"; bookId: string | null })
  | (TestSearchRowBase & { kind: "canvas"; bookId: string | null });

/**
 * The in-memory `library.search` the MCP Server's `search_library` reads in
 * tests (#642): the same query and switches as Library Search over the rows
 * the other read handlers serve (Book titles and subtitles, Chapter and Note
 * titles and plain-text content, Canvas titles), ranked title match first,
 * then match count, then most recently edited, with a base64 offset cursor.
 * An invalid Regex comes back as the invalid-regex error result, never a
 * throw, like the app's handler. Canvases carry no Book, so a `bookId` filter
 * never returns one.
 */
function searchTestLibrary(
  rows: TestSearchRow[],
  input: {
    query: string;
    matchCase?: boolean;
    wholeWord?: boolean;
    regex?: boolean;
    kinds?: TestSearchKind[];
    bookId?: string;
    limit?: number;
    cursor?: string | null;
  }
): PluginApiOutput<"library.search"> {
  let expression: RegExp;
  const folded = (input.regex ?? false) === false;
  try {
    expression = buildSearchRegExp(input.query, {
      caseSensitive: input.matchCase ?? false,
      wholeWord: input.wholeWord ?? false,
      regex: input.regex ?? false,
    });
  } catch (error) {
    return {
      error: "invalid-regex",
      message: error instanceof Error ? error.message : String(error),
    };
  }

  const kinds =
    input.kinds === undefined
      ? undefined
      : new Set<TestSearchKind>(input.kinds as TestSearchKind[]);
  // A literal query compiles once; the folded side confirms every field. A
  // null folded query (only combining marks) matches exactly, like before.
  const foldedQuery = folded
    ? buildFoldedLiteralRegExp(input.query, {
        caseSensitive: input.matchCase ?? false,
        wholeWord: input.wholeWord ?? false,
      })
    : null;
  const scored = [];
  for (const row of rows) {
    if (kinds !== undefined && !kinds.has(row.kind)) continue;
    if (input.bookId !== undefined) {
      if (row.kind === "canvas") continue;
      const owner = row.kind === "book" ? row.id : row.bookId;
      if (owner !== input.bookId) continue;
    }
    let matchCount = 0;
    let titleMatch = false;
    let snippet: { text: string; from: number; to: number }[] | null = null;
    let firstMatchOffset = 0;
    for (const [index, field] of row.fields.entries()) {
      // The same expression the app confirms with: a literal query folds
      // accents on both sides, a Regex runs against the text as written.
      const ranges = foldedQuery
        ? matchFoldedRanges(foldedQuery, field)
        : folded
          ? findMatchRanges(field, input.query, {
              caseSensitive: input.matchCase ?? false,
              wholeWord: input.wholeWord ?? false,
              regex: false,
            })
          : matchRanges(expression, field);
      if (ranges.length === 0) continue;
      if (index === 0) titleMatch = true;
      matchCount += ranges.length;
      if (snippet === null) {
        snippet = ranges.map((range) => ({ text: field, from: range.start, to: range.end }));
        firstMatchOffset = ranges[0].start;
      }
    }
    if (snippet === null) continue;
    const [first] = snippet;
    const base = {
      title: row.title,
      snippet: {
        text: first.text,
        highlights: snippet.map((entry) => ({ from: entry.from, to: entry.to })),
      },
      firstMatchOffset,
      matchCount,
    };
    const result =
      row.kind === "book"
        ? { kind: row.kind, bookId: row.id, ...base }
        : row.kind === "chapter"
          ? { kind: row.kind, chapterId: row.id, bookId: row.bookId, ...base }
          : row.kind === "note"
            ? { kind: row.kind, noteId: row.id, bookId: row.bookId, ...base }
            : { kind: row.kind, canvasId: row.id, ...base };
    scored.push({ result, titleMatch, matchCount, updatedAt: row.updatedAt, id: row.id });
  }

  scored.sort((a, b) => {
    if (a.titleMatch !== b.titleMatch) return a.titleMatch ? -1 : 1;
    if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount;
    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  let offset = 0;
  if (typeof input.cursor === "string" && input.cursor !== "") {
    try {
      const decoded = atob(input.cursor);
      if (/^\d+$/.test(decoded)) offset = Number(decoded);
    } catch {
      offset = 0;
    }
  }
  const limit = Math.max(1, input.limit ?? 20);
  const page = scored.slice(offset, offset + limit);
  const results = page.map((entry) => entry.result);
  if (offset + page.length < scored.length) {
    return { results, nextCursor: btoa(String(offset + page.length)) };
  }
  return { results };
}

export function createTestHost(options: TestHostOptions): TestHost {
  const channel = new MessageChannel();
  const notifications: TestNotification[] = [];
  const navigations: TestNavigation[] = [];
  const pageNavigations: TestPageNavigation[] = [];
  const returns: TestReturn[] = [];
  const books = [...(options.library?.books ?? [])];
  const chapters = [...(options.library?.chapters ?? [])];
  const notes = [...(options.library?.notes ?? [])];
  const canvases = [...(options.library?.canvases ?? [])];
  // Library writes (#591). The kit keeps the Library a Plugin writes in memory,
  // so a test asserts the state its write produced. Content conversion and the
  // plain-text read are the host's own helpers, so no escaping rule is
  // re-implemented here. A Book starts out changed (it has no Version yet) and
  // is marked changed again by any Chapter content write, like the real
  // Version path sees it; only taken Checkpoints are recorded.
  const checkpoints: TestCheckpoint[] = [];
  const unchangedBooks = new Set<string>();
  const pendingChapterEdits = new Map<string, string>();
  const pendingNoteEdits = new Map<string, string>();
  let nextVersion = 1;
  let nextCreatedChapter = 1;
  let nextCreatedNote = 1;
  const storage = options.storage ?? new Map<string, unknown>();
  const secrets = options.secrets ?? new Map<string, string>();
  const pdfFonts = options.pdfFonts ?? [];
  const lookups: { word: string; language: string }[] = [];
  const lookupPages: string[] = [];
  const testFetch = options.fetch;
  let clipboard = options.clipboard ?? "";
  // The pressed state of each Toggle Button the Plugin set, by its local id.
  const toolbarPressedState = new Map<string, boolean>();
  // The test host's page is always on screen, so every valid claim holds.
  let volumeKeyClaim: { up: string; down: string } | null = null;
  let language = options.language ?? "en";
  // What the appearance rows serve: the host's own state, so a test drives a
  // scheme and E-ink change without a DOM or a ThemeProvider.
  let appearance: PluginAppearance = options.appearance ?? { colorScheme: "light", eink: false };
  let libraryAvailable = true;
  // The place the Plugin's page on screen returns to (#786): a `hideBack` page
  // draws its own Back from this label and asks the host for the return.
  let returnTarget: string | null = null;

  /**
   * Flushes every pending author edit into the in-memory Library, the way the
   * app's pending-edits flush does before a Library write or Checkpoint. Returns
   * the Chapter and Note ids whose stored content moved.
   */
  function flushPendingEdits(): { chapters: Set<string>; notes: Set<string> } {
    const chaptersChanged = new Set<string>();
    for (const [chapterId, html] of pendingChapterEdits) {
      const chapter = chapters.find((entry) => entry.id === chapterId);
      if (!chapter) continue;
      chapter.content = { html, text: htmlToPlainText(html) };
      chapter.updatedAt = Math.max(Date.now(), chapter.updatedAt + 1);
      unchangedBooks.delete(chapter.bookId);
      chaptersChanged.add(chapterId);
    }
    pendingChapterEdits.clear();
    const notesChanged = new Set<string>();
    for (const [noteId, html] of pendingNoteEdits) {
      const note = notes.find((entry) => entry.id === noteId);
      if (!note) continue;
      const text = htmlToPlainText(html);
      note.content = { html, text };
      note.wordCount = countWords(text);
      stampRow(note);
      notesChanged.add(noteId);
    }
    pendingNoteEdits.clear();
    return { chapters: chaptersChanged, notes: notesChanged };
  }

  /** The Book's Chapters in stored order: the sequence a position or a reorder names. */
  function chapterOrder(bookId: string): string[] {
    return chapters
      .filter((chapter) => chapter.bookId === bookId)
      .sort((a, b) => a.order - b.order)
      .map((chapter) => chapter.id);
  }

  /** Moves one row's Last Edited forward, the way the row writer stamps it. */
  function stampRow(row: { updatedAt: number }): void {
    row.updatedAt = Math.max(Date.now(), row.updatedAt + 1);
  }

  /** Writes a Book's new Chapter order the way the row writer does: 0-based. */
  function applyChapterOrder(bookId: string, chapterIds: readonly string[]): void {
    for (const [index, chapterId] of chapterIds.entries()) {
      const chapter = chapters.find((entry) => entry.id === chapterId && entry.bookId === bookId);
      if (chapter === undefined) continue;
      chapter.order = index;
      stampRow(chapter);
    }
    unchangedBooks.delete(bookId);
  }

  /** Moves a Book's Last Edited and marks it changed for the Version path. */
  function touchBook(bookId: string): void {
    const book = books.find((entry) => entry.id === bookId);
    if (book !== undefined) stampRow(book);
    unchangedBooks.delete(bookId);
  }
  // The Plugin Endpoint's listener as this host fakes it: off until the test
  // gives the Plugin an address, then bound on that port.
  let endpointState: EndpointListenerState = { state: "off" };
  const startReason = options.startReason ?? "enable";
  const declared = [
    ...options.manifest.permissions.required,
    ...options.manifest.permissions.optional,
  ] as PluginPermissionId[];
  let granted = new Set<PluginPermissionId>(options.permissions ?? declared);

  // The `network.fetch` header injection reads through the same store seam the
  // app registers, over the test's in-memory `secrets`, scoped to this Plugin.
  const secretStore: PluginSecretStore = {
    set: async (pluginId, name, value) => {
      if (pluginId === options.manifest.id) secrets.set(name, value);
    },
    delete: async (pluginId, name) => {
      if (pluginId === options.manifest.id) secrets.delete(name);
    },
    listNames: async (pluginId) =>
      pluginId === options.manifest.id ? [...secrets.keys()].sort() : [],
    read: async (pluginId, name) =>
      pluginId === options.manifest.id ? (secrets.get(name) ?? null) : null,
    clearPlugin: async (pluginId) => {
      if (pluginId === options.manifest.id) secrets.clear();
    },
    clearAll: async () => {
      secrets.clear();
    },
  };

  // The File Grants (#653) a Plugin test drives: the memory store the app
  // registers, seeded with the test's files for this Plugin. Every `files.*`
  // row below reads and writes it, so a test seeds a file, picks one, and reads
  // the bytes back, never opening a dialog.
  const fileGrants = createMemoryPluginFileGrantStore(
    (options.files ?? []).map((file) => ({ pluginId: options.manifest.id, ...file }))
  );
  // The files the Plugin saved (ADR 0040): the same memory saver and save flow
  // the app wires, so a test asserts the bytes the host received.
  const fileSaver = createMemoryPluginFileSaver();
  // The System Notifications (#869) a Plugin test drives: the memory device the
  // kit exposes as `systemNotifications`, and the app's own service over it, so
  // a test asserts the queue, the rate limit, and the toast fallback without a
  // device.
  const systemNotificationDevice = createMemorySystemNotificationAdapter();
  const systemNotificationService = createPluginSystemNotifications({
    adapter: systemNotificationDevice,
    fallback: (message) => notifications.push({ variant: "info", message }),
  });
  // A click opens the Plugin's first page, as the app's handler does, so a
  // test sees it in `pageNavigations`.
  systemNotificationService.onClick((pluginId) => {
    const firstPage = options.manifest.contributes?.pages?.[0];
    if (pluginId === options.manifest.id && firstPage !== undefined) {
      pageNavigations.push({ pluginId, pageId: firstPage.id });
    }
  });

  const networkHandler: PluginApiHandlers = testFetch
    ? {
        "network.fetch": (params, { pluginId }) =>
          pluginFetch(params, { pluginId, store: secretStore, fetch: testFetch }),
      }
    : {};

  const handlers: PluginApiHandlers = {
    "notifications.show": ({ variant, message }) => {
      notifications.push({ variant, message });
      return null;
    },
    // The System Notification rows (#869), driven through the app's own service
    // over the memory device: a send shows or falls back to a toast, and a
    // cancel is the Plugin's own id scoped by its tag.
    "notifications.system": async (params) =>
      systemNotificationService.send(
        { id: options.manifest.id, name: options.manifest.name },
        params
      ),
    "notifications.cancel": async ({ id }, { pluginId }) =>
      systemNotificationService.cancel(pluginId, id),
    "notifications.systemStatus": async () => systemNotificationService.status(),
    "notifications.requestSystemPermission": async () =>
      systemNotificationService.requestPermission(),
    "library.books.list": () => books,
    "library.books.get": ({ bookId }) => books.find((book) => book.id === bookId) ?? null,
    // The Book field write (#592): a null Genre or Target Word Count clears it,
    // and a call naming no field is refused before anything is touched.
    "library.books.update": ({ bookId, title, authorName, genre, status, targetWordCount }) => {
      const changes = {
        ...(title === undefined ? {} : { title }),
        ...(authorName === undefined ? {} : { authorName }),
        ...(genre === undefined ? {} : { genre }),
        ...(status === undefined ? {} : { status }),
        ...(targetWordCount === undefined ? {} : { targetWordCount }),
      };
      if (Object.keys(changes).length === 0) {
        throw new PluginApiError({
          code: "invalid-params",
          message: "Give at least one Book field to update",
        });
      }
      const book = books.find((entry) => entry.id === bookId);
      if (book === undefined) throw bookNotFound(bookId);
      Object.assign(book, changes);
      touchBook(bookId);
      return null;
    },
    "library.chapters.list": ({ bookId }) =>
      chapters
        .filter((chapter) => chapter.bookId === bookId)
        .sort((a, b) => a.order - b.order)
        .map(({ content: _content, ...summary }) => summary),
    "library.chapters.get": ({ chapterId }) => {
      const chapter = chapters.find((entry) => entry.id === chapterId);
      if (!chapter) return null;
      const { content, ...summary } = chapter;
      return { ...summary, content: content ?? { text: "", html: "" } };
    },
    // The two writes a test of an editing Plugin needs (#591): a Chapter
    // content write keeps the host's conversion, and a Checkpoint records
    // itself only when the Book changed since the last one.
    "library.chapters.updateContent": ({ chapterId, content, expectedUpdatedAt }) => {
      const chapter = chapters.find((entry) => entry.id === chapterId);
      if (!chapter) throw chapterNotFound(chapterId);
      const flushed = flushPendingEdits();
      if (
        expectedUpdatedAt !== undefined &&
        (flushed.chapters.has(chapterId) || chapter.updatedAt !== expectedUpdatedAt)
      ) {
        throw new PluginApiError({
          code: "conflict",
          message: `Chapter ${chapterId} changed since it was read`,
        });
      }
      const html = fragmentToHtml(content);
      chapter.content = { html, text: htmlToPlainText(html) };
      // Strictly increasing, so Last Edited always moves forward even when two
      // writes land in the same millisecond.
      chapter.updatedAt = Math.max(Date.now(), chapter.updatedAt + 1);
      unchangedBooks.delete(chapter.bookId);
      return null;
    },
    // The remaining Chapter writes (#592): create, delete, reorder, and the
    // title/Chapter Type/Chapter Status update, each through the same rules the
    // app's handlers apply, so a test asserts the Library state they produced.
    "library.chapters.create": ({ bookId, title, position, content }) => {
      if (!books.some((entry) => entry.id === bookId)) throw bookNotFound(bookId);
      const before = chapterOrder(bookId);
      if (position !== undefined && (position < 0 || position > before.length)) {
        throw new PluginApiError({
          code: "invalid-params",
          message: `position ${position} is outside 0 to ${before.length} for Book ${bookId}`,
        });
      }
      const html = content === undefined ? undefined : fragmentToHtml(content);
      const chapterId = `chapter-created-${nextCreatedChapter}`;
      nextCreatedChapter += 1;
      const nextOrder =
        chapters
          .filter((chapter) => chapter.bookId === bookId)
          .reduce((max, chapter) => Math.max(max, chapter.order), -1) + 1;
      chapters.push({
        id: chapterId,
        bookId,
        title,
        order: nextOrder,
        parentId: null,
        chapterType: "chapter",
        wordCount: html === undefined ? 0 : countWords(htmlToPlainText(html)),
        status: "draft",
        updatedAt: Date.now(),
        ...(html === undefined ? {} : { content: { html, text: htmlToPlainText(html) } }),
      });
      // The row is appended, then the Book is put in the requested order, the
      // create-then-reorder pair the app uses to insert one.
      const ids = chapterOrder(bookId);
      const from = ids.indexOf(chapterId);
      if (from !== position && position !== undefined) {
        ids.splice(from, 1);
        ids.splice(position, 0, chapterId);
        applyChapterOrder(bookId, ids);
      }
      touchBook(bookId);
      return { chapterId };
    },
    "library.chapters.delete": ({ chapterId }) => {
      const index = chapters.findIndex((entry) => entry.id === chapterId);
      if (index === -1) throw chapterNotFound(chapterId);
      const [removed] = chapters.splice(index, 1);
      pendingChapterEdits.delete(chapterId);
      touchBook(removed.bookId);
      return null;
    },
    "library.chapters.reorder": ({ bookId, chapterIds }) => {
      if (!books.some((entry) => entry.id === bookId)) throw bookNotFound(bookId);
      const stored = chapterOrder(bookId);
      const given = chapterIds;
      const exact =
        given.length === stored.length &&
        new Set(given).size === given.length &&
        stored.every((chapterId) => given.includes(chapterId));
      if (!exact) {
        throw new PluginApiError({
          code: "invalid-params",
          message: `chapterIds must be exactly the ${stored.length} Chapters of Book ${bookId}, in the new order`,
        });
      }
      applyChapterOrder(bookId, given);
      return null;
    },
    "library.chapters.update": ({ chapterId, title, chapterType, status }) => {
      const changes = {
        ...(title === undefined ? {} : { title }),
        ...(chapterType === undefined ? {} : { chapterType }),
        ...(status === undefined ? {} : { status }),
      };
      if (Object.keys(changes).length === 0) {
        throw new PluginApiError({
          code: "invalid-params",
          message: "Give at least one Chapter field to update",
        });
      }
      const chapter = chapters.find((entry) => entry.id === chapterId);
      if (chapter === undefined) throw chapterNotFound(chapterId);
      const titleChanged = title !== undefined && title !== chapter.title;
      Object.assign(chapter, changes);
      stampRow(chapter);
      // A title is Book content, so it moves the Book's Last Edited; every
      // Chapter write marks the Book changed for the Version path.
      if (titleChanged) touchBook(chapter.bookId);
      else unchangedBooks.delete(chapter.bookId);
      return null;
    },
    "library.books.checkpoint": ({ bookId, label }) => {
      // Flush any pending author typing before taking the Checkpoint, like the
      // app's pending-edits flush.
      flushPendingEdits();
      // A test-only failure hook (#591): proves a Plugin refuses its write
      // when no Checkpoint could be taken, without touching any other row.
      if (options.checkpointError !== undefined) {
        throw new PluginApiError({
          code: "internal-error",
          message: options.checkpointError,
        });
      }
      if (!books.some((book) => book.id === bookId)) {
        throw new PluginApiError({
          code: "invalid-params",
          message: `Book ${bookId} does not exist`,
        });
      }
      if (unchangedBooks.has(bookId)) return { versionId: null };
      const versionId = `version-${nextVersion}`;
      nextVersion += 1;
      checkpoints.push({ bookId, label, versionId });
      unchangedBooks.add(bookId);
      return { versionId };
    },
    "library.notes.list": ({ bookId }) =>
      notes
        .filter((note) => bookId === undefined || note.bookId === bookId)
        .map(({ content: _content, ...summary }) => summary),
    "library.notes.get": ({ noteId }) => {
      const note = notes.find((entry) => entry.id === noteId);
      if (!note) return null;
      const { content, ...summary } = note;
      return { ...summary, content: content ?? { text: "", html: "" } };
    },
    // The Note writes (#593): create, update, and delete, each through the same
    // rules the app's handlers apply, so a test asserts the Library state they
    // produced.
    "library.notes.create": ({ title, bookId, content, tags }) => {
      const html = content === undefined ? undefined : fragmentToHtml(content);
      const text = html === undefined ? undefined : htmlToPlainText(html);
      const noteId = `note-created-${nextCreatedNote}`;
      nextCreatedNote += 1;
      // A Book Note writes in its Book's language; an Unfiled one in the app's.
      const noteLanguage =
        bookId == null
          ? language
          : (books.find((entry) => entry.id === bookId)?.language ?? language);
      notes.push({
        id: noteId,
        bookId: bookId ?? null,
        title,
        language: noteLanguage,
        tags: tags === undefined ? [] : normalizeNoteTags(tags),
        wordCount: text === undefined ? 0 : countWords(text),
        updatedAt: Date.now(),
        ...(html === undefined || text === undefined ? {} : { content: { html, text } }),
      });
      return { noteId };
    },
    "library.notes.update": ({ noteId, title, content, tags, bookId, expectedUpdatedAt }) => {
      if (bookId != null && !books.some((entry) => entry.id === bookId)) {
        throw bookNotFound(bookId);
      }
      const note = notes.find((entry) => entry.id === noteId);
      if (!note) throw noteNotFound(noteId);
      const flushed = flushPendingEdits();
      // The guard the app applies: a write computed from a stale read is
      // refused, so a test proves a Plugin never overwrites newer text.
      if (
        expectedUpdatedAt !== undefined &&
        (flushed.notes.has(noteId) || note.updatedAt !== expectedUpdatedAt)
      ) {
        throw new PluginApiError({
          code: "conflict",
          message: `Note ${noteId} changed since it was read`,
        });
      }
      const html = content === undefined ? undefined : fragmentToHtml(content);
      if (title !== undefined) note.title = title;
      if (html !== undefined) {
        const text = htmlToPlainText(html);
        note.content = { html, text };
        note.wordCount = countWords(text);
      }
      if (tags !== undefined) note.tags = normalizeNoteTags(tags);
      // `undefined` keeps the stored Book; null is Unfiled.
      if (bookId !== undefined) note.bookId = bookId;
      stampRow(note);
      return null;
    },
    "library.notes.delete": ({ noteId }) => {
      const index = notes.findIndex((entry) => entry.id === noteId);
      if (index === -1) throw noteNotFound(noteId);
      notes.splice(index, 1);
      pendingNoteEdits.delete(noteId);
      return null;
    },
    "library.canvases.list": ({ bookId }) =>
      bookId === undefined ? canvases : canvases.filter((canvas) => canvas.bookId === bookId),
    "library.canvases.get": ({ canvasId }) =>
      canvases.find((canvas) => canvas.id === canvasId) ?? null,
    "library.search": ({ query, matchCase, wholeWord, regex, kinds, bookId, limit, cursor }) =>
      searchTestLibrary(
        [
          ...books.map((book) => ({
            kind: "book" as const,
            id: book.id,
            bookId: null,
            title: book.title,
            updatedAt: book.updatedAt,
            fields: [book.title, book.subtitle ?? ""],
          })),
          ...chapters.map((chapter) => ({
            kind: "chapter" as const,
            id: chapter.id,
            bookId: chapter.bookId,
            title: chapter.title,
            updatedAt: chapter.updatedAt,
            fields: [chapter.title, chapter.content?.text ?? ""],
          })),
          ...notes.map((note) => ({
            kind: "note" as const,
            id: note.id,
            bookId: note.bookId,
            title: note.title,
            updatedAt: note.updatedAt,
            fields: [note.title, note.content?.text ?? ""],
          })),
          ...canvases.map((canvas) => ({
            kind: "canvas" as const,
            id: canvas.id,
            bookId: canvas.bookId,
            title: canvas.title,
            updatedAt: canvas.updatedAt,
            fields: [canvas.title],
          })),
        ],
        { query, matchCase, wholeWord, regex, kinds, bookId, limit, cursor }
      ),
    "storage.get": ({ key }) => {
      const value = storage.get(key);
      return value === undefined ? null : value;
    },
    "storage.set": ({ key, value }) => {
      storage.set(key, value);
      return null;
    },
    "storage.delete": ({ key }) => {
      storage.delete(key);
      return null;
    },
    "storage.keys": () => [...storage.keys()].sort(),
    // Secret values are kept host-side only: `listNames` is the Plugin's one
    // read, and it returns names, never a value.
    "secrets.set": ({ name, value }) => {
      secrets.set(name, value);
      return null;
    },
    "secrets.delete": ({ name }) => {
      secrets.delete(name);
      return null;
    },
    "secrets.listNames": () => [...secrets.keys()].sort(),
    // Present only when the test supplied a fetch; otherwise the row refuses
    // `not-implemented` exactly like any other unwired row.
    ...networkHandler,
    "clipboard.readText": () => clipboard,
    "clipboard.writeText": ({ text }) => {
      clipboard = text;
      return null;
    },
    // File Grant rows (#653) read and write the memory store seeded above, the
    // same `PluginFileGrantStore` seam the app's handlers use; `files.pick` is a
    // user action here because the kit runs the Plugin's Commands and clicks
    // synthetically (`hasUserActivation` below).
    // `folder` wins over `multiple`, as in the app's handlers.
    "files.pick": ({ extensions, folder, multiple }) =>
      folder
        ? fileGrants.pickFolder(options.manifest.id, extensions)
        : multiple
          ? fileGrants
              .pickMany(options.manifest.id, extensions)
              .then((grants) => (grants === null ? null : { grants }))
          : fileGrants.pick(options.manifest.id, extensions),
    // The bytes arrive as the broker's checked `blob` message; the save flow is
    // the app's own, over the memory saver above (ADR 0040).
    "files.save": async ({ name, mimeType }, { blob }) => ({
      status: await savePluginFile(fileSaver, { name, mimeType, blob }),
    }),
    "files.read": ({ grant, offset, length }) =>
      fileGrants.read(options.manifest.id, grant, offset, length),
    "files.stat": ({ grant }) => fileGrants.stat(options.manifest.id, grant),
    "files.requestAccess": ({ grant }) => fileGrants.requestAccess(options.manifest.id, grant),
    "files.release": async ({ grant }) => {
      await fileGrants.release(options.manifest.id, grant);
      return null;
    },
    "files.list": () => fileGrants.list(options.manifest.id),
    "navigation.openEntity": ({ entity, reveal }) => {
      navigations.push(reveal === undefined ? { entity } : { entity, reveal });
      return null;
    },
    "navigation.openPage": ({ pageId, pluginId }) => {
      pageNavigations.push({ pluginId: pluginId ?? options.manifest.id, pageId });
      return { status: "opened" };
    },
    // A page with no return target answers `none`, as the app's handler does.
    "navigation.return": () => {
      const status = returnTarget === null ? "none" : "returned";
      returns.push({ pluginId: options.manifest.id, status });
      return { status };
    },
    "language.get": () => ({ language }),
    "lookup.word": ({ word, language }) => {
      lookups.push({ word, language });
      return {
        definition: options.definitions?.[word] ?? null,
        url: wiktionaryPageUrl(word, language),
      };
    },
    "lookup.openPage": ({ word, language }) => {
      lookupPages.push(wiktionaryPageUrl(word, language));
      return null;
    },
    "appearance.get": () => appearance,
    // The PDF Fonts the test declared as installed (#751): `fonts.read` gives
    // back the byte array the test seeded, and an id it did not seed is refused
    // the way the app's handler refuses an uninstalled font.
    "fonts.list": () => pdfFonts.map(({ id, family }) => ({ id, family })),
    "fonts.read": ({ id }) => {
      const font = pdfFonts.find((entry) => entry.id === id);
      if (font === undefined) {
        throw new PluginApiError({
          code: "invalid-params",
          message: `PDF Font ${id} is not installed`,
        });
      }
      return font.bytes;
    },
    "endpoint.address": (_params, { pluginId }) => ({
      url: endpointUrlFor(endpointState, pluginId),
    }),
    "permissions.granted": () => ({ permissions: [...granted] }),
    // Refuses what the host refuses (the same rule as the app's handler), then records the state.
    "toolbar.setPressed": ({ button, pressed }) => {
      assertToggleButton(options.manifest, button);
      toolbarPressedState.set(button, pressed);
      return null;
    },
    "keys.claimVolume": ({ up, down }) => {
      assertDeclaredCommand(options.manifest, up);
      assertDeclaredCommand(options.manifest, down);
      volumeKeyClaim = { up, down };
      return { claimed: true };
    },
    "keys.releaseVolume": () => {
      volumeKeyClaim = null;
      return null;
    },
  };

  const broker = createPluginBroker({
    pluginId: options.manifest.id,
    port: channel.port1,
    declared,
    granted: () => granted,
    handlers,
    isLibraryAvailable: () => libraryAvailable,
    // Every call this host serves counts as the author's own click, key press,
    // or Command run unless the test says otherwise, so the rows that need one
    // (`files.pick`, `files.save`, `files.requestAccess`,
    // `notifications.requestSystemPermission`) are accepted rather than refused
    // `user-action-required`; `userActivation: false` plays a Plugin calling on
    // its own.
    hasUserActivation: () => options.userActivation ?? true,
    eventSnapshot: (event) => {
      if (event === "language.changed") return { language };
      if (event === "appearance.changed") return appearance;
      if (event === "endpoint.addressChanged") {
        return { url: endpointUrlFor(endpointState, options.manifest.id) };
      }
      if (event === "permissions.changed") return { permissions: [...granted] };
      if (event === "navigation.returnTargetChanged") return { label: returnTarget };
      return undefined;
    },
  });

  // Deliver the activation's start reason over the Plugin's own port, the way
  // the Worker receives it on the init message in production; the SDK reads it
  // and exposes it as `client.activation` (#445).
  channel.port1.postMessage({ kind: PLUGIN_INIT_MESSAGE.kind, startReason });

  // The Plugin Endpoint's host side routes with a runtime and an approval, as
  // the app does; here both are this host: the manifest behind the broker,
  // always enabled, with whatever `setGranted` holds at that moment.
  const endpointRuntime: PluginRuntime = {
    manifest: options.manifest,
    broker,
    files: [],
    sendFrame: () => {},
    stop: () => {},
  };
  let nextEndpointRequestId = 1;

  /** The dispatcher message for one Endpoint request the test hands the Plugin. */
  function endpointMessage(request: TestEndpointRequest) {
    const tail = request.path.startsWith("/") ? request.path : `/${request.path}`;
    const headers: [string, string][] = Array.isArray(request.headers)
      ? request.headers.map(([name, value]) => [name, value])
      : Object.entries(request.headers ?? {});
    const bytes =
      request.body === undefined
        ? new Uint8Array()
        : typeof request.body === "string"
          ? new TextEncoder().encode(request.body)
          : request.body;
    return {
      requestId: String(nextEndpointRequestId++),
      pluginId: options.manifest.id,
      request: {
        method: request.method ?? "GET",
        path: `/plugin/${options.manifest.id}${tail}`,
        headers,
        body: bytesToBase64(bytes),
      },
    };
  }

  /**
   * Hands the Plugin one request on its Plugin Endpoint through the very
   * dispatcher the app routes with, and resolves with the answer once it is
   * complete: a streamed answer resolves after its `end`, and its chunks are
   * joined into `body`. Without the `serve` grant the dispatcher answers 404
   * and the request never reaches the Plugin.
   */
  function endpoint(request: TestEndpointRequest): Promise<TestEndpointAnswer> {
    return collectEndpointAnswer((sink) =>
      dispatchEndpointRequest(
        {
          runtime: () => endpointRuntime,
          approval: () => endpointApproval(options.manifest, granted),
        },
        endpointMessage(request),
        sink
      )
    ).then((answer) => ({ ...answer, text: () => new TextDecoder().decode(answer.body) }));
  }

  /** Joins streamed pieces into the one body they carry, decoding split characters whole. */
  function joinStreamed(pieces: readonly Uint8Array[]): Uint8Array {
    const joined = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0));
    let offset = 0;
    for (const piece of pieces) {
      joined.set(piece, offset);
      offset += piece.length;
    }
    return joined;
  }

  /**
   * Hands the Plugin one request on its Plugin Endpoint and reads a streamed
   * answer chunk by chunk, without waiting for its `end`: a long-lived stream
   * (a `subscriptions/listen` SSE stream never ends on its own) would hang
   * `endpoint()`. A whole answer ends the stream at its head instead.
   */
  function endpointStream(request: TestEndpointRequest): TestEndpointStream {
    const pieces: Uint8Array[] = [];
    let head: { status: number; headers: [string, string][] } | null = null;
    let ended = false;
    let closed = false;
    let resolveHead!: (head: { status: number; headers: [string, string][] }) => void;
    const headPromise = new Promise<{ status: number; headers: [string, string][] }>((resolve) => {
      resolveHead = resolve;
    });
    interface TextWaiter {
      match: string;
      resolve: (text: string) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
    const waiters = new Set<TextWaiter>();

    function currentText(): string {
      return new TextDecoder().decode(joinStreamed(pieces));
    }

    /** Resolves every waiter the body so far already satisfies. */
    function settleWaiters(): void {
      if (waiters.size === 0) return;
      const text = currentText();
      for (const waiter of [...waiters]) {
        if (text.includes(waiter.match)) {
          waiters.delete(waiter);
          clearTimeout(waiter.timer);
          waiter.resolve(text);
        } else if (ended) {
          waiters.delete(waiter);
          clearTimeout(waiter.timer);
          waiter.reject(
            new Error(`The streamed answer ended without ${JSON.stringify(waiter.match)}`)
          );
        }
      }
    }

    /** Rejects every waiter: the test stopped reading, or the head never came. */
    function failWaiters(error: Error): void {
      for (const waiter of [...waiters]) {
        waiters.delete(waiter);
        clearTimeout(waiter.timer);
        waiter.reject(error);
      }
    }

    dispatchEndpointRequest(
      {
        runtime: () => endpointRuntime,
        approval: () => endpointApproval(options.manifest, granted),
      },
      endpointMessage(request),
      {
        respond(nextStatus, nextHeaders, body, nextStreaming) {
          head = { status: nextStatus, headers: nextHeaders };
          resolveHead(head);
          if (nextStreaming) return;
          if (body !== undefined) pieces.push(base64ToBytes(body));
          ended = true;
          settleWaiters();
        },
        chunk(chunk) {
          // The test hung up: the broker drops the rest of the stream, so the
          // Plugin cannot keep writing into a closed assertion.
          if (closed) return false;
          pieces.push(base64ToBytes(chunk));
          settleWaiters();
          return true;
        },
        end() {
          ended = true;
          settleWaiters();
        },
      }
    );

    return {
      head: headPromise,
      chunks: () => pieces.slice(),
      text: () => currentText(),
      waitForText(match, timeoutMs = 5000) {
        const text = currentText();
        if (text.includes(match)) return Promise.resolve(text);
        if (ended) {
          return Promise.reject(
            new Error(`The streamed answer ended without ${JSON.stringify(match)}`)
          );
        }
        return new Promise<string>((resolve, reject) => {
          const waiter: TextWaiter = {
            match,
            resolve,
            reject,
            timer: setTimeout(() => {}, 0),
          };
          waiter.timer = setTimeout(() => {
            waiters.delete(waiter);
            reject(
              new Error(
                `The streamed answer did not contain ${JSON.stringify(match)} within ${timeoutMs} ms`
              )
            );
          }, timeoutMs);
          waiters.add(waiter);
          // A chunk may have landed between the first check and this line.
          settleWaiters();
        });
      },
      close() {
        if (closed) return;
        closed = true;
        failWaiters(new Error("The streamed answer was closed"));
      },
    };
  }

  /** Every page `renderPage` opened and has not unmounted yet. */
  const openPages = new Set<TestPage>();
  /** The live mount behind each open page, so `stopWorker` can sever it. */
  const openMounts = new Map<TestPage, { mount: PluginUiMount; thread: { close(): void } }>();

  function renderSurface(
    name: string,
    kind: PluginUiMountKind,
    options: TestPageOptions = {}
  ): Promise<TestPage> {
    const violations: PluginUiViolation[] = [];
    // In the app a refused batch stops the Plugin; here it would only freeze the
    // page and leave a test waiting on an update that never comes (#788). So a
    // refusal is logged as it happens and fails this page's unmount, which
    // `stop()` runs too, unless the test said it expects refusals.
    const failsOnRefusal = options.allowViolations !== true;
    const ui = createPluginRemoteUi({
      onViolation: (violation) => {
        violations.push(violation);
        if (failsOnRefusal) console.error(describeRefusal(name, violation));
      },
    });
    const mount = openPluginUiMount(broker, name, kind);
    // The thread listens through `addEventListener`, which a MessagePort only
    // dispatches after `start()`.
    mount.port.start();
    // The host end of the mount: exactly what `usePluginRemoteUi` wires, so the
    // page crosses the same thread the app uses.
    const thread = new ThreadMessagePort(mount.port, {
      exports: {
        mutate: (records: readonly RemoteMutationRecord[]) => ui.connection.mutate(records),
        call: (id: string, method: string, ...args: readonly unknown[]) =>
          ui.connection.call(id, method, ...args),
      },
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    inAct(() => {
      root.render(createElement(PluginRemoteUiSurface, { ui, onError: () => {} }));
    });

    const testPage: TestPage = {
      container,
      violations,
      async unmount() {
        if (!openPages.delete(testPage)) return;
        openMounts.delete(testPage);
        // The thread stays open until the Plugin answers: its React root
        // unmounts on a later task, which would otherwise escape act and can
        // outlive the test environment.
        const settled = mount.unmount();
        await inActAsync(() => settled);
        thread.close();
        inAct(() => {
          root.unmount();
        });
        ui.dispose();
        container.remove();
        if (failsOnRefusal && violations.length > 0) {
          throw new Error(
            violations.map((violation) => describeRefusal(name, violation)).join("\n")
          );
        }
      },
    };
    openPages.add(testPage);

    return mount.mounted.then(
      () => {
        openMounts.set(testPage, { mount, thread });
        return testPage;
      },
      async (error: unknown) => {
        // The mount's own failure is the cause; a refusal it led to must not mask it.
        await testPage.unmount().catch(() => {});
        throw error;
      }
    );
  }

  return {
    port: channel.port2,
    broker,
    manifest: applyPluginLocale(options.manifest, options.locale ?? {}),
    notifications,
    systemNotifications: systemNotificationDevice,
    navigations,
    pageNavigations,
    lookups,
    lookupPages,
    returns,
    locale: options.locale ?? null,
    startReason,
    get language() {
      return language;
    },
    get appearance() {
      return appearance;
    },
    get clipboard() {
      return clipboard;
    },
    get checkpoints() {
      return checkpoints.slice();
    },
    toolbarPressed(button) {
      return toolbarPressedState.get(button) ?? false;
    },
    volumeKeys() {
      return volumeKeyClaim === null ? null : { ...volumeKeyClaim };
    },
    setClipboard(next) {
      clipboard = next;
    },
    files: {
      queueFolderPick(folder) {
        fileGrants.queueFolderPick(options.manifest.id, folder);
      },
      queueFilesPick(files) {
        fileGrants.queueFilesPick(options.manifest.id, files);
      },
      queuePick(file) {
        fileGrants.queuePick(options.manifest.id, file);
      },
      async drop(page, files) {
        const pages = options.manifest.contributes?.pages ?? [];
        if (!pages.some((entry) => entry.id === page)) {
          throw new Error(`The Plugin ${options.manifest.id} contributes no page named "${page}"`);
        }
        return deliverPluginFileDrop(
          { pluginId: options.manifest.id, page, broker, store: fileGrants },
          files.map((file) => ({
            file: new File([file.bytes as BlobPart], file.name, {
              lastModified: file.modified ?? Date.now(),
            }),
            handle: null,
          }))
        );
      },
      setMissing(grant) {
        fileGrants.setMissing(grant);
      },
      grants() {
        return fileGrants.list(options.manifest.id);
      },
      get saves() {
        return fileSaver.saves;
      },
      queueSaveCancel() {
        fileSaver.queueCancel();
      },
    },
    setGranted(permissions) {
      const next = new Set(permissions);
      const unchanged =
        next.size === granted.size && [...next].every((permission) => granted.has(permission));
      granted = next;
      // Losing it ends what the Plugin left pending, like the app's revoke does.
      if (!next.has("system-notifications")) {
        void systemNotificationService.cancelPlugin(options.manifest.id);
      }
      // Like setLanguage: only a real change reaches a subscribed Plugin, so
      // recording the same set again costs no event.
      if (!unchanged) broker.emit("permissions.changed", { permissions: [...granted] });
    },
    setLanguage(next) {
      language = next;
      broker.emit("language.changed", { language });
    },
    setAppearance(next) {
      appearance = next;
      broker.emit("appearance.changed", appearance);
    },
    setReturnTarget(next) {
      const changed = next !== returnTarget;
      returnTarget = next;
      // Like setLanguage: only a real change reaches a subscribed Plugin.
      if (changed) broker.emit("navigation.returnTargetChanged", { label: returnTarget });
    },
    setEndpointAddress(port) {
      const next: EndpointListenerState =
        port === null ? { state: "off" } : { state: "listening", port };
      const before = endpointUrlFor(endpointState, options.manifest.id);
      endpointState = next;
      const after = endpointUrlFor(next, options.manifest.id);
      if (after !== before) broker.emit("endpoint.addressChanged", { url: after });
    },
    setLibraryAvailable(available) {
      libraryAvailable = available;
    },
    setPendingEdit(id, html) {
      // An id the Library serves as a Note records Note typing; anything else is
      // a Chapter id, the only kind the kit recorded before Notes.
      if (!chapters.some((entry) => entry.id === id) && notes.some((entry) => entry.id === id)) {
        pendingNoteEdits.set(id, html);
      } else {
        pendingChapterEdits.set(id, html);
      }
    },
    endpoint,
    endpointStream,
    renderPage(page: string, surfaceOptions?: TestPageOptions) {
      return renderSurface(page, "page", surfaceOptions);
    },
    renderSettingsRow(rowId: string, surfaceOptions?: TestPageOptions) {
      return renderSurface(rowId, "settingsRow", surfaceOptions);
    },
    stopWorker() {
      broker.stop("requested");
      // Sever every mount so no mutation or echo can arrive, but leave the
      // host renderer mounted: a stopped Worker leaves a host tree behind.
      for (const { mount, thread } of openMounts.values()) {
        thread.close();
        mount.port.close();
      }
    },
    async stop() {
      // One at a time: each unmount awaits inside act(), and act() calls must not overlap.
      // Every page is unmounted and the broker stopped even when a page reports
      // a refused batch; the first refusal is rethrown once everything is down.
      let refused: unknown;
      for (const page of [...openPages]) {
        try {
          await page.unmount();
        } catch (error) {
          refused ??= error;
        }
      }
      // Stopping plays the Plugin being disabled or removed, so its pending
      // System Notifications go too.
      await systemNotificationService.cancelPlugin(options.manifest.id);
      broker.stop("requested");
      channel.port1.close();
      channel.port2.close();
      if (refused !== undefined) throw refused;
    },
  };
}
