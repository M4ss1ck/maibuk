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
import { nextPluginFrameId, postPluginFrame } from "@/features/plugins/frame";
import {
  createMemoryPluginFileGrantStore,
  deliverPluginFileDrop,
  pickPluginFiles,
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
import { callPluginTool, describePluginTools, pluginToolDefs } from "@/features/plugins/tools";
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
  TestConnectedPlugin,
  TestEndpointAnswer,
  TestEndpointRequest,
  TestEndpointStream,
  TestFrame,
  TestHost,
  TestHostOptions,
  TestNavigation,
  TestNotification,
  TestPage,
  TestPageNavigation,
  TestPageOptions,
  TestReturn,
} from "@/features/plugins/types";

function describeRefusal(name: string, violation: PluginUiViolation): string {
  return `The host refused a Remote UI batch from ${name} (${violation.code}: ${violation.message})`;
}

function inAct(step: () => void): void {
  if ((globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT) act(step);
  else step();
}

async function inActAsync(step: () => Promise<void>): Promise<void> {
  if ((globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT) {
    await act(step);
  } else await step();
}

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

function chapterNotFound(chapterId: string): PluginApiError {
  return new PluginApiError({
    code: "invalid-params",
    message: `Chapter ${chapterId} does not exist`,
  });
}

function bookNotFound(bookId: string): PluginApiError {
  return new PluginApiError({
    code: "invalid-params",
    message: `Book ${bookId} does not exist`,
  });
}

function noteNotFound(noteId: string): PluginApiError {
  return new PluginApiError({
    code: "invalid-params",
    message: `Note ${noteId} does not exist`,
  });
}

function canvasNotFound(canvasId: string): PluginApiError {
  return new PluginApiError({
    code: "invalid-params",
    message: `Canvas ${canvasId} does not exist`,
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
  const checkpoints: TestCheckpoint[] = [];
  const unchangedBooks = new Set<string>();
  const pendingChapterEdits = new Map<string, string>();
  const pendingNoteEdits = new Map<string, string>();
  let nextVersion = 1;
  let nextCreatedBook = 1;
  let nextCreatedChapter = 1;
  let nextCreatedNote = 1;
  let nextCreatedCanvas = 1;
  let nextCreatedNode = 1;
  const storage = options.storage ?? new Map<string, unknown>();
  const secrets = options.secrets ?? new Map<string, string>();
  const pdfFonts = options.pdfFonts ?? [];
  const lookups: { word: string; language: string }[] = [];
  const lookupPages: string[] = [];
  const testFetch = options.fetch;
  let clipboard = options.clipboard ?? "";
  const toolbarPressedState = new Map<string, boolean>();
  let volumeKeyClaim: { up: string; down: string } | null = null;
  let language = options.language ?? "en";
  let appearance: PluginAppearance = options.appearance ?? { colorScheme: "light", eink: false };
  let libraryAvailable = true;
  let returnTarget: string | null = null;
  let stopped: "worker" | "host" | null = null;
  const openFrames = new Set<TestFrame>();
  let connected: readonly TestConnectedPlugin[] = [];
  const startedPlugins = new Map<string, TestHost>();
  const ownTools = pluginToolDefs(options.manifest);

  function availableTools(): ReturnType<typeof pluginToolDefs> {
    return [...ownTools, ...connected.flatMap(({ manifest }) => pluginToolDefs(manifest))];
  }

  function runTool(call: {
    id: string;
    input: Record<string, unknown>;
  }): Promise<{ text: string }> {
    return callPluginTool(
      availableTools(),
      async ({ pluginId }) => {
        if (pluginId === options.manifest.id) return broker;
        const running = startedPlugins.get(pluginId);
        if (running !== undefined && !running.broker.stopped) return running.broker;
        const plugin = connected.find(({ manifest }) => manifest.id === pluginId);
        if (plugin === undefined) throw new Error("it is not connected");
        const started = await plugin.start();
        startedPlugins.set(pluginId, started);
        return started.broker;
      },
      call
    );
  }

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

  function chapterOrder(bookId: string): string[] {
    return chapters
      .filter((chapter) => chapter.bookId === bookId)
      .sort((a, b) => a.order - b.order)
      .map((chapter) => chapter.id);
  }

  function stampRow(row: { updatedAt: number }): void {
    row.updatedAt = Math.max(Date.now(), row.updatedAt + 1);
  }

  function applyChapterOrder(bookId: string, chapterIds: readonly string[]): void {
    for (const [index, chapterId] of chapterIds.entries()) {
      const chapter = chapters.find((entry) => entry.id === chapterId && entry.bookId === bookId);
      if (chapter === undefined) continue;
      chapter.order = index;
      stampRow(chapter);
    }
    unchangedBooks.delete(bookId);
  }

  function touchBook(bookId: string): void {
    const book = books.find((entry) => entry.id === bookId);
    if (book !== undefined) stampRow(book);
    unchangedBooks.delete(bookId);
  }
  let endpointState: EndpointListenerState = { state: "off" };
  const startReason = options.startReason ?? "enable";
  const declared = [
    ...options.manifest.permissions.required,
    ...options.manifest.permissions.optional,
  ];
  let granted = new Set<PluginPermissionId>(options.permissions ?? declared);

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

  const fileGrants = createMemoryPluginFileGrantStore(
    (options.files ?? []).map((file) => ({ pluginId: options.manifest.id, ...file }))
  );
  const fileSaver = createMemoryPluginFileSaver();
  const now = options.now ?? (() => Date.now());
  const systemNotificationDevice = createMemorySystemNotificationAdapter({
    now,
    wait: options.wait,
  });
  const systemNotificationService = createPluginSystemNotifications({
    adapter: systemNotificationDevice,
    fallback: (message) => notifications.push({ variant: "info", message }),
    clock: { now, wait: options.wait },
  });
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
    "library.books.create": ({ title, authorName, genre, language: bookLanguage }) => {
      const bookId = `book-created-${nextCreatedBook}`;
      nextCreatedBook += 1;
      books.push({
        id: bookId,
        title,
        subtitle: null,
        authorName: authorName ?? "",
        genre: genre ?? null,
        language: bookLanguage ?? language,
        wordCount: 0,
        targetWordCount: null,
        status: "draft",
        updatedAt: Date.now(),
      });
      return { bookId };
    },
    "library.books.importEpub": async () => {
      throw new PluginApiError({
        code: "not-implemented",
        message: "The test host does not run EPUB Import",
      });
    },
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
      chapter.updatedAt = Math.max(Date.now(), chapter.updatedAt + 1);
      unchangedBooks.delete(chapter.bookId);
      return null;
    },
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
      if (titleChanged) touchBook(chapter.bookId);
      else unchangedBooks.delete(chapter.bookId);
      return null;
    },
    "library.books.checkpoint": ({ bookId, label }) => {
      flushPendingEdits();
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
    "library.notes.create": ({ title, bookId, content, tags }) => {
      const html = content === undefined ? undefined : fragmentToHtml(content);
      const text = html === undefined ? undefined : htmlToPlainText(html);
      const noteId = `note-created-${nextCreatedNote}`;
      nextCreatedNote += 1;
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
    "library.canvases.get": ({ canvasId }) => {
      const canvas = canvases.find((entry) => entry.id === canvasId);
      return canvas === undefined ? null : { nodes: [], edges: [], ...canvas };
    },
    "library.canvases.create": ({ title }) => {
      const canvas = {
        id: `canvas-created-${nextCreatedCanvas}`,
        bookId: null,
        title: title ?? "",
        updatedAt: Date.now(),
      };
      nextCreatedCanvas += 1;
      canvases.push(canvas);
      return { id: canvas.id, updatedAt: canvas.updatedAt };
    },
    "library.canvases.update": ({ canvasId, expectedUpdatedAt, title }) => {
      const canvas = canvases.find((entry) => entry.id === canvasId);
      if (canvas === undefined) throw canvasNotFound(canvasId);
      if (canvas.updatedAt !== expectedUpdatedAt) {
        throw new PluginApiError({
          code: "conflict",
          message: `Canvas ${canvasId} changed since it was read`,
        });
      }
      canvas.title = title;
      stampRow(canvas);
      return { id: canvas.id, updatedAt: canvas.updatedAt };
    },
    "library.canvases.delete": ({ canvasId, expectedUpdatedAt }) => {
      const index = canvases.findIndex((entry) => entry.id === canvasId);
      const canvas = canvases[index];
      if (canvas === undefined) throw canvasNotFound(canvasId);
      if (canvas.updatedAt !== expectedUpdatedAt) {
        throw new PluginApiError({
          code: "conflict",
          message: `Canvas ${canvasId} changed since it was read`,
        });
      }
      canvases.splice(index, 1);
      return null;
    },
    "library.canvases.nodes.add": (params) => {
      const canvas = canvases.find((entry) => entry.id === params.canvasId);
      if (canvas === undefined) throw canvasNotFound(params.canvasId);
      if (canvas.updatedAt !== params.expectedUpdatedAt) {
        throw new PluginApiError({
          code: "conflict",
          message: `Canvas ${params.canvasId} changed since it was read`,
        });
      }
      if (params.kind !== "text") {
        throw new PluginApiError({
          code: "invalid-params",
          message: "The test host adds Text Boxes only",
        });
      }
      const text = "text" in params.content ? params.content.text : params.content.html;
      const nodeId = `node-created-${nextCreatedNode}`;
      nextCreatedNode += 1;
      const node = {
        id: nodeId,
        position: params.position,
        locked: false,
        kind: "text" as const,
        text,
        html: `<p>${text}</p>`,
        ...(params.width === undefined ? {} : { width: params.width }),
      };
      canvas.nodes = [...(canvas.nodes ?? []), node];
      stampRow(canvas);
      return { id: nodeId, updatedAt: canvas.updatedAt };
    },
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
    "secrets.set": ({ name, value }) => {
      secrets.set(name, value);
      return null;
    },
    "secrets.delete": ({ name }) => {
      secrets.delete(name);
      return null;
    },
    "secrets.listNames": () => [...secrets.keys()].sort(),
    ...networkHandler,
    "clipboard.readText": () => clipboard,
    "clipboard.writeText": ({ text }) => {
      clipboard = text;
      return null;
    },
    "files.pick": (params) => pickPluginFiles(fileGrants, options.manifest.id, params),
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
    "toolbar.setPressed": ({ button, pressed }) => {
      assertToggleButton(options.manifest, button);
      toolbarPressedState.set(button, pressed);
      return null;
    },
    "keys.claimVolume": ({ up, down }) => {
      assertDeclaredCommand(options.manifest, up);
      assertDeclaredCommand(options.manifest, down);
      volumeKeyClaim = { up, down };
      return { claimed: true, delivered: options.volumeKeysDelivered ?? false };
    },
    "keys.releaseVolume": () => {
      volumeKeyClaim = null;
      return null;
    },
    "tools.list": () => describePluginTools(availableTools()),
    "tools.call": (call) => runTool(call),
  };

  const broker = createPluginBroker({
    pluginId: options.manifest.id,
    port: channel.port1,
    declared,
    granted: () => granted,
    handlers,
    isLibraryAvailable: () => libraryAvailable,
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

  channel.port1.postMessage({ kind: PLUGIN_INIT_MESSAGE.kind, startReason });

  function sendFrame(frameId: string, src: string, port: MessagePort): void {
    if (stopped !== null) return;
    postPluginFrame(channel.port1, frameId, src, port);
  }

  const endpointRuntime: PluginRuntime = {
    manifest: options.manifest,
    broker,
    files: [],
    sendFrame,
    stop: () => {},
  };
  let nextEndpointRequestId = 1;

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

  function joinStreamed(pieces: readonly Uint8Array[]): Uint8Array {
    const joined = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0));
    let offset = 0;
    for (const piece of pieces) {
      joined.set(piece, offset);
      offset += piece.length;
    }
    return joined;
  }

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

  const openPages = new Set<TestPage>();
  const openMounts = new Map<TestPage, { mount: PluginUiMount; thread: { close(): void } }>();

  function renderSurface(
    name: string,
    kind: PluginUiMountKind,
    surfaceOptions: TestPageOptions = {}
  ): Promise<TestPage> {
    const violations: PluginUiViolation[] = [];
    const failsOnRefusal = surfaceOptions.allowViolations !== true;
    const ui = createPluginRemoteUi({
      onViolation: (violation) => {
        violations.push(violation);
        if (failsOnRefusal) console.error(describeRefusal(name, violation));
      },
      pluginId: options.manifest.id,
    });
    const mount = openPluginUiMount(broker, name, kind);
    mount.port.start();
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
        await testPage.unmount().catch(() => {});
        throw error;
      }
    );
  }

  function mountFrame(src: string): TestFrame {
    if (stopped !== null) {
      throw new Error(
        stopped === "host" ? "The test host has stopped" : "The Plugin Worker has stopped"
      );
    }
    const frameChannel = new MessageChannel();
    const messages: unknown[] = [];
    frameChannel.port1.onmessage = (event: MessageEvent) => {
      messages.push(event.data);
    };
    let closed = false;
    const frame: TestFrame = {
      id: nextPluginFrameId(),
      src,
      messages,
      get closed() {
        return closed;
      },
      send(message) {
        if (closed) return;
        frameChannel.port1.postMessage(message);
      },
      close() {
        if (closed) return;
        closed = true;
        openFrames.delete(frame);
        frameChannel.port1.close();
      },
    };
    openFrames.add(frame);
    sendFrame(frame.id, src, frameChannel.port2);
    return frame;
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
      if (!next.has("system-notifications")) {
        void systemNotificationService.cancelPlugin(options.manifest.id);
      }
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
      if (!chapters.some((entry) => entry.id === id) && notes.some((entry) => entry.id === id)) {
        pendingNoteEdits.set(id, html);
      } else {
        pendingChapterEdits.set(id, html);
      }
    },
    connectPlugins(plugins) {
      connected = [...plugins];
      broker.emit("tools.changed", {});
    },
    async callTool(tool, input = {}) {
      return (await runTool({ id: `plugin.${options.manifest.id}.${tool}`, input })).text;
    },
    endpoint,
    endpointStream,
    renderPage(page: string, surfaceOptions?: TestPageOptions) {
      return renderSurface(page, "page", surfaceOptions);
    },
    renderSettingsRow(rowId: string, surfaceOptions?: TestPageOptions) {
      return renderSurface(rowId, "settingsRow", surfaceOptions);
    },
    mountFrame,
    stopWorker() {
      if (stopped === null) stopped = "worker";
      for (const frame of [...openFrames]) frame.close();
      broker.stop("requested");
      for (const { mount, thread } of openMounts.values()) {
        thread.close();
        mount.port.close();
      }
    },
    async stop() {
      stopped = "host";
      for (const frame of [...openFrames]) frame.close();
      let refused: unknown;
      for (const page of [...openPages]) {
        try {
          await page.unmount();
        } catch (error) {
          refused ??= error;
        }
      }
      await systemNotificationService.cancelPlugin(options.manifest.id);
      broker.stop("requested");
      channel.port1.close();
      channel.port2.close();
      if (refused !== undefined) throw refused;
    },
  };
}
