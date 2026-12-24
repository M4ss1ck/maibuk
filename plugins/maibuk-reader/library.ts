import { FILE_READ_MAX_BYTES, type PluginClient } from "@/plugin-sdk";
import {
  COLLECTIONS_KEY,
  CURRENT_DOCUMENT_KEY,
  FINGERPRINT_WINDOW,
  SETTINGS_KEY,
  SHELF_KEY,
  SHELF_VIEW_KEY,
  SUPPORTED_EXTENSIONS,
  bookmarksKey,
  clampSettings,
  clampShelfView,
  collectionName,
  fingerprint,
  formatFromName,
  highlightsKey,
  markState,
  parseCollections,
  parseShelf,
  positionKey,
  parseTextOverride,
  textOverrideKey,
  clampTextSettings,
  type TextSettings,
  reattach,
  removeEntry,
  sameCollectionName,
  sniffFormat,
  sortShelf,
  titleFromName,
  upsertByFingerprint,
  type Collection,
  type DocumentFormat,
  type DocumentState,
  type ReaderSettings,
  type ShelfEntry,
  type ShelfViewSettings,
} from "./shelf";

export type ReaderClient = Pick<PluginClient, "files" | "storage">;

export type LocateAgainResult =
  | { ok: true; entry: ShelfEntry }
  | { ok: false; reason: "cancelled" | "not-found" | "fingerprint-mismatch" };

export interface RemovalCounts {
  bookmarks: number;
  highlights: number;
  notes: number;
}

export class CollectionError extends Error {
  constructor(readonly code: "empty-name" | "duplicate-name") {
    super(code);
    this.name = "CollectionError";
  }
}

function errorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

const THROTTLE_RETRY_MS = 250;
const THROTTLE_ATTEMPTS = 40;

export async function whenAllowed<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await call();
    } catch (error) {
      if (errorCode(error) !== "rate-limited" || attempt === THROTTLE_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, THROTTLE_RETRY_MS));
    }
  }
}

async function storedArray(client: ReaderClient, key: string): Promise<unknown[]> {
  try {
    const value = await client.storage.get({ key });
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function hasNote(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const note = (value as { note?: unknown }).note;
  return typeof note === "string" && note !== "";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function deleteDocumentData(client: ReaderClient, id: string): Promise<void> {
  const failures: unknown[] = [];
  for (const key of [positionKey(id), bookmarksKey(id), highlightsKey(id), textOverrideKey(id)]) {
    try {
      await client.storage.delete({ key });
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw failures[0];
}

export interface ShelvedFile {
  grant: string;
  name: string;
  size: number;
}

export async function releaseGrant(
  client: Pick<ReaderClient, "files">,
  grant: string
): Promise<void> {
  try {
    await whenAllowed(() => client.files.release({ grant }));
  } catch (error) {
    if (errorCode(error) !== "file-missing") throw error;
  }
}

export function newDocumentId(): string {
  const random = globalThis.crypto?.randomUUID;
  if (typeof random === "function") return random.call(globalThis.crypto);
  return `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function newCollectionId(): string {
  const random = globalThis.crypto?.randomUUID;
  if (typeof random === "function") return random.call(globalThis.crypto);
  return `col-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function setMember(
  collections: Collection[],
  id: string,
  documentId: string,
  member: boolean
): Collection[] {
  const target = collections.find((collection) => collection.id === id);
  if (target === undefined || target.documentIds.includes(documentId) === member) {
    return collections;
  }
  return collections.map((collection) =>
    collection.id !== id
      ? collection
      : {
          ...collection,
          documentIds: member
            ? [...collection.documentIds, documentId]
            : collection.documentIds.filter((candidate) => candidate !== documentId),
        }
  );
}

export async function readGrantRange(
  client: Pick<ReaderClient, "files">,
  grant: string,
  offset: number,
  length: number
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < length) {
    const take = Math.min(length - total, FILE_READ_MAX_BYTES);
    const bytes = new Uint8Array(
      await client.files.read({ grant, offset: offset + total, length: take })
    );
    if (bytes.byteLength === 0) break;
    chunks.push(bytes);
    total += bytes.byteLength;
    if (bytes.byteLength < take) break;
  }
  if (chunks.length === 1) return chunks[0];
  const joined = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    joined.set(chunk, at);
    at += chunk.byteLength;
  }
  return joined;
}

export async function fingerprintBytes(
  client: ReaderClient,
  grant: string,
  size: number
): Promise<{ head: Uint8Array; print: string }> {
  if (size === 0) {
    const empty = new Uint8Array(0);
    return { head: empty, print: await fingerprint(0, empty, empty) };
  }
  const window = Math.min(FINGERPRINT_WINDOW, size);
  const head = new Uint8Array(await client.files.read({ grant, offset: 0, length: window }));
  const tailOffset = Math.max(0, size - FINGERPRINT_WINDOW);
  const tail = new Uint8Array(
    await client.files.read({ grant, offset: tailOffset, length: window })
  );
  return { head, print: await fingerprint(size, head, tail) };
}

export interface ShelfChange<T> {
  shelf: ShelfEntry[] | null;
  value: T;
}

export interface ShelfUpdate<T> {
  shelf: ShelfEntry[];
  value: T;
}

export interface ShelfService {
  loadShelf(): Promise<ShelfEntry[]>;
  updateShelf(change: (shelf: ShelfEntry[]) => ShelfEntry[] | null): Promise<ShelfEntry[]>;
  updateShelf<T>(change: (shelf: ShelfEntry[]) => ShelfChange<T>): Promise<ShelfUpdate<T>>;
  loadSettings(): Promise<ReaderSettings>;
  saveSettings(settings: ReaderSettings): Promise<void>;
  loadTextOverride(id: string): Promise<TextSettings | null>;
  saveTextOverride(id: string, override: TextSettings | null): Promise<void>;
  loadShelfView(): Promise<ShelfViewSettings>;
  saveShelfView(settings: ShelfViewSettings): Promise<void>;
  openFileFlow(): Promise<ShelfEntry | null>;
  shelveGrant(picked: ShelvedFile): Promise<ShelfEntry>;
  refreshStates(): Promise<ShelfEntry[]>;
  removalCounts(id: string): Promise<RemovalCounts>;
  removeFromShelf(id: string): Promise<ShelfEntry[]>;
  locateAgain(id: string): Promise<LocateAgainResult>;
  reopen(id: string): Promise<boolean>;
  rememberCurrent(id: string): Promise<void>;
  loadCurrent(): Promise<ShelfEntry | null>;
  loadCollections(): Promise<Collection[]>;
  createCollection(name: string, documentId?: string): Promise<Collection[]>;
  renameCollection(id: string, name: string): Promise<Collection[]>;
  deleteCollection(id: string): Promise<Collection[]>;
  setInCollection(id: string, documentId: string, member: boolean): Promise<Collection[]>;
  fileInCollection(name: string, documentIds: readonly string[]): Promise<Collection[]>;
  replaceDocument(oldId: string, entry: ShelfEntry): Promise<boolean>;
}

export function createShelfService(client: ReaderClient): ShelfService {
  async function writeCollections(collections: Collection[]): Promise<Collection[]> {
    await client.storage.set({ key: COLLECTIONS_KEY, value: collections });
    return collections;
  }

  let shelfQueue: Promise<unknown> = Promise.resolve();
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = shelfQueue.then(task, task);
    shelfQueue = run.catch(() => undefined);
    return run;
  }

  const library: ShelfService = {
    async loadShelf(): Promise<ShelfEntry[]> {
      return sortShelf(parseShelf(await client.storage.get({ key: SHELF_KEY })));
    },

    async rememberCurrent(id): Promise<void> {
      try {
        await client.storage.set({ key: CURRENT_DOCUMENT_KEY, value: id });
      } catch {}
      try {
        await library.updateShelf((shelf) => {
          const entry = shelf.find((candidate) => candidate.id === id);
          if (entry === undefined || entry.openedAt !== undefined) return null;
          const now = Date.now();
          return shelf.map((candidate) =>
            candidate.id === id ? { ...candidate, openedAt: now, lastReadAt: now } : candidate
          );
        });
      } catch {}
    },

    async loadCurrent(): Promise<ShelfEntry | null> {
      try {
        const id = await client.storage.get({ key: CURRENT_DOCUMENT_KEY });
        if (typeof id !== "string") return null;
        return (await library.loadShelf()).find((entry) => entry.id === id) ?? null;
      } catch {
        return null;
      }
    },

    async loadCollections(): Promise<Collection[]> {
      return parseCollections(await client.storage.get({ key: COLLECTIONS_KEY }));
    },

    async createCollection(name, documentId): Promise<Collection[]> {
      const cleaned = collectionName(name);
      if (cleaned === "") throw new CollectionError("empty-name");
      const collections = await library.loadCollections();
      let filed: string | null = null;
      if (documentId !== undefined) {
        const shelf = await library.loadShelf();
        if (shelf.some((entry) => entry.id === documentId)) filed = documentId;
      }
      const existing = collections.find((collection) =>
        sameCollectionName(collection.name, cleaned)
      );
      if (existing === undefined) {
        return writeCollections([
          ...collections,
          { id: newCollectionId(), name: cleaned, documentIds: filed === null ? [] : [filed] },
        ]);
      }
      return writeCollections(
        filed === null ? collections : setMember(collections, existing.id, filed, true)
      );
    },

    async renameCollection(id, name): Promise<Collection[]> {
      const cleaned = collectionName(name);
      if (cleaned === "") throw new CollectionError("empty-name");
      const collections = await library.loadCollections();
      if (!collections.some((collection) => collection.id === id)) return collections;
      if (
        collections.some(
          (collection) => collection.id !== id && sameCollectionName(collection.name, cleaned)
        )
      ) {
        throw new CollectionError("duplicate-name");
      }
      return writeCollections(
        collections.map((collection) =>
          collection.id === id ? { ...collection, name: cleaned } : collection
        )
      );
    },

    async deleteCollection(id): Promise<Collection[]> {
      const collections = await library.loadCollections();
      if (!collections.some((collection) => collection.id === id)) return collections;
      return writeCollections(collections.filter((collection) => collection.id !== id));
    },

    async setInCollection(id, documentId, member): Promise<Collection[]> {
      const collections = await library.loadCollections();
      if (member) {
        const shelf = await library.loadShelf();
        if (!shelf.some((entry) => entry.id === documentId)) return collections;
      }
      const next = setMember(collections, id, documentId, member);
      return next === collections ? collections : writeCollections(next);
    },

    async fileInCollection(name, documentIds): Promise<Collection[]> {
      const cleaned = collectionName(name);
      const collections = await library.loadCollections();
      if (cleaned === "") return collections;
      const onShelf = new Set((await library.loadShelf()).map((entry) => entry.id));
      const ids = documentIds.filter((documentId) => onShelf.has(documentId));
      if (ids.length === 0) return collections;
      const existing = collections.find((collection) =>
        sameCollectionName(collection.name, cleaned)
      );
      if (existing === undefined) {
        return writeCollections([
          ...collections,
          { id: newCollectionId(), name: cleaned, documentIds: [...new Set(ids)] },
        ]);
      }
      const merged = [...new Set([...existing.documentIds, ...ids])];
      if (merged.length === existing.documentIds.length) return collections;
      return writeCollections(
        collections.map((collection) =>
          collection.id === existing.id ? { ...collection, documentIds: merged } : collection
        )
      );
    },

    async replaceDocument(oldId, entry): Promise<boolean> {
      const { value: old } = await library.updateShelf((shelf) => {
        const value = shelf.find((candidate) => candidate.id === oldId);
        return { shelf: value === undefined ? null : [...removeEntry(shelf, oldId), entry], value };
      });
      if (old === undefined) return false;
      const collections = await library.loadCollections().catch(() => []);
      if (collections.some((collection) => collection.documentIds.includes(oldId))) {
        await writeCollections(
          collections.map((collection) => ({
            ...collection,
            documentIds: [
              ...new Set(
                collection.documentIds.map((documentId) =>
                  documentId === oldId ? entry.id : documentId
                )
              ),
            ],
          }))
        ).catch(() => undefined);
      }
      try {
        await deleteDocumentData(client, oldId);
      } finally {
        if (old.grant !== entry.grant) await releaseGrant(client, old.grant);
      }
      return true;
    },

    updateShelf<T>(
      change: (shelf: ShelfEntry[]) => ShelfEntry[] | null | ShelfChange<T>
    ): Promise<ShelfEntry[] & ShelfUpdate<T>> {
      return exclusive(async () => {
        const shelf = sortShelf(parseShelf(await client.storage.get({ key: SHELF_KEY })));
        const result = change(shelf);
        const carries = result !== null && !Array.isArray(result);
        const next = carries ? result.shelf : result;
        let stored = shelf;
        if (next !== null && next !== shelf) {
          stored = sortShelf(next);
          await client.storage.set({ key: SHELF_KEY, value: stored });
        }
        return (carries ? { shelf: stored, value: result.value } : stored) as ShelfEntry[] &
          ShelfUpdate<T>;
      });
    },

    async loadSettings(): Promise<ReaderSettings> {
      try {
        return clampSettings(await client.storage.get({ key: SETTINGS_KEY }));
      } catch {
        return clampSettings(null);
      }
    },

    async saveSettings(settings): Promise<void> {
      await client.storage.set({ key: SETTINGS_KEY, value: clampSettings(settings) });
    },

    async loadTextOverride(id): Promise<TextSettings | null> {
      try {
        return parseTextOverride(await client.storage.get({ key: textOverrideKey(id) }));
      } catch {
        return null;
      }
    },

    async saveTextOverride(id, override): Promise<void> {
      const key = textOverrideKey(id);
      if (override === null) await client.storage.delete({ key });
      else await client.storage.set({ key, value: clampTextSettings(override) });
    },

    async loadShelfView(): Promise<ShelfViewSettings> {
      try {
        return clampShelfView(await client.storage.get({ key: SHELF_VIEW_KEY }));
      } catch {
        return clampShelfView(null);
      }
    },

    async saveShelfView(settings): Promise<void> {
      await client.storage.set({ key: SHELF_VIEW_KEY, value: clampShelfView(settings) });
    },

    async openFileFlow(): Promise<ShelfEntry | null> {
      const picked = await client.files.pick({ extensions: [...SUPPORTED_EXTENSIONS] });
      if (picked === null) return null;
      return library.shelveGrant(picked);
    },

    async shelveGrant(picked): Promise<ShelfEntry> {
      let head: Uint8Array;
      let print: string;
      try {
        ({ head, print } = await fingerprintBytes(client, picked.grant, picked.size));
      } catch {
        await releaseGrant(client, picked.grant);
        throw new Error(`Reader cannot read ${picked.name}`);
      }
      const format: DocumentFormat | null =
        sniffFormat(head, picked.name) ?? formatFromName(picked.name);
      if (format === null) {
        await releaseGrant(client, picked.grant);
        throw new Error(`Reader cannot open ${picked.name}`);
      }
      const now = Date.now();
      const entry: ShelfEntry = {
        id: newDocumentId(),
        grant: picked.grant,
        fingerprint: print,
        title: titleFromName(picked.name),
        author: "",
        format,
        lastReadAt: now,
        addedAt: now,
        progress: null,
        state: "ok",
      };
      const { shelf: next, value: existing } = await library.updateShelf((shelf) => ({
        shelf: upsertByFingerprint(shelf, entry),
        value: shelf.find((candidate) => candidate.fingerprint === print),
      }));
      if (existing !== undefined && existing.grant !== picked.grant) {
        await releaseGrant(client, existing.grant);
      }
      return next.find((candidate) => candidate.fingerprint === print) ?? entry;
    },

    async refreshStates(): Promise<ShelfEntry[]> {
      const shelf = await library.loadShelf();
      const states = new Map<string, { grant: string; state: DocumentState; reason?: string }>();
      for (const entry of shelf) {
        try {
          await client.files.stat({ grant: entry.grant });
          states.set(entry.id, { grant: entry.grant, state: "ok" });
        } catch (error) {
          const code = errorCode(error);
          const state: DocumentState =
            code === "file-missing"
              ? "missing"
              : code === "file-needs-permission"
                ? "needs-permission"
                : "unreadable";
          states.set(entry.id, { grant: entry.grant, state, reason: errorMessage(error) });
        }
      }
      return library.updateShelf((current) => {
        let next = current;
        for (const entry of current) {
          const found = states.get(entry.id);
          if (found === undefined || found.grant !== entry.grant) continue;
          next = markState(next, entry.id, found.state, found.reason);
        }
        return next;
      });
    },

    async removalCounts(id): Promise<RemovalCounts> {
      const bookmarks = await storedArray(client, bookmarksKey(id));
      const highlights = await storedArray(client, highlightsKey(id));
      return {
        bookmarks: bookmarks.length,
        highlights: highlights.length,
        notes: highlights.filter(hasNote).length,
      };
    },

    async removeFromShelf(id): Promise<ShelfEntry[]> {
      const shelf = await library.loadShelf();
      const entry = shelf.find((candidate) => candidate.id === id);
      await deleteDocumentData(client, id);
      const next = await library.updateShelf((current) => removeEntry(current, id));
      if (entry !== undefined) await releaseGrant(client, entry.grant);
      try {
        const collections = await library.loadCollections();
        if (collections.some((collection) => collection.documentIds.includes(id))) {
          await writeCollections(
            collections.map((collection) => ({
              ...collection,
              documentIds: collection.documentIds.filter((documentId) => documentId !== id),
            }))
          );
        }
      } catch {}
      return next;
    },

    async locateAgain(id): Promise<LocateAgainResult> {
      const picked = await client.files.pick({ extensions: [...SUPPORTED_EXTENSIONS] });
      if (picked === null) return { ok: false, reason: "cancelled" };
      const { print } = await fingerprintBytes(client, picked.grant, picked.size);
      const {
        shelf,
        value: { missing: missingEntry, result },
      } = await library.updateShelf((current) => {
        const result = reattach(current, id, print, picked.grant);
        return {
          shelf: result.ok ? result.shelf : null,
          value: { missing: current.find((candidate) => candidate.id === id), result },
        };
      });
      if (!result.ok) {
        if (!shelf.some((candidate) => candidate.grant === picked.grant)) {
          await releaseGrant(client, picked.grant);
        }
        return { ok: false, reason: result.reason };
      }
      if (missingEntry !== undefined && missingEntry.grant !== picked.grant) {
        await releaseGrant(client, missingEntry.grant);
      }
      return { ok: true, entry: result.entry };
    },

    async reopen(id): Promise<boolean> {
      const shelf = await library.loadShelf();
      const entry = shelf.find((candidate) => candidate.id === id);
      if (entry === undefined) return false;
      let allowed = false;
      try {
        allowed = await client.files.requestAccess({ grant: entry.grant });
      } catch {
        return false;
      }
      if (!allowed) return false;
      await library.updateShelf((current) => markState(current, id, "ok"));
      return true;
    },
  };
  return library;
}
