import type {
  Database as SqliteDatabase,
  SAHPoolUtil,
  Sqlite3Static,
} from "@sqlite.org/sqlite-wasm";
import { MemoryDatabaseAdapter } from "@/lib/db/memory-database";
import { formatSqlDump } from "@/lib/db/sql-export";
import { exportSqliteBytes, loadSqlite3, loadSqliteBytes } from "@/lib/db/sqlite-engine";
import {
  type DbOpenValue,
  type DbRequest,
  type DbRequestPayload,
  type DbResponse,
  serializeDbError,
} from "@/lib/db/worker-protocol";

export const LIBRARY_POOL_DIRECTORY = "maibuk-library";

export interface DbHandlerReply {
  response: DbResponse;
  transfer?: Transferable[];
}

export interface DbWorkerHandler {
  handle(request: DbRequest): Promise<DbHandlerReply>;
}

interface LibraryState {
  sqlite3: Sqlite3Static | null;
  db: SqliteDatabase | null;
  adapter: MemoryDatabaseAdapter | null;
  pool: SAHPoolUtil | null;
}

function state(): LibraryState {
  return { sqlite3: null, db: null, adapter: null, pool: null };
}

export function createDbWorkerHandler(
  loadEngine: () => Promise<Sqlite3Static> = loadSqlite3
): DbWorkerHandler {
  const library: LibraryState = state();

  function openPooled(sqlite3: Sqlite3Static, name: string): DbOpenValue {
    const pool = library.pool;
    if (!pool) throw new Error("The pooled Library is not open");
    const existing = pool.getFileNames().includes(`/${name}`);
    const db = new pool.OpfsSAHPoolDb(`/${name}`);
    if (!existing) {
      db.exec("PRAGMA page_size = 4096");
    }
    library.db = db;
    library.adapter = new MemoryDatabaseAdapter(db, sqlite3);
    return { mode: "opfs", existing };
  }

  function openMemory(sqlite3: Sqlite3Static, bytes?: ArrayBuffer): DbOpenValue {
    const db = new sqlite3.oo1.DB(":memory:", "c");
    if (bytes) {
      loadSqliteBytes(sqlite3, db, new Uint8Array(bytes));
    } else {
      db.exec("PRAGMA page_size = 4096");
    }
    library.db = db;
    library.adapter = new MemoryDatabaseAdapter(db, sqlite3);
    return { mode: "memory", existing: bytes !== undefined };
  }

  function closeLibrary(): void {
    if (library.adapter) {
      library.adapter.close();
    } else {
      library.db?.close();
    }
    library.db = null;
    library.adapter = null;
  }

  function requireAdapter(): MemoryDatabaseAdapter {
    if (!library.adapter) throw new Error("The Library is not open");
    return library.adapter;
  }

  function requireDatabase(): SqliteDatabase {
    if (!library.db) throw new Error("The Library is not open");
    return library.db;
  }

  async function open(request: Extract<DbRequestPayload, { op: "open" }>) {
    closeLibrary();
    if (!library.sqlite3) {
      library.sqlite3 = await loadEngine();
    }
    const sqlite3 = library.sqlite3;

    if (request.mode === "memory") {
      return openMemory(sqlite3, request.bytes);
    }

    library.pool ??= await sqlite3.installOpfsSAHPoolVfs({
      directory: LIBRARY_POOL_DIRECTORY,
      initialCapacity: 8,
      clearOnInit: false,
      preserveOnInitFailure: true,
    });
    return openPooled(sqlite3, request.name);
  }

  async function importBytes(request: Extract<DbRequestPayload, { op: "importBytes" }>) {
    const pool = library.pool;
    if (!pool) throw new Error("The Library is not open on OPFS");
    closeLibrary();
    try {
      await pool.importDb(`/${request.name}`, new Uint8Array(request.bytes));
      if (!library.sqlite3) throw new Error("The Library engine is not loaded");
      openPooled(library.sqlite3, request.name);
      await requireAdapter().select("PRAGMA schema_version");
      await requireAdapter().select("SELECT count(*) AS count FROM books");
    } catch (error) {
      closeLibrary();
      try {
        pool.unlink(`/${request.name}`);
      } catch {}
      throw error;
    }
    return null;
  }

  async function run(request: DbRequestPayload): Promise<{
    value: unknown;
    transfer?: Transferable[];
  }> {
    switch (request.op) {
      case "open":
        return { value: await open(request) };
      case "execute":
        return { value: await requireAdapter().execute(request.sql, request.params) };
      case "select":
        return { value: await requireAdapter().select(request.sql, request.params) };
      case "runAtomic":
        await requireAdapter().executeAtomic(request.statements);
        return { value: null };
      case "exportBytes": {
        const sqlite3 = library.sqlite3;
        if (!sqlite3) throw new Error("The Library is not open");
        const bytes = exportSqliteBytes(sqlite3, requireDatabase());
        const buffer = bytes.buffer as ArrayBuffer;
        return { value: buffer, transfer: [buffer] };
      }
      case "importBytes":
        return { value: await importBytes(request) };
      case "exportSqlDump": {
        const bytes = await formatSqlDump(requireAdapter(), request.exportedAt);
        const buffer = bytes.buffer as ArrayBuffer;
        return { value: buffer, transfer: [buffer] };
      }
      case "close":
        closeLibrary();
        return { value: null };
    }
  }

  return {
    async handle(request: DbRequest): Promise<DbHandlerReply> {
      try {
        const { value, transfer } = await run(request);
        return { response: { id: request.id, ok: true, value }, transfer };
      } catch (error) {
        return { response: { id: request.id, ok: false, error: serializeDbError(error) } };
      }
    },
  };
}
