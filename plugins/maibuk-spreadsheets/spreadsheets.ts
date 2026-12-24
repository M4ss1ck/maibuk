export const DATA_VERSION = 1;

export const INDEX_KEY = "index";

export const ENGINE_VERSION = "0.9.1";

export const MAX_NAME_LENGTH = 120;

export const CHUNK_BYTES = 1_500_000;

export function documentKey(id: string): string {
  return `doc:${id}`;
}

function chunkKey(id: string, rev: number, index: number): string {
  return `${documentKey(id)}:${rev}:${index}`;
}

export interface SpreadsheetIndexEntry {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface SpreadsheetContent {
  bytes: Uint8Array;
  charts: unknown[];
}

export interface Spreadsheet {
  id: string;
  title: string;
  bytes: Uint8Array | null;
  charts: unknown[];
}

export type LoadResult =
  { status: "ok"; doc: Spreadsheet } | { status: "missing" } | { status: "damaged" };

export interface SpreadsheetStorage {
  get(input: { key: string }): Promise<unknown>;
  set(input: { key: string; value: unknown }): Promise<null>;
  delete(input: { key: string }): Promise<null>;
  keys(): Promise<string[]>;
}

export interface SpreadsheetStore {
  list(): Promise<SpreadsheetIndexEntry[]>;
  create(title: string): Promise<SpreadsheetIndexEntry>;
  load(id: string): Promise<LoadResult>;
  save(id: string, content: SpreadsheetContent): Promise<void>;
  rename(id: string, title: string): Promise<SpreadsheetIndexEntry>;
  duplicate(id: string, title: string): Promise<SpreadsheetIndexEntry>;
  remove(id: string): Promise<void>;
}

interface EngineRecord {
  version: string;
  rev: number;
  chunks: number;
}

interface Envelope {
  id: string;
  title: string;
  charts: unknown[];
  ext: Record<string, unknown> & { ironcalc: EngineRecord | null };
  createdAt: number;
  updatedAt: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): boolean {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function isEnvelope(value: unknown, id: string): value is Envelope {
  if (!isRecord(value) || value.id !== id || typeof value.title !== "string") return false;
  if (!Array.isArray(value.charts) || !isRecord(value.ext)) return false;
  if (typeof value.createdAt !== "number" || typeof value.updatedAt !== "number") return false;
  const engine = value.ext.ironcalc;
  return engine === null || (isRecord(engine) && isCount(engine.rev) && isCount(engine.chunks));
}

function isIndexEntry(value: unknown): value is SpreadsheetIndexEntry {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.createdAt === "number" &&
    typeof value.updatedAt === "number"
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(chunks: readonly string[]): Uint8Array {
  const decoded = chunks.map((chunk) => atob(chunk));
  const bytes = new Uint8Array(decoded.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of decoded) {
    for (let i = 0; i < part.length; i++) bytes[at++] = part.charCodeAt(i);
  }
  return bytes;
}

function cleanName(name: string): string {
  const trimmed = name.trim().slice(0, MAX_NAME_LENGTH);
  if (trimmed === "") throw new Error("empty-name");
  return trimmed;
}

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createSpreadsheetStore(
  storage: SpreadsheetStorage,
  options: { now?: () => number; newId?: () => string; chunkBytes?: number } = {}
): SpreadsheetStore {
  const now = options.now ?? Date.now;
  const newId = options.newId ?? randomId;
  const chunkBytes = options.chunkBytes ?? CHUNK_BYTES;
  let queue: Promise<unknown> = Promise.resolve();

  function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  }

  async function readIndex(): Promise<SpreadsheetIndexEntry[]> {
    const value = await storage.get({ key: INDEX_KEY });
    if (value === null || value === undefined) return [];
    if (!Array.isArray(value)) throw new Error("damaged");
    return value.filter(isIndexEntry);
  }

  async function putIndexEntry(envelope: Envelope): Promise<SpreadsheetIndexEntry> {
    const index = await readIndex();
    const previous = index.find((row) => row.id === envelope.id);
    const { id, title, createdAt, updatedAt } = envelope;
    const entry = { ...previous, id, title, createdAt, updatedAt };
    await storage.set({
      key: INDEX_KEY,
      value: [...index.filter((row) => row.id !== id), entry],
    });
    return entry;
  }

  async function read(
    id: string
  ): Promise<
    | { status: "ok"; envelope: Envelope; chunks: string[]; bytes: Uint8Array | null }
    | { status: "missing" }
    | { status: "damaged" }
  > {
    const envelope = await storage.get({ key: documentKey(id) });
    if (envelope === null || envelope === undefined) return { status: "missing" };
    if (!isEnvelope(envelope, id)) return { status: "damaged" };
    const engine = envelope.ext.ironcalc;
    if (engine === null) return { status: "ok", envelope, chunks: [], bytes: null };
    const chunks: string[] = [];
    for (let i = 0; i < engine.chunks; i++) {
      const chunk = await storage.get({ key: chunkKey(id, engine.rev, i) });
      if (typeof chunk !== "string") return { status: "damaged" };
      chunks.push(chunk);
    }
    try {
      return { status: "ok", envelope, chunks, bytes: fromBase64(chunks) };
    } catch {
      return { status: "damaged" };
    }
  }

  async function readSound(id: string) {
    const result = await read(id);
    if (result.status === "missing") throw new Error("not-found");
    if (result.status === "damaged") throw new Error("damaged");
    return result;
  }

  async function deleteChunks(id: string, keep: ReadonlySet<string>): Promise<void> {
    const prefix = `${documentKey(id)}:`;
    for (const key of await storage.keys()) {
      if (key.startsWith(prefix) && !keep.has(key)) await storage.delete({ key });
    }
  }

  return {
    list() {
      return serial(async () => (await readIndex()).sort((a, b) => b.updatedAt - a.updatedAt));
    },

    create(title) {
      return serial(async () => {
        const at = now();
        const envelope: Envelope = {
          id: newId(),
          title: cleanName(title),
          charts: [],
          ext: { ironcalc: null },
          createdAt: at,
          updatedAt: at,
        };
        await readIndex();
        await storage.set({ key: documentKey(envelope.id), value: envelope });
        return putIndexEntry(envelope);
      });
    },

    load(id) {
      return serial(async (): Promise<LoadResult> => {
        const result = await read(id);
        if (result.status !== "ok") return { status: result.status };
        const { title, charts } = result.envelope;
        return { status: "ok", doc: { id, title, charts, bytes: result.bytes } };
      });
    },

    save(id, content) {
      return serial(async () => {
        const { envelope } = await readSound(id);
        const previous = envelope.ext.ironcalc;
        const rev = (previous?.rev ?? 0) + 1;
        const written = new Set<string>();
        for (let at = 0; at < content.bytes.length; at += chunkBytes) {
          const key = chunkKey(id, rev, written.size);
          await storage.set({ key, value: toBase64(content.bytes.subarray(at, at + chunkBytes)) });
          written.add(key);
        }
        const next: Envelope = {
          ...envelope,
          charts: content.charts,
          ext: {
            ...envelope.ext,
            ironcalc: { ...previous, version: ENGINE_VERSION, rev, chunks: written.size },
          },
          updatedAt: now(),
        };
        await storage.set({ key: documentKey(id), value: next });
        await deleteChunks(id, written).catch(() => {});
        await putIndexEntry(next);
      });
    },

    rename(id, title) {
      return serial(async () => {
        const name = cleanName(title);
        const envelope = await storage.get({ key: documentKey(id) });
        if (!isEnvelope(envelope, id)) throw new Error("damaged");
        const next: Envelope = { ...envelope, title: name, updatedAt: now() };
        await storage.set({ key: documentKey(id), value: next });
        return putIndexEntry(next);
      });
    },

    duplicate(id, title) {
      return serial(async () => {
        const name = cleanName(title);
        const { envelope, chunks } = await readSound(id);
        const at = now();
        const copyId = newId();
        const engine = envelope.ext.ironcalc;
        const copy: Envelope = {
          ...envelope,
          id: copyId,
          title: name,
          ext: { ...envelope.ext, ironcalc: engine === null ? null : { ...engine, rev: 1 } },
          createdAt: at,
          updatedAt: at,
        };
        await readIndex();
        for (const [i, value] of chunks.entries()) {
          await storage.set({ key: chunkKey(copyId, 1, i), value });
        }
        await storage.set({ key: documentKey(copyId), value: copy });
        return putIndexEntry(copy);
      });
    },

    remove(id) {
      return serial(async () => {
        const index = await readIndex();
        await storage.set({ key: INDEX_KEY, value: index.filter((row) => row.id !== id) });
        await storage.delete({ key: documentKey(id) });
        await deleteChunks(id, new Set());
      });
    },
  };
}

export async function migrateData(_storage: SpreadsheetStorage, from: number): Promise<void> {
  if (from === DATA_VERSION) return;
  throw new Error(`Spreadsheets cannot migrate data from version ${from}`);
}
