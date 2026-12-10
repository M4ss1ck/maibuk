import type { AtomicStatement, DatabaseAdapter } from "@/lib/platform/types";
import type { DbOpenValue, DbRequestPayload } from "@/lib/db/worker-protocol";
import { createDbWorkerTransport, type DbWorkerTransport } from "@/lib/platform/web/db-client";
import {
  WEB_LIBRARY_LOCK_NAME,
  type LibraryClient,
  type LibraryLock,
  type LibraryOpenDeps,
  openWebLibrary,
  type WebLibraryOpenResult,
} from "@/lib/platform/web/library-open";
import {
  deleteLegacyLibraryBytes,
  loadLegacyLibraryBytes,
} from "@/lib/platform/web/legacy-storage";

export class WebDatabaseAdapter implements LibraryClient {
  constructor(private readonly transport: DbWorkerTransport) {}

  async execute(sql: string, params?: unknown[]): Promise<{ rowsAffected: number }> {
    return this.request({ op: "execute", sql, params });
  }

  async select<T = unknown[]>(sql: string, params?: unknown[]): Promise<T> {
    return this.request<T>({ op: "select", sql, params });
  }

  async close(): Promise<void> {
    try {
      await this.request({ op: "close" });
    } finally {
      this.terminate();
    }
  }

  async exportData(): Promise<Uint8Array> {
    const buffer = await this.request<ArrayBuffer>({
      op: "exportSqlDump",
      exportedAt: new Date().toISOString(),
    });
    return new Uint8Array(buffer);
  }

  async executeAtomic(statements: readonly AtomicStatement[]): Promise<void> {
    await this.request({ op: "runAtomic", statements });
  }

  async open(options: Parameters<LibraryClient["open"]>[0]): Promise<DbOpenValue> {
    return this.request({
      op: "open",
      mode: options.mode,
      name: options.name,
      bytes: options.bytes ? toArrayBuffer(options.bytes) : undefined,
    });
  }

  async importBytes(bytes: Uint8Array, name: string): Promise<void> {
    await this.request({ op: "importBytes", name, bytes: toArrayBuffer(bytes) });
  }

  terminate(): void {
    this.transport.terminate();
  }

  private request<T>(payload: DbRequestPayload): Promise<T> {
    return this.transport.request<T>(payload);
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export class LibraryLockedError extends Error {
  constructor() {
    super("Maibuk is open in another tab.");
    this.name = "LibraryLockedError";
  }
}

async function acquireSessionLock(): Promise<LibraryLock> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks) {
    return { held: true, release() {} };
  }

  let release: (() => void) | null = null;
  const held = await new Promise<boolean>((resolve) => {
    locks
      .request<void>(WEB_LIBRARY_LOCK_NAME, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(false);
          return;
        }
        const heldForSession = new Promise<void>((releaseLock) => {
          release = releaseLock;
        });
        resolve(true);
        return heldForSession;
      })
      .catch(() => resolve(false));
  });

  return held ? { held, release: () => release?.() } : { held: false, release() {} };
}

function defaultDeps(): LibraryOpenDeps {
  return {
    acquireLock: acquireSessionLock,
    createClient: () => new WebDatabaseAdapter(createDbWorkerTransport()),
    loadLegacyBytes: loadLegacyLibraryBytes,
    deleteLegacyBytes: deleteLegacyLibraryBytes,
  };
}

let webLibraryOpenResult: WebLibraryOpenResult | null = null;

export function getWebLibraryOpenResult(): WebLibraryOpenResult | null {
  return webLibraryOpenResult;
}

export async function createWebDatabase(
  _path: string,
  deps: LibraryOpenDeps = defaultDeps()
): Promise<DatabaseAdapter> {
  const outcome = await openWebLibrary(deps);
  webLibraryOpenResult = outcome.result;
  if (!outcome.adapter) throw new LibraryLockedError();
  return outcome.adapter;
}
