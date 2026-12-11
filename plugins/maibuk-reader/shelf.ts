import { createSha256 } from "./sha256";

export type DocumentFormat = "pdf" | "epub" | "mobi" | "azw3" | "fb2" | "cbz";

export const SUPPORTED_EXTENSIONS: readonly string[] = [
  "pdf",
  "epub",
  "mobi",
  "azw3",
  "azw",
  "fb2",
  "cbz",
];

export const FINGERPRINT_WINDOW = 64 * 1024;

export type DocumentState = "ok" | "missing" | "needs-permission" | "unreadable";

export interface ShelfProgress {
  page?: number;
  pageCount?: number;
  fraction?: number;
}

export type ShelfLayout = "grid" | "list" | "compact";

export type ShelfCoverSize = "small" | "medium" | "large";

export type ShelfSort = "recent" | "title" | "author" | "progress" | "added";

export type ShelfStatus = "new" | "reading" | "finished";

export interface ShelfViewSettings {
  layout: ShelfLayout;
  coverSize: ShelfCoverSize;
  sort: ShelfSort;
  descending: boolean;
  formats: string[];
  statuses: ShelfStatus[];
  search: string;
  collection: string | null;
}

export interface ShelfEntry {
  id: string;
  grant: string;
  fingerprint: string;
  title: string;
  author: string;
  format: DocumentFormat;
  coverDataUrl?: string;
  coverPending?: true;
  lastReadAt: number;
  addedAt: number;
  finishedAt?: number;
  openedAt?: number;
  progress: ShelfProgress | null;
  state?: DocumentState;
  reason?: string;
}

export function formatFromName(name: string): DocumentFormat | null {
  const dot = name.lastIndexOf(".");
  if (dot === -1 || dot === name.length - 1) return null;
  const extension = name.slice(dot + 1).toLowerCase();
  switch (extension) {
    case "pdf":
      return "pdf";
    case "epub":
      return "epub";
    case "mobi":
      return "mobi";
    case "azw3":
    case "azw":
      return "azw3";
    case "fb2":
      return "fb2";
    case "cbz":
      return "cbz";
    default:
      return null;
  }
}

export function titleFromName(name: string): string {
  const slash = Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\"));
  const base = slash === -1 ? name : name.slice(slash + 1);
  const dot = base.lastIndexOf(".");
  const title = dot > 0 ? base.slice(0, dot) : base;
  return title === "" ? name : title;
}

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  if (bytes.length < prefix.length) return false;
  return prefix.every((value, index) => bytes[index] === value);
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return "";
  let text = "";
  for (let index = offset; index < offset + length; index++) {
    text += String.fromCharCode(bytes[index]);
  }
  return text;
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46];
const ZIP_MAGICS = [
  [0x50, 0x4b, 0x03, 0x04],
  [0x50, 0x4b, 0x05, 0x06],
  [0x50, 0x4b, 0x07, 0x08],
];

export function sniffFormat(firstBytes: Uint8Array, name: string): DocumentFormat | null {
  if (startsWith(firstBytes, PDF_MAGIC)) return "pdf";
  if (ZIP_MAGICS.some((magic) => startsWith(firstBytes, magic))) {
    const named = formatFromName(name);
    return named === "epub" || named === "cbz" ? named : null;
  }
  if (ascii(firstBytes, 60, 8) === "BOOKMOBI") {
    const named = formatFromName(name);
    return named === "mobi" || named === "azw3" ? named : "mobi";
  }
  const text = new TextDecoder("utf-8", { fatal: false })
    .decode(firstBytes)
    .replace(/^\uFEFF/, "")
    .trimStart();
  if (text.startsWith("<?xml") || text.startsWith("<FictionBook")) return "fb2";
  return formatFromName(name);
}

export async function fingerprint(
  size: number,
  head: Uint8Array,
  tail: Uint8Array
): Promise<string> {
  const hash = createSha256();
  for (const bytes of [head, tail]) {
    for (let offset = 0; offset < bytes.length; offset += FINGERPRINT_SLICE) {
      hash.update(bytes.subarray(offset, offset + FINGERPRINT_SLICE));
      await yieldToEventLoop();
    }
  }
  return `${size}:${hash.digestHex()}`;
}

const FINGERPRINT_SLICE = 8 * 1024;

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function sortShelf(shelf: readonly ShelfEntry[]): ShelfEntry[] {
  return [...shelf].sort((left, right) => right.lastReadAt - left.lastReadAt);
}

export function upsertByFingerprint(shelf: readonly ShelfEntry[], entry: ShelfEntry): ShelfEntry[] {
  const index = shelf.findIndex((candidate) => candidate.fingerprint === entry.fingerprint);
  if (index === -1) return sortShelf([...shelf, entry]);
  const next = [...shelf];
  const existing = next[index];
  next[index] = {
    ...existing,
    grant: entry.grant,
    state: entry.state ?? "ok",
    ...(entry.state === undefined || entry.state === "ok" ? { reason: undefined } : {}),
  };
  return sortShelf(next);
}

export function sizeFromFingerprint(fingerprint: string): number {
  const prefix = fingerprint.split(":", 1)[0];
  const size = Number.parseInt(prefix, 10);
  return Number.isFinite(size) && size >= 0 ? size : 0;
}

export function updateEntry(
  shelf: readonly ShelfEntry[],
  id: string,
  change: (entry: ShelfEntry) => ShelfEntry | null
): ShelfEntry[] | null {
  const index = shelf.findIndex((candidate) => candidate.id === id);
  const updated = index === -1 ? null : change(shelf[index]);
  if (updated === null) return null;
  const next = [...shelf];
  next[index] = updated;
  return next;
}

export function removeEntry(shelf: readonly ShelfEntry[], id: string): ShelfEntry[] {
  return shelf.filter((entry) => entry.id !== id);
}

export function markState(
  shelf: readonly ShelfEntry[],
  id: string,
  state: DocumentState,
  reason?: string
): ShelfEntry[] {
  return shelf.map((entry) => {
    if (entry.id !== id) return entry;
    if (state === "ok") {
      const cleared = { ...entry, state };
      delete cleared.reason;
      return cleared;
    }
    return reason === undefined ? { ...entry, state } : { ...entry, state, reason };
  });
}

export type ReattachResult =
  | { ok: true; shelf: ShelfEntry[]; entry: ShelfEntry }
  | { ok: false; reason: "not-found" | "fingerprint-mismatch" };

export function reattach(
  shelf: readonly ShelfEntry[],
  missingId: string,
  pickedFingerprint: string,
  grant: string
): ReattachResult {
  const index = shelf.findIndex((entry) => entry.id === missingId);
  if (index === -1) return { ok: false, reason: "not-found" };
  if (shelf[index].fingerprint !== pickedFingerprint) {
    return { ok: false, reason: "fingerprint-mismatch" };
  }
  const located: ShelfEntry = {
    ...shelf[index],
    grant,
    state: "ok",
    reason: undefined,
  };
  const next = [...shelf];
  next[index] = located;
  return { ok: true, shelf: next, entry: located };
}

export const SHELF_KEY = "shelf";

export function positionKey(id: string): string {
  return `position:${id}`;
}

export function bookmarksKey(id: string): string {
  return `bookmarks:${id}`;
}

export function highlightsKey(id: string): string {
  return `highlights:${id}`;
}

export const CURRENT_DOCUMENT_KEY = "currentDocument";

export const SETTINGS_KEY = "settings";

export function textOverrideKey(id: string): string {
  return `text:${id}`;
}

export type TextAlignment = "publisher" | "left" | "justify";

export type ParagraphSpacing = "publisher" | "none" | "spaced";

export interface TextSettings {
  fontSize: number;
  lineHeight: number;
  margins: number;
  alignment: TextAlignment;
  hyphenation: boolean;
  paragraphSpacing: ParagraphSpacing;
  publisherStyles: boolean;
  font: ReaderFont;
  customStyle: string;
}

export const BUNDLED_FONTS = [
  "literata",
  "atkinson-hyperlegible",
  "opendyslexic",
  "jetbrains-mono",
] as const;

export type ReaderFont =
  | "publisher"
  | (typeof BUNDLED_FONTS)[number]
  | "system-serif"
  | "system-sans"
  | `user:${string}`;

export function toReaderFont(value: unknown): ReaderFont {
  if (typeof value !== "string") return "publisher";
  if (/^user:[A-Za-z0-9_-]{1,64}$/.test(value)) return value as ReaderFont;
  const known: readonly string[] = ["publisher", ...BUNDLED_FONTS, "system-serif", "system-sans"];
  return known.includes(value) ? (value as ReaderFont) : "publisher";
}

export const FONTS_KEY = "fonts";

export interface ImportedFont {
  id: string;
  name: string;
  fileName: string;
  size: number;
  grant: string;
}

export function parseImportedFonts(value: unknown): ImportedFont[] {
  if (!Array.isArray(value)) return [];
  const fonts: ImportedFont[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const { id, name, fileName, size, grant } = item;
    if (
      typeof id !== "string" ||
      toReaderFont(`user:${id}`) === "publisher" ||
      typeof name !== "string" ||
      typeof fileName !== "string" ||
      typeof grant !== "string" ||
      typeof size !== "number" ||
      !Number.isFinite(size)
    )
      continue;
    fonts.push({ id, name, fileName, size, grant });
  }
  return fonts;
}

export const TEXT_SETTING_KEYS: readonly (keyof TextSettings)[] = [
  "fontSize",
  "lineHeight",
  "margins",
  "alignment",
  "hyphenation",
  "paragraphSpacing",
  "publisherStyles",
  "font",
  "customStyle",
];

export const CUSTOM_STYLE_MAX = 100_000;

export interface ReaderSettings extends TextSettings {
  lineWidth: "narrow" | "medium" | "wide";
  pdfFit: "width" | "page";
  pdfLayout: "single" | "continuous";
  statusBar: boolean;
  tapZones: "sides" | "updown" | "right" | "left" | "off";
  readingTheme: "light" | "sepia" | "dark" | "black";
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  fontSize: 100,
  lineHeight: 1.6,
  margins: 24,
  alignment: "publisher",
  hyphenation: true,
  paragraphSpacing: "publisher",
  publisherStyles: true,
  font: "publisher",
  customStyle: "",
  lineWidth: "medium",
  pdfFit: "width",
  pdfLayout: "single",
  statusBar: true,
  tapZones: "sides",
  readingTheme: "light",
};

export const FONT_SIZE_MIN = 60;
export const FONT_SIZE_MAX = 200;
export const FONT_SIZE_STEP = 10;
export const LINE_HEIGHT_MIN = 1.2;
export const LINE_HEIGHT_MAX = 2.2;
export const MARGINS_MIN = 8;
export const MARGINS_MAX = 64;
export const MARGINS_STEP = 4;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function stepped(value: unknown, min: number, max: number, step: number, fallback: number): number {
  const raw = typeof value === "number" ? value : Number(value);
  const numeric = typeof value === "boolean" || !Number.isFinite(raw) ? fallback : raw;
  const snapped = Math.round(numeric / step) * step;
  return Math.round(Math.min(max, Math.max(min, snapped)) * 1000) / 1000;
}

export function clampTextSettings(value: unknown): TextSettings {
  const record = isRecord(value) ? value : {};
  const d = DEFAULT_READER_SETTINGS;
  return {
    fontSize: stepped(record.fontSize, FONT_SIZE_MIN, FONT_SIZE_MAX, FONT_SIZE_STEP, d.fontSize),
    lineHeight: stepped(record.lineHeight, LINE_HEIGHT_MIN, LINE_HEIGHT_MAX, 0.1, d.lineHeight),
    margins: stepped(record.margins, MARGINS_MIN, MARGINS_MAX, MARGINS_STEP, d.margins),
    alignment: oneOf(record.alignment, ["publisher", "left", "justify"], d.alignment),
    hyphenation: record.hyphenation !== false,
    paragraphSpacing: oneOf(
      record.paragraphSpacing,
      ["publisher", "none", "spaced"],
      d.paragraphSpacing
    ),
    publisherStyles: record.publisherStyles !== false,
    font: toReaderFont(record.font),
    customStyle:
      typeof record.customStyle === "string" ? record.customStyle.slice(0, CUSTOM_STYLE_MAX) : "",
  };
}

export function parseTextOverride(value: unknown): TextSettings | null {
  return isRecord(value) ? clampTextSettings(value) : null;
}

export function effectiveSettings(
  settings: ReaderSettings,
  override: TextSettings | null
): ReaderSettings {
  return override ? { ...settings, ...override } : settings;
}

export function clampSettings(value: unknown): ReaderSettings {
  const record = isRecord(value) ? value : {};
  return {
    ...clampTextSettings(record),
    lineWidth: oneOf(record.lineWidth, ["narrow", "medium", "wide"], "medium"),
    pdfFit: oneOf(record.pdfFit, ["width", "page"], "width"),
    pdfLayout: oneOf(record.pdfLayout, ["single", "continuous"], "single"),
    statusBar: record.statusBar !== false,
    tapZones: oneOf(record.tapZones, ["sides", "updown", "right", "left", "off"], "sides"),
    readingTheme: oneOf(record.readingTheme, ["light", "sepia", "dark", "black"], "light"),
  };
}

export function parseShelf(value: unknown): ShelfEntry[] {
  if (!Array.isArray(value)) return [];
  const shelf: ShelfEntry[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const { id, grant, fingerprint: print, title, format } = item;
    if (
      typeof id !== "string" ||
      typeof grant !== "string" ||
      typeof print !== "string" ||
      typeof title !== "string" ||
      typeof format !== "string" ||
      formatFromName(`x.${format}`) === null
    ) {
      continue;
    }
    const progress = isRecord(item.progress) ? parseProgress(item.progress) : null;
    const lastReadAt =
      typeof item.lastReadAt === "number" && Number.isFinite(item.lastReadAt) ? item.lastReadAt : 0;
    shelf.push({
      id,
      grant,
      fingerprint: print,
      title,
      author: typeof item.author === "string" ? item.author : "",
      format: formatFromName(`x.${format}`) as DocumentFormat,
      ...(typeof item.coverDataUrl === "string" ? { coverDataUrl: item.coverDataUrl } : {}),
      ...(item.coverPending === true ? { coverPending: true as const } : {}),
      lastReadAt,
      addedAt:
        typeof item.addedAt === "number" && Number.isFinite(item.addedAt)
          ? item.addedAt
          : lastReadAt,
      ...(typeof item.openedAt === "number" && Number.isFinite(item.openedAt)
        ? { openedAt: item.openedAt }
        : {}),
      ...(typeof item.finishedAt === "number" && Number.isFinite(item.finishedAt)
        ? { finishedAt: item.finishedAt }
        : {}),
      progress,
      state: oneOf(
        item.state,
        ["ok", "missing", "needs-permission", "unreadable"],
        "ok" as DocumentState
      ) as DocumentState,
      ...(typeof item.reason === "string" ? { reason: item.reason } : {}),
    });
  }
  return shelf;
}

function parseProgress(value: Record<string, unknown>): ShelfProgress | null {
  const progress: ShelfProgress = {};
  if (typeof value.page === "number" && Number.isFinite(value.page)) progress.page = value.page;
  if (typeof value.pageCount === "number" && Number.isFinite(value.pageCount)) {
    progress.pageCount = value.pageCount;
  }
  if (typeof value.fraction === "number" && Number.isFinite(value.fraction)) {
    progress.fraction = value.fraction;
  }
  return Object.keys(progress).length === 0 ? null : progress;
}

export type ProgressSummary =
  | { kind: "page"; page: number; pageCount: number }
  | { kind: "percent"; percent: number };

export function progressSummary(progress: ShelfProgress | null): ProgressSummary | null {
  if (progress === null) return null;
  if (
    typeof progress.page === "number" &&
    typeof progress.pageCount === "number" &&
    progress.pageCount > 0
  ) {
    return { kind: "page", page: progress.page, pageCount: progress.pageCount };
  }
  if (typeof progress.fraction === "number" && Number.isFinite(progress.fraction)) {
    return { kind: "percent", percent: Math.round(progress.fraction * 100) };
  }
  return null;
}

export const FINISHED_THRESHOLD = 0.99;

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function progressFraction(progress: ShelfProgress | null): number {
  if (progress === null) return 0;
  const { page, pageCount, fraction } = progress;
  if (typeof page === "number" && typeof pageCount === "number" && pageCount > 0) {
    return clampUnit(page / pageCount);
  }
  if (typeof fraction === "number" && Number.isFinite(fraction)) return clampUnit(fraction);
  return 0;
}

export function shelfStatus(entry: Pick<ShelfEntry, "progress" | "openedAt">): ShelfStatus {
  if (entry.progress === null) return entry.openedAt === undefined ? "new" : "reading";
  return progressFraction(entry.progress) >= FINISHED_THRESHOLD ? "finished" : "reading";
}

export function withProgress(entry: ShelfEntry, progress: ShelfProgress, now: number): ShelfEntry {
  const next: ShelfEntry = { ...entry, progress, lastReadAt: now };
  if (entry.finishedAt === undefined && shelfStatus(next) === "finished") {
    next.finishedAt = now;
  }
  return next;
}

export const SHELF_VIEW_KEY = "shelfView";

export const IMPORT_COLLECT_KEY = "importCollect";

export interface Collection {
  id: string;
  name: string;
  documentIds: string[];
}

export const COLLECTIONS_KEY = "collections";

export const COLLECTION_NAME_LIMIT = 100;

export function collectionName(value: string): string {
  return Array.from(value.trim()).slice(0, COLLECTION_NAME_LIMIT).join("").trim();
}

export function sameCollectionName(a: string, b: string): boolean {
  return collectionName(a).toLocaleLowerCase() === collectionName(b).toLocaleLowerCase();
}

export function parseCollections(value: unknown): Collection[] {
  if (!Array.isArray(value)) return [];
  const collections: Collection[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!isRecord(item)) continue;
    const { id, name, documentIds } = item;
    if (typeof id !== "string" || id === "" || seen.has(id)) continue;
    if (typeof name !== "string") continue;
    const cleaned = collectionName(name);
    if (cleaned === "") continue;
    seen.add(id);
    const ids = Array.isArray(documentIds) ? documentIds : [];
    collections.push({
      id,
      name: cleaned,
      documentIds: [
        ...new Set(
          ids.filter((documentId): documentId is string => typeof documentId === "string")
        ),
      ],
    });
  }
  return collections;
}

export function defaultDescending(sort: ShelfSort): boolean {
  return sort !== "title" && sort !== "author";
}

export const DEFAULT_SHELF_VIEW: ShelfViewSettings = {
  layout: "grid",
  coverSize: "medium",
  sort: "recent",
  descending: true,
  formats: [],
  statuses: [],
  search: "",
  collection: null,
};

const SHELF_SEARCH_LIMIT = 200;

const SHELF_COLLECTION_LIMIT = 200;

const SHELF_FORMAT_ORDER: readonly DocumentFormat[] = ["pdf", "epub", "mobi", "azw3", "fb2", "cbz"];

const SHELF_STATUS_ORDER: readonly ShelfStatus[] = ["new", "reading", "finished"];

export function clampShelfView(value: unknown): ShelfViewSettings {
  if (!isRecord(value)) return { ...DEFAULT_SHELF_VIEW, formats: [], statuses: [] };
  const sort = oneOf<ShelfSort>(
    value.sort,
    ["recent", "title", "author", "progress", "added"],
    DEFAULT_SHELF_VIEW.sort
  );
  const storedFormats: unknown[] = Array.isArray(value.formats) ? value.formats : [];
  const storedStatuses: unknown[] = Array.isArray(value.statuses) ? value.statuses : [];
  return {
    layout: oneOf(value.layout, ["grid", "list", "compact"], DEFAULT_SHELF_VIEW.layout),
    coverSize: oneOf(value.coverSize, ["small", "medium", "large"], DEFAULT_SHELF_VIEW.coverSize),
    sort,
    descending: typeof value.descending === "boolean" ? value.descending : defaultDescending(sort),
    formats: SHELF_FORMAT_ORDER.filter((format) => storedFormats.includes(format)),
    statuses: SHELF_STATUS_ORDER.filter((status) => storedStatuses.includes(status)),
    search:
      typeof value.search === "string"
        ? Array.from(value.search).slice(0, SHELF_SEARCH_LIMIT).join("")
        : "",
    collection:
      typeof value.collection === "string" &&
      Array.from(value.collection).length >= 1 &&
      Array.from(value.collection).length <= SHELF_COLLECTION_LIMIT
        ? value.collection
        : null,
  };
}
