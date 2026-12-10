import type { AtomicStatement } from "@/lib/platform/types";

export class AtomicStatementError extends Error {
  readonly index: number | null;
  readonly detail: string;
  readonly total: number;

  constructor(index: number | null, detail: string, total: number) {
    super(
      index !== null
        ? `Statement ${index + 1}/${total} failed: ${detail}`
        : `Load failed: ${detail}`
    );
    this.name = "AtomicStatementError";
    this.index = index;
    this.detail = detail;
    this.total = total;
  }
}

const ATTACH_RE = /^ATTACH\b/i;

const TRANSACTION_CONTROL_RE = /^(BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b/i;

export function isTransactionControl(statement: string): boolean {
  return TRANSACTION_CONTROL_RE.test(statement.trimStart());
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface AtomicDatabase {
  run(sql: string, params?: readonly (string | number | null)[]): void;
}

export function runAtomic(db: AtomicDatabase, statements: readonly AtomicStatement[]): void {
  const total = statements.length;
  const normalised = statements.map((statement) =>
    typeof statement === "string"
      ? { sql: statement, params: undefined }
      : { sql: statement.sql, params: statement.params }
  );
  for (let index = 0; index < normalised.length; index += 1) {
    if (isTransactionControl(normalised[index].sql)) {
      throw new AtomicStatementError(
        index,
        "transaction control statements are not allowed in an atomic load",
        total
      );
    }
    if (ATTACH_RE.test(normalised[index].sql.trimStart())) {
      throw new AtomicStatementError(index, "ATTACH is not allowed in an atomic load", total);
    }
  }

  db.run("BEGIN");
  for (let index = 0; index < normalised.length; index += 1) {
    const { sql, params } = normalised[index];
    if (sql.trim().length === 0) continue;
    try {
      db.run(sql, params);
    } catch (error) {
      try {
        db.run("ROLLBACK");
      } catch {}
      throw new AtomicStatementError(index, errorMessage(error), total);
    }
  }

  try {
    db.run("COMMIT");
  } catch (error) {
    try {
      db.run("ROLLBACK");
    } catch {}
    throw new AtomicStatementError(null, errorMessage(error), total);
  }
}
