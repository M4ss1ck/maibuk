/**
 * The Reader Frame's protocol client (#941): the messages the Plugin Worker and
 * the reading Frame exchange over `window.maibuk.port`, and the Frame side that
 * sends requests and settles their answers with the handlers `entry.ts`
 * assigns.
 *
 * The wire shapes are the Frame's own copy of `../frame-protocol.ts`. The Frame
 * cannot import the Worker's file (see `entry.ts`), so the shapes stay
 * duplicated and a change lands on both sides at once.
 */

import type {
  Appearance,
  Bookmark,
  Highlight,
  FrameEntry,
  FrameFont,
  FrameFoliate,
  FrameImportState,
  FrameLabels,
  FrameReadingStats,
  FrameReadingStatsMessage,
  FramePdf,
  FrameShelfCommandId,
  FrameShelfLabels,
  FrameShelfState,
  FrameZipEntry,
  ReaderSettings,
  TextSettings,
  ReadingPosition,
  ShelfViewSettings,
} from "./types";

/** Opens the Frame on the Shelf or on one Document. `pdfPort` is transferred alongside the message. */
export interface FrameOpenMessage {
  kind: "open";
  view?: "shelf" | "document";
  entry: FrameEntry | null;
  position: ReadingPosition | null;
  settings: ReaderSettings;
  /** The Document's Bookmarks (#958); null when the Worker could not read them. */
  bookmarks?: Bookmark[] | null;
  /** The Document's Highlights (#959); null when the Worker could not read them. */
  highlights?: Highlight[] | null;
  /** The Document's text settings override (#954); absent or null follows `settings`. */
  textOverride?: TextSettings | null;
  /** The imported fonts the font picker lists (#955). */
  fonts?: FrameFont[];
  size: number;
  labels: FrameLabels;
  shelf?: FrameShelfState;
  shelfLabels?: FrameShelfLabels;
  shelfView?: ShelfViewSettings;
  language: string;
  appearance: Appearance;
  /** The open Document's reading speed (#963), fractions per millisecond, or null. */
  speed?: number | null;
  pdf?: FramePdf;
  pdfPort?: MessagePort;
  foliate?: FrameFoliate;
}

/** Answers one `read`. */
export interface FrameBytesMessage {
  kind: "bytes";
  id: number;
  buffer: ArrayBuffer;
}

/** Refuses one `read`. */
export interface FrameReadErrorMessage {
  kind: "read-error";
  id: number;
  code: string;
}

/** Forwards one reading Command to the mounted Frame. */
export interface FrameCommandMessage {
  kind: "command";
  id: string;
}

/** Tells the Frame the app language changed. */
export interface FrameLanguageMessage {
  kind: "language";
  language: string;
  labels?: FrameLabels;
  shelfLabels?: FrameShelfLabels;
}

/** Tells the Frame Maibuk's appearance changed, so it redraws in it. */
export interface FrameAppearanceMessage {
  kind: "appearance";
  appearance: Appearance;
}

/** Tells the Frame whether the volume keys turn pages on this device (#999). */
export interface FrameVolumeKeysMessage {
  kind: "volume-keys";
  delivered: boolean;
}

/** Lists every entry of the archive the Document is packed in. */
export interface FrameZipListMessage {
  kind: "zip-list";
  id: number;
  entries: FrameZipEntry[];
}

/** Answers one `zip-entry`. */
export interface FrameZipDataMessage {
  kind: "zip-data";
  id: number;
  buffer: ArrayBuffer;
  deflated: boolean;
}

/** Refuses one archive request. */
export interface FrameZipErrorMessage {
  kind: "zip-error";
  id: number;
  code: "corrupt" | "drm" | "missing";
}

/** Replaces the Shelf the Frame draws with its loading, ready, or error state. */
export interface FrameShelfMessage {
  kind: "shelf";
  state: FrameShelfState;
}

/** The localized Remove from Shelf copy for one Document, built from real counts. */
export interface FrameRemoveCountsMessage {
  kind: "remove-counts";
  documentId: string;
  title: string;
  body: string;
  stats: string;
}

/** Answers a Shelf Command; `message` is a localized notice, or omitted when it succeeded. */
export interface FrameShelfResultMessage {
  kind: "shelf-result";
  message?: string;
}

/** The background Import changed: a file was sorted, it finished, or it was dismissed (null). */
export interface FrameImportMessage {
  kind: "import";
  state: FrameImportState | null;
}

/**
 * Asks the Shelf Frame for one Document's own cover (#948); its reads carry
 * `documentId`. `pdfPort` is transferred alongside the message.
 */
export interface FrameCoverJobMessage {
  kind: "cover-job";
  documentId: string;
  format: string;
  size: number;
  foliate?: string;
  pdf?: FramePdf;
  pdfPort?: MessagePort;
}

/** The imported fonts after an import or a removal (#955). */
export interface FrameFontsMessage {
  kind: "fonts";
  fonts: FrameFont[];
  /** The font just imported, which the picker selects. */
  imported?: string;
  /** Set when the picked file was not a font Reader can read. */
  error?: "unreadable";
}

/** Answers one `lookup` (#962): the sanitized definition, null when none was found. */
export interface FrameLookUpResultMessage {
  kind: "lookup-result";
  id: number;
  definition: string | null;
}

/** Answers one `font-read` with the font file's bytes. */
export interface FrameFontDataMessage {
  kind: "font-data";
  id: number;
  buffer: ArrayBuffer;
}

/** Refuses one `font-read`: the font, its file, or its File Grant is gone. */
export interface FrameFontErrorMessage {
  kind: "font-error";
  id: number;
}

export type WorkerToFrameMessage =
  | FrameLookUpResultMessage
  | FrameFontsMessage
  | FrameFontDataMessage
  | FrameFontErrorMessage
  | FrameOpenMessage
  | FrameBytesMessage
  | FrameReadErrorMessage
  | FrameCommandMessage
  | FrameLanguageMessage
  | FrameAppearanceMessage
  | FrameVolumeKeysMessage
  | FrameZipListMessage
  | FrameZipDataMessage
  | FrameZipErrorMessage
  | FrameShelfMessage
  | FrameRemoveCountsMessage
  | FrameShelfResultMessage
  | FrameImportMessage
  | FrameCoverJobMessage
  | { kind: "reading-speed"; documentId: string; speed: number | null }
  | FrameReadingStatsMessage;

/** Runs one Shelf Command; `documentId` names the row it acts on. */
export interface FrameShelfCommandMessage {
  kind: "shelf-command";
  id: FrameShelfCommandId;
  documentId?: string;
}

/** Selects one row in the Shelf grid. */
export interface FrameShelfSelectMessage {
  kind: "shelf-select";
  documentId: string;
}

/** Confirms removal of one Document from the Shelf. */
export interface FrameShelfRemoveMessage {
  kind: "shelf-remove";
  documentId: string;
}

/** The author changed the Shelf's view, sort, filters, or search; the Worker stores it. */
export interface FrameShelfViewMessage {
  kind: "shelf-view";
  settings: ShelfViewSettings;
}

/**
 * Creates, renames, or deletes a Collection, or files a Document in one or
 * takes it out (#946). The Worker stores the change and sends the Shelf again.
 */
export type FrameShelfCollectionMessage =
  | { kind: "shelf-collection"; action: "create"; name: string; documentId?: string }
  | { kind: "shelf-collection"; action: "rename"; collectionId: string; name: string }
  | { kind: "shelf-collection"; action: "delete"; collectionId: string }
  | {
      kind: "shelf-collection";
      action: "file";
      collectionId: string;
      documentId: string;
      member: boolean;
    };

/**
 * Applies a choice for every collision of the finished Import, or remembers
 * the folder Collection option (#949).
 */
export type FrameShelfImportMessage =
  | {
      kind: "shelf-import";
      action: "resolve";
      choices: Record<string, "keep" | "replace" | "skip">;
    }
  | { kind: "shelf-import"; action: "collect"; collect: boolean };

export type FrameToWorkerShelfMessage =
  | FrameShelfCommandMessage
  | FrameShelfSelectMessage
  | FrameShelfRemoveMessage
  | FrameShelfViewMessage
  | FrameShelfCollectionMessage
  | FrameShelfImportMessage;

/** An error that carries the protocol's failure `code`. */
export interface CodedError extends Error {
  code: string;
}

/**
 * The string `code` an error carries, or "" when it carries none. The Worker's
 * refusals, the archive's refusals, and the Frame's own Document failures all
 * read this way, so one check serves every failure path.
 */
export function errorCode(error: unknown): string {
  if (typeof error !== "object" || error === null) return "";
  const carried = (error as { code?: unknown }).code;
  return typeof carried === "string" ? carried : "";
}

/** The error a refused request rejects with. */
function codedError(message: string, code: string): CodedError {
  return Object.assign(new Error(message), { code });
}

/** One in-flight request: the promise's own settle functions. */
interface Pending<T> {
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

/** One archive entry as the Worker stored it. */
export interface FrameZipEntryData {
  buffer: ArrayBuffer;
  deflated: boolean;
}

/** One archive answer: the entry list, or one entry's bytes. */
type FrameZipAnswer = { entries: FrameZipEntry[] } | FrameZipEntryData;

/** The client `entry.ts` composes its wiring over. */
export interface FrameProtocol {
  /** Sends one message to the Worker; nothing is sent once {@link close} ran. */
  post(message: unknown, transfer?: Transferable[]): void;
  /**
   * Reads `length` bytes at `offset`, and none at all at or below zero. A
   * `documentId` reads a cover job's Document instead of the open one (#948).
   */
  requestBytes(offset: number, length: number, documentId?: string): Promise<Uint8Array>;
  /** One imported font's bytes, or null when its file or File Grant is gone (#955). */
  readFont(fontId: string): Promise<ArrayBuffer | null>;
  /** A word's sanitized definition through the host's Word Lookup, null when none (#962). */
  lookUp(word: string, language: string): Promise<string | null>;
  /** Lists the archive the Document (or the cover job's `documentId`) is packed in. */
  requestZipList(documentId?: string): Promise<{ entries: FrameZipEntry[] }>;
  /** Reads one archive entry as the Worker stored it. */
  requestZipEntry(name: string, documentId?: string): Promise<FrameZipEntryData>;
  /** Rejects every byte read still in flight with `reason`. */
  abortReads(reason: string): void;
  /** Rejects every archive request still in flight with `reason`. */
  abortArchive(reason: string): void;
  /** Settles whichever request one port message answers, or calls a handler. */
  receive(data: unknown): void;
  /** Stops posting to the Worker; called when the Frame is cleaned up. */
  close(): void;
  /** Handles `open`; `entry.ts` assigns `handleOpen`. */
  onOpen?: (message: FrameOpenMessage) => void;
  /** Handles `command`; `entry.ts` assigns `runCommand`. */
  onCommand?: (id: string) => void;
  /** Handles `language`; `entry.ts` re-labels its chrome and the Shelf. */
  onLanguage?: (
    language: string,
    labels: FrameLabels | null,
    shelfLabels: FrameShelfLabels | null
  ) => void;
  /** Handles `appearance`; `entry.ts` redraws the app in it. */
  onAppearance?: (appearance: Appearance) => void;
  /** Handles `volume-keys`; the Tap Zone picker shows the volume-key note. */
  onVolumeKeys?: (delivered: boolean) => void;
  /** Handles `shelf`; the Frame redraws the Shelf. */
  onShelf?: (state: FrameShelfState) => void;
  /** Handles `remove-counts`; the Frame opens its removal confirmation. */
  onRemoveCounts?: (message: FrameRemoveCountsMessage) => void;
  /** Handles `shelf-result`; the Frame shows the notice, or clears it. */
  onShelfResult?: (message: string | null) => void;
  /** Handles `import`; the Shelf draws the Import's card and report, or drops them on null (#948). */
  onImport?: (state: FrameImportState | null) => void;
  /** Handles `cover-job`; the Shelf Frame draws that Document's cover (#948). */
  onCoverJob?: (job: FrameCoverJobMessage) => void;
  /** Handles `fonts`; the font picker redraws its imported fonts (#955). */
  onFonts?: (message: FrameFontsMessage) => void;
  /** Handles `reading-speed`; the status bar redraws its time left (#963). */
  onReadingSpeed?: (documentId: string, speed: number | null) => void;
  /** Handles `reading-stats`; the Stats tab and Document stats redraw (#964). */
  onReadingStats?: (stats: FrameReadingStats | null) => void;
}

/** Whether one port message names a message the Frame handles. */
function isWorkerToFrameMessage(data: unknown): data is WorkerToFrameMessage {
  if (typeof data !== "object" || data === null) return false;
  return typeof (data as { kind?: unknown }).kind === "string";
}

/**
 * The protocol client over `port`. One Frame makes one client; it closes over
 * the in-flight reads and archive requests so a settling message finds them,
 * and posts nothing once {@link FrameProtocol.close} ran.
 */
export function createFrameProtocol(port: MessagePort | null | undefined): FrameProtocol {
  const pendingReads = new Map<number, Pending<Uint8Array>>();
  /** The id space is shared by the list and entry requests (see `waitForZip`). */
  const pendingZip = new Map<number, Pending<unknown>>();
  let nextReadId = 1;
  let nextZipId = 1;
  let closed = false;

  function post(message: unknown, transfer?: Transferable[]): void {
    if (closed || !port) return;
    if (transfer === undefined) port.postMessage(message);
    else port.postMessage(message, transfer);
  }

  /** Registers one archive request, narrowing its answer to what that call asked for. */
  function waitForZip<T>(
    id: number,
    resolve: (value: T) => void,
    reject: (error: Error) => void
  ): void {
    pendingZip.set(id, {
      // Each id receives only the answer its own request asked for, so the
      // shared map's value narrows back to `T` at the request that made it.
      resolve: (value) => resolve(value as T),
      reject,
    });
  }

  function settleZip(id: number, value: FrameZipAnswer): void {
    const pending = pendingZip.get(id);
    if (!pending) return;
    pendingZip.delete(id);
    pending.resolve(value);
  }

  function rejectZip(id: number, code: string): void {
    const pending = pendingZip.get(id);
    if (!pending) return;
    pendingZip.delete(id);
    pending.reject(codedError(`Reader could not read this archive (${code})`, code));
  }

  function settleRead(id: number, buffer: ArrayBuffer): void {
    const pending = pendingReads.get(id);
    if (!pending) return;
    pendingReads.delete(id);
    pending.resolve(new Uint8Array(buffer));
  }

  function rejectRead(id: number, code: string): void {
    const pending = pendingReads.get(id);
    if (!pending) return;
    pendingReads.delete(id);
    pending.reject(codedError(`Reader could not read this file (${code})`, code));
  }

  /** The `documentId` field a request carries only when it reads a cover job's Document. */
  function documentField(documentId: string | undefined): { documentId?: string } {
    return documentId === undefined ? {} : { documentId };
  }

  function requestBytes(offset: number, length: number, documentId?: string): Promise<Uint8Array> {
    if (length <= 0) return Promise.resolve(new Uint8Array(0));
    const id = nextReadId++;
    return new Promise((resolve, reject) => {
      pendingReads.set(id, { resolve, reject });
      post({ kind: "read", id, offset, length, ...documentField(documentId) });
    });
  }

  function requestZipList(documentId?: string): Promise<{ entries: FrameZipEntry[] }> {
    const id = nextZipId++;
    return new Promise((resolve, reject) => {
      waitForZip(id, resolve, reject);
      post({ kind: "zip-list", id, ...documentField(documentId) });
    });
  }

  function requestZipEntry(name: string, documentId?: string): Promise<FrameZipEntryData> {
    const id = nextZipId++;
    return new Promise((resolve, reject) => {
      waitForZip(id, resolve, reject);
      post({ kind: "zip-entry", id, name, ...documentField(documentId) });
    });
  }

  function abortReads(reason: string): void {
    for (const pending of pendingReads.values()) {
      pending.reject(new Error(reason));
    }
    pendingReads.clear();
  }

  function abortArchive(reason: string): void {
    for (const pending of pendingZip.values()) {
      pending.reject(new Error(reason));
    }
    pendingZip.clear();
  }

  /* One imported font's bytes per request (#955); null when the font is gone. */
  const pendingFonts = new Map<number, (buffer: ArrayBuffer | null) => void>();
  let nextFontId = 1;
  const pendingLookUps = new Map<number, (definition: string | null) => void>();
  let nextLookUpId = 1;

  function lookUp(word: string, language: string): Promise<string | null> {
    const id = nextLookUpId++;
    return new Promise((resolve) => {
      pendingLookUps.set(id, resolve);
      post({ kind: "lookup", id, word, language });
    });
  }

  function readFont(fontId: string): Promise<ArrayBuffer | null> {
    const id = nextFontId++;
    return new Promise((resolve) => {
      pendingFonts.set(id, resolve);
      post({ kind: "font-read", id, fontId });
    });
  }

  function settleFont(id: number, buffer: ArrayBuffer | null): void {
    const resolve = pendingFonts.get(id);
    if (!resolve) return;
    pendingFonts.delete(id);
    resolve(buffer instanceof ArrayBuffer ? buffer : null);
  }

  function receive(data: unknown): void {
    if (!isWorkerToFrameMessage(data)) return;
    switch (data.kind) {
      case "open":
        void client.onOpen?.(data);
        return;
      case "bytes":
        settleRead(data.id, data.buffer);
        return;
      case "read-error":
        rejectRead(data.id, data.code);
        return;
      case "command":
        client.onCommand?.(data.id);
        return;
      case "language":
        if (typeof data.language === "string") {
          client.onLanguage?.(data.language, data.labels ?? null, data.shelfLabels ?? null);
        }
        return;
      case "appearance":
        if (typeof data.appearance === "object" && data.appearance !== null) {
          client.onAppearance?.(data.appearance);
        }
        return;
      case "volume-keys":
        client.onVolumeKeys?.(data.delivered === true);
        return;
      case "zip-list":
        settleZip(data.id, { entries: data.entries });
        return;
      case "zip-data":
        settleZip(data.id, { buffer: data.buffer, deflated: data.deflated === true });
        return;
      case "zip-error":
        rejectZip(data.id, data.code);
        return;
      case "shelf":
        if (typeof data.state === "object" && data.state !== null) {
          client.onShelf?.(data.state);
        }
        return;
      case "remove-counts":
        client.onRemoveCounts?.(data);
        return;
      case "shelf-result":
        client.onShelfResult?.(typeof data.message === "string" ? data.message : null);
        return;
      case "import":
        client.onImport?.(
          typeof data.state === "object" && data.state !== null ? data.state : null
        );
        return;
      case "cover-job":
        if (typeof data.documentId === "string") client.onCoverJob?.(data);
        return;
      case "fonts":
        if (Array.isArray(data.fonts)) client.onFonts?.(data);
        return;
      case "reading-speed":
        if (typeof data.documentId === "string") {
          client.onReadingSpeed?.(
            data.documentId,
            typeof data.speed === "number" ? data.speed : null
          );
        }
        return;
      case "reading-stats":
        client.onReadingStats?.(readStats(data.stats));
        return;
      case "font-data":
        settleFont(data.id, data.buffer);
        return;
      case "font-error":
        settleFont(data.id, null);
        return;
      case "lookup-result": {
        const resolve = pendingLookUps.get(data.id);
        if (!resolve) return;
        pendingLookUps.delete(data.id);
        resolve(typeof data.definition === "string" ? data.definition : null);
        return;
      }
      default:
        return;
    }
  }

  const client: FrameProtocol = {
    post,
    readFont,
    lookUp,
    requestBytes,
    requestZipList,
    requestZipEntry,
    abortReads,
    abortArchive,
    receive,
    close() {
      closed = true;
    },
  };
  return client;
}

/** Reading Stats as sent, or null when they are not a record (#964). */
function readStats(value: unknown): FrameReadingStats | null {
  if (typeof value !== "object" || value === null) return null;
  const stats = value as Partial<FrameReadingStats>;
  return {
    days: typeof stats.days === "object" && stats.days !== null ? stats.days : {},
    documents:
      typeof stats.documents === "object" && stats.documents !== null ? stats.documents : {},
    sessions: Array.isArray(stats.sessions) ? stats.sessions : [],
  };
}
