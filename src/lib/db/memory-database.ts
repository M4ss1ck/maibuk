import type { Database as SqliteDatabase, SqlValue, Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import type { AtomicStatement, DatabaseAdapter } from "@/lib/platform/types";
import { runAtomic } from "@/lib/db/atomic";
import { exportSqlDump } from "@/lib/db/sql-export";
import { exportSqliteBytes, loadSqlite3 } from "@/lib/db/sqlite-engine";
import { toLibraryError, toLibraryRow } from "@/lib/db/sqlite-parity";

export class MemoryDatabaseAdapter implements DatabaseAdapter {
  constructor(
    private db: SqliteDatabase,
    private sqlite3: Sqlite3Static
  ) {}

  async execute(sql: string, params?: unknown[]): Promise<{ rowsAffected: number }> {
    this.run(sql, params);
    return { rowsAffected: this.db.changes() };
  }

  async select<T>(sql: string, params?: unknown[]): Promise<T> {
    try {
      const rows =
        params === undefined
          ? this.db.selectObjects(sql)
          : this.db.selectObjects(sql, params as readonly SqlValue[]);
      return rows.map(toLibraryRow) as T;
    } catch (error) {
      throw toLibraryError(error);
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }

  async exportData(): Promise<Uint8Array> {
    return exportSqlDump(this);
  }

  exportBytes(): Uint8Array {
    return exportSqliteBytes(this.sqlite3, this.db);
  }

  async executeAtomic(statements: readonly AtomicStatement[]): Promise<void> {
    runAtomic({ run: (sql, params) => this.run(sql, params) }, statements);
  }

  private run(sql: string, params?: readonly unknown[]): void {
    if (sql.trim().length === 0) return;
    try {
      if (params === undefined) {
        this.db.exec(sql);
      } else {
        this.db.exec({ sql, bind: params as readonly SqlValue[] });
      }
    } catch (error) {
      throw toLibraryError(error);
    }
  }
}

export async function createMemoryDatabase(): Promise<MemoryDatabaseAdapter> {
  const engine = await loadSqlite3();
  const db = new engine.oo1.DB(":memory:", "c");
  db.exec("PRAGMA page_size = 4096");
  return new MemoryDatabaseAdapter(db, engine);
}
