import type { SqlValue } from "@sqlite.org/sqlite-wasm";

export function toLibraryValue(value: SqlValue): unknown {
  return typeof value === "bigint" ? Number(value) : value;
}

export function toLibraryRow(row: Record<string, SqlValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(row)) {
    out[key] = toLibraryValue(row[key]);
  }
  return out;
}

const SQLITE_ERROR_PREFIX = /^([A-Z][A-Z0-9_]*): sqlite3 result code -?\d+: /;

export function toLibraryError(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const match = SQLITE_ERROR_PREFIX.exec(error.message);
  if (!match) return error;
  const stripped = new Error(error.message.slice(match[0].length));
  (stripped as Error & { code: string }).code = match[1];
  return stripped;
}
