import type { AtomicStatement } from "@/lib/platform/types";
import { AtomicStatementError } from "@/lib/db/atomic";

export type LibraryStorageMode = "opfs" | "memory";

export type DbRequestPayload =
  | {
      op: "open";
      mode: LibraryStorageMode;
      name: string;
      bytes?: ArrayBuffer;
    }
  | { op: "execute"; sql: string; params?: unknown[] }
  | { op: "select"; sql: string; params?: unknown[] }
  | { op: "runAtomic"; statements: readonly AtomicStatement[] }
  | { op: "exportBytes" }
  | { op: "importBytes"; name: string; bytes: ArrayBuffer }
  | { op: "exportSqlDump"; exportedAt: string }
  | { op: "close" };

export type DbRequest = DbRequestPayload & { id: number };

export interface SerializedDbError {
  name: string;
  message: string;
  atomicIndex?: number | null;
  atomicDetail?: string;
  atomicTotal?: number;
  code?: string;
}

export type DbResponse =
  | { id: number; ok: true; value: unknown }
  | { id: number; ok: false; error: SerializedDbError };

export interface DbOpenValue {
  mode: LibraryStorageMode;
  existing: boolean;
}

const SQLITE_RESULT_NAME = /^([A-Z][A-Z0-9_]*): sqlite3 result code -?\d+: /;

export function serializeDbError(error: unknown): SerializedDbError {
  if (error instanceof AtomicStatementError) {
    return {
      name: error.name,
      message: error.message,
      atomicIndex: error.index,
      atomicDetail: error.detail,
      atomicTotal: error.total,
    };
  }
  if (error instanceof Error) {
    const serialized: SerializedDbError = { name: error.name, message: error.message };
    const code = sqliteResultName(error.message);
    if (code) serialized.code = code;
    const errorCode = (error as { code?: unknown }).code;
    if (typeof errorCode === "string") serialized.code = errorCode;
    return serialized;
  }
  if (typeof error === "object" && error !== null) {
    const named = error as { name?: unknown; message?: unknown; code?: unknown };
    const serialized: SerializedDbError = {
      name: typeof named.name === "string" ? named.name : "Error",
      message: typeof named.message === "string" ? named.message : String(error),
    };
    if (typeof named.code === "string") serialized.code = named.code;
    return serialized;
  }
  return { name: "Error", message: String(error) };
}

function sqliteResultName(message: string): string | undefined {
  return SQLITE_RESULT_NAME.exec(message)?.[1];
}

export function rebuildDbError(serialized: SerializedDbError): Error {
  if (
    serialized.name === "AtomicStatementError" &&
    serialized.atomicIndex !== undefined &&
    serialized.atomicIndex !== null &&
    serialized.atomicDetail !== undefined
  ) {
    return new AtomicStatementError(
      serialized.atomicIndex,
      serialized.atomicDetail,
      serialized.atomicTotal ?? serialized.atomicIndex + 1
    );
  }
  const error = new Error(serialized.message);
  error.name = serialized.name;
  if (serialized.code !== undefined) {
    (error as Error & { code: string }).code = serialized.code;
  }
  return error;
}
