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

export interface FrameOpenMessage {
  kind: "open";
  view?: "shelf" | "document";
  entry: FrameEntry | null;
  position: ReadingPosition | null;
  settings: ReaderSettings;
  bookmarks?: Bookmark[] | null;
  highlights?: Highlight[] | null;
  textOverride?: TextSettings | null;
  fonts?: FrameFont[];
  size: number;
  labels: FrameLabels;
  shelf?: FrameShelfState;
  shelfLabels?: FrameShelfLabels;
  shelfView?: ShelfViewSettings;
  language: string;
  appearance: Appearance;
  speed?: number | null;
  pdf?: FramePdf;
  pdfPort?: MessagePort;
  foliate?: FrameFoliate;
}

export interface FrameBytesMessage {
  kind: "bytes";
  id: number;
  buffer: ArrayBuffer;
}

export interface FrameReadErrorMessage {
  kind: "read-error";
  id: number;
  code: string;
}

export interface FrameCommandMessage {
  kind: "command";
  id: string;
}

export interface FrameLanguageMessage {
  kind: "language";
  language: string;
  labels?: FrameLabels;
  shelfLabels?: FrameShelfLabels;
}

export interface FrameAppearanceMessage {
  kind: "appearance";
  appearance: Appearance;
}

export interface FrameVolumeKeysMessage {
  kind: "volume-keys";
  delivered: boolean;
}

export interface FrameZipListMessage {
  kind: "zip-list";
  id: number;
  entries: FrameZipEntry[];
}

export interface FrameZipDataMessage {
  kind: "zip-data";
  id: number;
  buffer: ArrayBuffer;
  deflated: boolean;
}

export interface FrameZipErrorMessage {
  kind: "zip-error";
  id: number;
  code: "corrupt" | "drm" | "missing";
}

export interface FrameShelfMessage {
  kind: "shelf";
  state: FrameShelfState;
}

export interface FrameRemoveCountsMessage {
  kind: "remove-counts";
  documentId: string;
  title: string;
  body: string;
  stats: string;
}

export interface FrameShelfResultMessage {
  kind: "shelf-result";
  message?: string;
}

export interface FrameImportMessage {
  kind: "import";
  state: FrameImportState | null;
}

export interface FrameCoverJobMessage {
  kind: "cover-job";
  documentId: string;
  format: string;
  size: number;
  foliate?: string;
  pdf?: FramePdf;
  pdfPort?: MessagePort;
}

export interface FrameFontsMessage {
  kind: "fonts";
  fonts: FrameFont[];
  imported?: string;
  error?: "unreadable";
}

export interface FrameLookUpResultMessage {
  kind: "lookup-result";
  id: number;
  definition: string | null;
}

export interface FrameFontDataMessage {
  kind: "font-data";
  id: number;
  buffer: ArrayBuffer;
}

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

export interface FrameShelfCommandMessage {
  kind: "shelf-command";
  id: FrameShelfCommandId;
  documentId?: string;
}

export interface FrameShelfSelectMessage {
  kind: "shelf-select";
  documentId: string;
}

export interface FrameShelfRemoveMessage {
  kind: "shelf-remove";
  documentId: string;
}

export interface FrameShelfViewMessage {
  kind: "shelf-view";
  settings: ShelfViewSettings;
}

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

export interface CodedError extends Error {
  code: string;
}

export function errorCode(error: unknown): string {
  if (typeof error !== "object" || error === null) return "";
  const carried = (error as { code?: unknown }).code;
  return typeof carried === "string" ? carried : "";
}

function codedError(message: string, code: string): CodedError {
  return Object.assign(new Error(message), { code });
}

interface Pending<T> {
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

export interface FrameZipEntryData {
  buffer: ArrayBuffer;
  deflated: boolean;
}

type FrameZipAnswer = { entries: FrameZipEntry[] } | FrameZipEntryData;

export interface FrameProtocol {
  post(message: unknown, transfer?: Transferable[]): void;
  requestBytes(offset: number, length: number, documentId?: string): Promise<Uint8Array>;
  readFont(fontId: string): Promise<ArrayBuffer | null>;
  lookUp(word: string, language: string): Promise<string | null>;
  requestZipList(documentId?: string): Promise<{ entries: FrameZipEntry[] }>;
  requestZipEntry(name: string, documentId?: string): Promise<FrameZipEntryData>;
  abortReads(reason: string): void;
  abortArchive(reason: string): void;
  receive(data: unknown): void;
  close(): void;
  onOpen?: (message: FrameOpenMessage) => void;
  onCommand?: (id: string) => void;
  onLanguage?: (
    language: string,
    labels: FrameLabels | null,
    shelfLabels: FrameShelfLabels | null
  ) => void;
  onAppearance?: (appearance: Appearance) => void;
  onVolumeKeys?: (delivered: boolean) => void;
  onShelf?: (state: FrameShelfState) => void;
  onRemoveCounts?: (message: FrameRemoveCountsMessage) => void;
  onShelfResult?: (message: string | null) => void;
  onImport?: (state: FrameImportState | null) => void;
  onCoverJob?: (job: FrameCoverJobMessage) => void;
  onFonts?: (message: FrameFontsMessage) => void;
  onReadingSpeed?: (documentId: string, speed: number | null) => void;
  onReadingStats?: (stats: FrameReadingStats | null) => void;
}

function isWorkerToFrameMessage(data: unknown): data is WorkerToFrameMessage {
  if (typeof data !== "object" || data === null) return false;
  return typeof (data as { kind?: unknown }).kind === "string";
}

export function createFrameProtocol(port: MessagePort | null | undefined): FrameProtocol {
  const pendingReads = new Map<number, Pending<Uint8Array>>();
  const pendingZip = new Map<number, Pending<unknown>>();
  let nextReadId = 1;
  let nextZipId = 1;
  let closed = false;

  function post(message: unknown, transfer?: Transferable[]): void {
    if (closed || !port) return;
    if (transfer === undefined) port.postMessage(message);
    else port.postMessage(message, transfer);
  }

  function waitForZip<T>(
    id: number,
    resolve: (value: T) => void,
    reject: (error: Error) => void
  ): void {
    pendingZip.set(id, {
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
