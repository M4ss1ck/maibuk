import type { DatabaseAdapter } from "@/lib/platform/types";
import type { DbOpenValue, LibraryStorageMode } from "@/lib/db/worker-protocol";

export const WEB_LIBRARY_FILE_NAME = "library.sqlite3";

export const WEB_LIBRARY_LOCK_NAME = "maibuk-library";

export interface LibraryClient extends DatabaseAdapter {
  open(options: {
    mode: LibraryStorageMode;
    name: string;
    bytes?: Uint8Array;
  }): Promise<DbOpenValue>;
  importBytes(bytes: Uint8Array, name: string): Promise<void>;
  terminate(): void;
}

export interface LibraryLock {
  held: boolean;
  release(): void;
}

export interface LibraryOpenDeps {
  acquireLock(): Promise<LibraryLock>;
  createClient(): LibraryClient;
  loadLegacyBytes(): Promise<Uint8Array | null>;
  deleteLegacyBytes(): Promise<void>;
}

export interface LibraryMigrationError {
  code: "quota-exceeded" | "migration-failed";
  message: string;
}

export type WebLibraryOpenResult =
  | { kind: "opfs" }
  | { kind: "memory" }
  | { kind: "locked" }
  | { kind: "migration-failed"; error: LibraryMigrationError };

export interface OpenWebLibraryOutcome {
  adapter: LibraryClient | null;
  result: WebLibraryOpenResult;
}

const QUOTA_EXCEEDED = "QuotaExceededError";

export function describeMigrationError(error: unknown): LibraryMigrationError {
  const named = error as { name?: unknown; message?: unknown; code?: unknown } | null;
  const name = typeof named?.name === "string" ? named.name : "";
  const code = named?.code;
  const message =
    typeof named?.message === "string"
      ? named.message
      : error instanceof Error
        ? error.message
        : String(error);
  return {
    code:
      name === QUOTA_EXCEEDED || code === "quota-exceeded" ? "quota-exceeded" : "migration-failed",
    message,
  };
}

async function verifyLibrary(client: LibraryClient): Promise<void> {
  await client.select("PRAGMA schema_version");
  await client.select("SELECT count(*) AS count FROM books");
}

async function openWithLock(deps: LibraryOpenDeps): Promise<OpenWebLibraryOutcome> {
  const client = deps.createClient();
  let opened: DbOpenValue;
  try {
    opened = await client.open({ mode: "opfs", name: WEB_LIBRARY_FILE_NAME });
  } catch {
    client.terminate();
    const legacy = await deps.loadLegacyBytes();
    const memory = deps.createClient();
    await memory.open({
      mode: "memory",
      name: WEB_LIBRARY_FILE_NAME,
      bytes: legacy ?? undefined,
    });
    return { adapter: memory, result: { kind: "memory" } };
  }

  if (opened.existing) {
    return { adapter: client, result: { kind: "opfs" } };
  }

  const legacy = await deps.loadLegacyBytes();
  if (!legacy) {
    return { adapter: client, result: { kind: "opfs" } };
  }

  try {
    await client.importBytes(legacy, WEB_LIBRARY_FILE_NAME);
    await verifyLibrary(client);
  } catch (error) {
    client.terminate();
    const memory = deps.createClient();
    await memory.open({
      mode: "memory",
      name: WEB_LIBRARY_FILE_NAME,
      bytes: legacy,
    });
    return {
      adapter: memory,
      result: { kind: "migration-failed", error: describeMigrationError(error) },
    };
  }

  try {
    await deps.deleteLegacyBytes();
  } catch (error) {
    console.warn(
      "The moved Library is open, but its old IndexedDB copy could not be removed",
      error
    );
  }
  return { adapter: client, result: { kind: "opfs" } };
}

export async function openWebLibrary(deps: LibraryOpenDeps): Promise<OpenWebLibraryOutcome> {
  const lock = await deps.acquireLock();
  if (!lock.held) {
    return { adapter: null, result: { kind: "locked" } };
  }

  try {
    return await openWithLock(deps);
  } catch (error) {
    lock.release();
    throw error;
  }
}
