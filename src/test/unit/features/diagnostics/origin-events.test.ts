import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";

const {
  mockCreateDatabase,
  mockCreateBackupAdapter,
  mockBackupServiceCreateBackup,
  mockBackupServicePruneBackups,
  mockBackupServiceHasBackupForToday,
  mockBackupServiceHasRecentBackup,
  settingsState,
} = vi.hoisted(() => ({
  mockCreateDatabase: vi.fn(),
  mockCreateBackupAdapter: vi.fn(),
  mockBackupServiceCreateBackup: vi.fn(),
  mockBackupServicePruneBackups: vi.fn(),
  mockBackupServiceHasBackupForToday: vi.fn(),
  mockBackupServiceHasRecentBackup: vi.fn(),
  settingsState: {
    diagnosticLogEnabled: true,
    backupDirectory: "/tmp/backups",
    backupRetention: 12,
  },
}));

vi.mock("@/lib/platform", () => ({
  createDatabase: mockCreateDatabase,
  createBackup: mockCreateBackupAdapter,
  IS_TAURI: false,
  IS_ANDROID: false,
}));

vi.mock("@/features/settings/store", () => ({
  useSettingsStore: {
    getState: () => settingsState,
  },
}));

vi.mock("@/features/backup/backup-service", () => ({
  BackupService: class {
    createBackup = mockBackupServiceCreateBackup;
    pruneBackups = mockBackupServicePruneBackups;
    hasBackupForToday = mockBackupServiceHasBackupForToday;
    hasRecentBackup = mockBackupServiceHasRecentBackup;
  },
}));

const { getAuthorDatabase, closeDatabase } = await import("@/lib/db");
const { queueDiagnosticUntilDatabaseReady, flushPendingDiagnostics, recordDiagnostic } =
  await import("@/features/diagnostics/repo");
const { createDailyBackup } = await import("@/features/backup/lifecycle");

let testDb: DatabaseAdapter;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.useRealTimers();
  await closeDatabase();
  testDb = await createTestDatabase();
  mockCreateDatabase.mockResolvedValue(testDb);
  mockCreateBackupAdapter.mockResolvedValue({});
  mockBackupServiceCreateBackup.mockResolvedValue("backup.sql");
  mockBackupServicePruneBackups.mockResolvedValue(undefined);
  mockBackupServiceHasBackupForToday.mockResolvedValue(false);
  mockBackupServiceHasRecentBackup.mockResolvedValue(false);
  settingsState.diagnosticLogEnabled = true;
  settingsState.backupDirectory = "/tmp/backups";
  settingsState.backupRetention = 12;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("database-error diagnostic events on open", () => {
  it("records each failed open attempt and still returns the opened database", async () => {
    vi.useFakeTimers();
    const start = Date.UTC(2026, 0, 1);
    vi.setSystemTime(start);
    mockCreateDatabase
      .mockRejectedValueOnce(new Error("database is locked"))
      .mockRejectedValueOnce(new Error("database is locked"))
      .mockResolvedValueOnce(testDb);

    const opened = getAuthorDatabase();
    await vi.advanceTimersByTimeAsync(250);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(opened).resolves.toBe(testDb);

    const rows = await testDb.select<{ ts: number; kind: string; data: string }[]>(
      "SELECT ts, kind, data FROM diagnostic_log ORDER BY id ASC"
    );
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => Number(row.ts))).toEqual([start, start + 250]);
    for (const row of rows) {
      expect(row.kind).toBe("database-error");
      expect(row.data).not.toContain("database is locked");
      expect(JSON.parse(row.data)).toEqual({ phase: "open", errorClass: "Error" });
    }
  });

  it("records a migrate-phase event when schema initialization throws", async () => {
    vi.useFakeTimers();
    const start = Date.UTC(2026, 0, 1);
    vi.setSystemTime(start);
    const execute = testDb.execute.bind(testDb);
    let failMigration = true;
    testDb.execute = async (sql: string, params?: unknown[]) => {
      if (failMigration && sql.includes("CREATE TABLE IF NOT EXISTS books")) {
        failMigration = false;
        throw new Error("database is locked");
      }
      return execute(sql, params);
    };

    const opened = getAuthorDatabase();
    await vi.advanceTimersByTimeAsync(250);
    await expect(opened).resolves.toBe(testDb);

    const rows = await testDb.select<{ ts: number; kind: string; data: string }[]>(
      "SELECT ts, kind, data FROM diagnostic_log ORDER BY id ASC"
    );
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].ts)).toBe(start);
    expect(rows[0].kind).toBe("database-error");
    expect(JSON.parse(rows[0].data)).toEqual({ phase: "migrate", errorClass: "Error" });
  });

  it("queues a diagnostic instead of reopening when the Library cannot open", async () => {
    vi.useFakeTimers();
    mockCreateDatabase.mockRejectedValue(
      Object.assign(new Error("library is locked"), { name: "LibraryLockedError" })
    );
    await expect(getAuthorDatabase()).rejects.toThrow("library is locked");
    expect(mockCreateDatabase).toHaveBeenCalledTimes(1);

    await recordDiagnostic({ kind: "unhandled-error", source: "error", errorClass: "Error" });
    expect(mockCreateDatabase).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);

    mockCreateDatabase.mockResolvedValue(testDb);
    await expect(getAuthorDatabase()).resolves.toBe(testDb);
    const rows = await testDb.select<{ kind: string }[]>("SELECT kind FROM diagnostic_log");
    expect(rows.map((row) => row.kind)).toContain("unhandled-error");
  });

  it("caps the pending queue at 20 events", async () => {
    for (let index = 0; index < 25; index++) {
      queueDiagnosticUntilDatabaseReady({
        kind: "sync-item",
        entityType: "book",
        entityId: `book-${index}`,
        decision: "skipped",
      });
    }

    await flushPendingDiagnostics(testDb);

    const rows = await testDb.select<{ data: string }[]>(
      "SELECT data FROM diagnostic_log ORDER BY id ASC"
    );
    expect(rows).toHaveLength(20);
    const entityIds = rows.map((row) => JSON.parse(row.data).entityId as string);
    expect(entityIds).toContain("book-0");
    expect(entityIds).toContain("book-19");
    expect(entityIds).not.toContain("book-20");
    expect(entityIds).not.toContain("book-24");
  });
});

describe("backup-failure diagnostic events", () => {
  it("records only class and code for a backup failure whose message names an author's Book", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await getAuthorDatabase();
    mockBackupServiceCreateBackup.mockRejectedValue(
      Object.assign(new Error("Could not read My Secret Novel"), { code: "EACCES" })
    );

    try {
      await createDailyBackup();
    } finally {
      warn.mockRestore();
    }

    await vi.waitFor(async () => {
      const rows = await testDb.select<{ id: number }[]>("SELECT id FROM diagnostic_log");
      expect(rows).toHaveLength(1);
    });
    const rows = await testDb.select<{ kind: string; data: string }[]>(
      "SELECT kind, data FROM diagnostic_log"
    );
    expect(rows[0].kind).toBe("backup-failure");
    expect(rows[0].data).not.toContain("My Secret Novel");
    expect(JSON.parse(rows[0].data)).toEqual({
      trigger: "daily",
      errorClass: "Error",
      errorCode: "EACCES",
    });
  });
});
