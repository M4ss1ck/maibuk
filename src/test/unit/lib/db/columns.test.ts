import { describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { addMissingColumns } from "@/lib/db/columns";

describe("addMissingColumns()", () => {
  it("adds only the columns the table does not have yet", async () => {
    const db = {
      select: vi.fn(async () => [{ name: "language" }]),
      execute: vi.fn(async () => ({ rowsAffected: 0 })),
    };

    await addMissingColumns(db as unknown as Pick<DatabaseAdapter, "execute" | "select">, "notes", {
      language: "TEXT",
      content_updated_at: "INTEGER",
    });

    expect(db.select).toHaveBeenCalledWith("PRAGMA table_info(notes)");
    expect(db.execute).toHaveBeenCalledTimes(1);
    expect(db.execute).toHaveBeenCalledWith(
      "ALTER TABLE notes ADD COLUMN content_updated_at INTEGER"
    );
  });

  it("treats a column declared with different case as already present", async () => {
    const db = {
      select: vi.fn(async () => [{ name: "Language" }]),
      execute: vi.fn(async () => ({ rowsAffected: 0 })),
    };

    await addMissingColumns(db as unknown as Pick<DatabaseAdapter, "execute" | "select">, "notes", {
      language: "TEXT",
    });

    expect(db.execute).not.toHaveBeenCalled();
  });

  it("adds nothing when every column already exists", async () => {
    const db = {
      select: vi.fn(async () => [{ name: "language" }]),
      execute: vi.fn(async () => ({ rowsAffected: 0 })),
    };

    await addMissingColumns(db as unknown as Pick<DatabaseAdapter, "execute" | "select">, "notes", {
      language: "TEXT",
    });

    expect(db.execute).not.toHaveBeenCalled();
  });

  it("fails when reading the current columns fails", async () => {
    const db = {
      select: vi.fn(async () => {
        throw new Error("database is locked");
      }),
      execute: vi.fn(async () => ({ rowsAffected: 0 })),
    };

    await expect(
      addMissingColumns(db as unknown as Pick<DatabaseAdapter, "execute" | "select">, "notes", {
        language: "TEXT",
      })
    ).rejects.toThrow("database is locked");
    expect(db.execute).not.toHaveBeenCalled();
  });

  it("fails when adding a missing column fails", async () => {
    const db = {
      select: vi.fn(async () => []),
      execute: vi.fn(async () => {
        throw new Error("database is locked");
      }),
    };

    await expect(
      addMissingColumns(db as unknown as Pick<DatabaseAdapter, "execute" | "select">, "notes", {
        language: "TEXT",
      })
    ).rejects.toThrow("database is locked");
  });
});
