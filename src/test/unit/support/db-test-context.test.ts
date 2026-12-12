import { describe, expect, it } from "vitest";
import { createMemoryDatabase } from "@/lib/db/memory-database";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { ensureTestSchema } from "@/test/support/db-test-context";

const FORMAT_ALTER = "ALTER TABLE book_versions ADD COLUMN format";

function rejectingFormatAlter(
  base: DatabaseAdapter,
  errorForFormatAlter: () => Error
): DatabaseAdapter {
  return {
    execute: async (sql, params) => {
      if (sql.includes(FORMAT_ALTER)) throw errorForFormatAlter();
      return base.execute(sql, params);
    },
    select: (sql, params) => base.select(sql, params),
    close: () => base.close(),
    exportData: () => base.exportData(),
    executeAtomic: (statements) => base.executeAtomic(statements),
  };
}

describe("ensureTestSchema", () => {
  it("succeeds when called twice on the same database", async () => {
    const db = await createMemoryDatabase();
    try {
      await ensureTestSchema(db);
      await ensureTestSchema(db);
    } finally {
      await db.close();
    }
  });

  it("propagates a non-duplicate failure of the format ALTER", async () => {
    const base = await createMemoryDatabase();
    const db = rejectingFormatAlter(base, () => new Error("no such table: book_versions"));
    try {
      await expect(ensureTestSchema(db)).rejects.toThrow("no such table: book_versions");
    } finally {
      await base.close();
    }
  });

  it("propagates a duplicate-column error for a different column", async () => {
    const base = await createMemoryDatabase();
    const db = rejectingFormatAlter(base, () => new Error("duplicate column name: other"));
    try {
      await expect(ensureTestSchema(db)).rejects.toThrow("duplicate column name: other");
    } finally {
      await base.close();
    }
  });
});
