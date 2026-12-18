import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";

const { mockGetAuthorDatabase, mockPeekAuthorDatabase } = vi.hoisted(() => ({
  mockGetAuthorDatabase: vi.fn(),
  mockPeekAuthorDatabase: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  getAuthorDatabase: mockGetAuthorDatabase,
  peekAuthorDatabase: mockPeekAuthorDatabase,
}));

vi.mock("@/features/settings/store", () => ({
  useSettingsStore: {
    getState: () => ({ diagnosticLogEnabled: true }),
  },
}));

const { collectProblemReport, serializeProblemReport } = await import("@/features/diagnostics");

let testDb: DatabaseAdapter;

beforeEach(async () => {
  vi.clearAllMocks();
  testDb = await createTestDatabase();
  mockGetAuthorDatabase.mockResolvedValue(testDb);
  mockPeekAuthorDatabase.mockResolvedValue(testDb);
});

describe("collectProblemReport()", () => {
  it("reads only allowlisted columns and never includes Library titles or content", async () => {
    await testDb.execute(
      "INSERT INTO books (id, title, author_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      ["book-1", "My Secret Novel", "Author", 1, 1]
    );
    await testDb.execute(
      `INSERT INTO notes (id, book_id, title, content, "order", created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ["note-1", null, "My Secret Novel", "My Secret Novel body text", 0, 1, 1]
    );
    await testDb.execute(
      `INSERT INTO sync_state (entity_type, entity_id, local_checksum, remote_checksum, synced_at)
       VALUES (?, ?, ?, ?, ?)`,
      ["note", "note-1", "0123456789abcdef", "fedcba9876543210", 100]
    );
    await testDb.execute(
      `INSERT INTO sync_tombstones (id, entity_type, entity_id, title, deleted_at)
       VALUES (?, ?, ?, ?, ?)`,
      ["note:note-2", "note", "note-2", "My Secret Novel", 200]
    );
    await testDb.execute("INSERT INTO diagnostic_log (ts, kind, data) VALUES (?, ?, ?)", [
      300,
      "sync-item",
      JSON.stringify({
        entityType: "note",
        entityId: "note-1",
        decision: "conflict",
        title: "My Secret Novel",
      }),
    ]);

    const report = await collectProblemReport();
    const serialized = serializeProblemReport(report);

    expect(serialized).not.toContain("My Secret Novel");
    expect(report.schemaVersion).toBe(1);
    expect(report.events).toHaveLength(1);
    expect(report.events[0]?.ts).toBe(300);
    expect(report.syncState).toEqual([
      {
        entityType: "note",
        entityId: "note-1",
        syncedAt: 100,
        baseLocalChecksum: "01234567",
        baseRemoteChecksum: "fedcba98",
      },
    ]);
    expect(report.tombstones).toEqual([{ entityType: "note", entityId: "note-2", deletedAt: 200 }]);
    expect(report.versions.app).toBeTruthy();
    expect(typeof report.versions.platform).toBe("string");
  });
});
