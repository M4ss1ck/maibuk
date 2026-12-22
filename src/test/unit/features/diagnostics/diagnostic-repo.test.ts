import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { SQL_EXPORT_TABLES } from "@/lib/db/sql-export-format";
import { createTestDatabase } from "@/test/support/db-test-context";
import type { DiagnosticEvent } from "@/features/diagnostics";

const { mockGetAuthorDatabase, mockPeekAuthorDatabase, settingsState } = vi.hoisted(() => ({
  mockGetAuthorDatabase: vi.fn(),
  mockPeekAuthorDatabase: vi.fn(),
  settingsState: { diagnosticLogEnabled: true },
}));

vi.mock("@/lib/db", () => ({
  getAuthorDatabase: mockGetAuthorDatabase,
  peekAuthorDatabase: mockPeekAuthorDatabase,
}));

vi.mock("@/features/settings/store", () => ({
  useSettingsStore: {
    getState: () => settingsState,
  },
}));

const {
  recordDiagnostic,
  listDiagnosticEvents,
  clearDiagnosticLog,
  DIAGNOSTIC_LOG_MAX_ROWS,
  DIAGNOSTIC_LOG_MAX_AGE_MS,
} = await import("@/features/diagnostics");

let testDb: DatabaseAdapter;

beforeEach(async () => {
  vi.clearAllMocks();
  testDb = await createTestDatabase();
  mockGetAuthorDatabase.mockResolvedValue(testDb);
  mockPeekAuthorDatabase.mockResolvedValue(testDb);
  settingsState.diagnosticLogEnabled = true;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Diagnostic Log repository", () => {
  it("stores only allowlisted fields and drops unknown keys and invalid codes", async () => {
    const event = {
      kind: "sync-item",
      entityType: "book",
      entityId: "book-1",
      decision: "conflict",
      choice: "push",
      localChecksum: "0123abcd",
      baseLocalChecksum: "11111111",
      baseRemoteChecksum: "33333333",
      remoteChecksum: "22222222",
      errorCode: "My Secret Novel is gone",
      title: "My Secret Novel",
    } as unknown as DiagnosticEvent;

    await recordDiagnostic(event);

    const rows = await testDb.select<{ kind: string; data: string }[]>(
      "SELECT kind, data FROM diagnostic_log"
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe("sync-item");
    expect(rows[0].data).not.toContain("My Secret Novel");
    expect(JSON.parse(rows[0].data)).toEqual({
      entityType: "book",
      entityId: "book-1",
      decision: "conflict",
      choice: "push",
      localChecksum: "0123abcd",
      baseLocalChecksum: "11111111",
      baseRemoteChecksum: "33333333",
      remoteChecksum: "22222222",
    });
  });

  it("stores one row when the same sync item is recorded twice", async () => {
    const event: DiagnosticEvent = {
      kind: "sync-item",
      entityType: "book",
      entityId: "book-1",
      decision: "review",
      localChecksum: "0123abcd",
    };

    await recordDiagnostic(event);
    await recordDiagnostic({ ...event, ts: Date.now() + 10 });

    const rows = await testDb.select<{ id: number }[]>("SELECT id FROM diagnostic_log");
    expect(rows).toHaveLength(1);
  });

  it("stores a new row when a sync item's checksum or decision changes", async () => {
    const base: DiagnosticEvent = {
      kind: "sync-item",
      entityType: "book",
      entityId: "book-1",
      decision: "skipped",
      localChecksum: "0123abcd",
    };

    await recordDiagnostic(base);
    await recordDiagnostic({ ...base, localChecksum: "deadbeef" });
    await recordDiagnostic({ ...base, decision: "review" });

    const rows = await testDb.select<{ id: number }[]>("SELECT id FROM diagnostic_log");
    expect(rows).toHaveLength(3);
  });

  it("stores a sync item for another entity id independently", async () => {
    const base: DiagnosticEvent = {
      kind: "sync-item",
      entityType: "book",
      entityId: "book-1",
      decision: "skipped",
      localChecksum: "0123abcd",
    };

    await recordDiagnostic(base);
    await recordDiagnostic({ ...base, entityId: "book-2" });

    const rows = await testDb.select<{ data: string }[]>(
      "SELECT data FROM diagnostic_log ORDER BY id ASC"
    );
    expect(rows.map((row) => (JSON.parse(row.data) as { entityId: string }).entityId)).toEqual([
      "book-1",
      "book-2",
    ]);
  });

  it("drops optional values that fail validation", async () => {
    await recordDiagnostic({
      kind: "sync-item",
      entityType: "note",
      entityId: "note-1",
      decision: "pull",
      localChecksum: "NOTHEX!!",
      errorCode: "lower case free text",
    } as DiagnosticEvent);

    expect(await listDiagnosticEvents()).toEqual([
      {
        ts: expect.any(Number),
        kind: "sync-item",
        entityType: "note",
        entityId: "note-1",
        decision: "pull",
      },
    ]);
  });

  it("round-trips one stored event per kind oldest first", async () => {
    vi.useFakeTimers();
    const now = 1_750_000_000_000;
    vi.setSystemTime(now);
    const events: DiagnosticEvent[] = [
      {
        kind: "sync-item",
        entityType: "chapter",
        entityId: "chapter_1",
        decision: "push",
        choice: "pull",
        localChecksum: "aaaaaaaa",
        baseLocalChecksum: "bbbbbbbb",
        baseRemoteChecksum: "dddddddd",
        remoteChecksum: "cccccccc",
        errorCode: "SYNC_FAILED",
      },
      {
        kind: "sync-run",
        trigger: "manual",
        scope: "books",
        direction: "bidirectional",
        outcome: "error",
        counts: { pushed: 1, pulled: 2, conflicts: 3, deferred: 4, errors: 5 },
        errorCode: "BACKUP_FAILED",
      },
      {
        kind: "renderer-death",
        reason: "crashed",
        didCrash: true,
        foreground: true,
        rendererPriorityAtExit: 0,
      },
      {
        kind: "plugin-stopped",
        pluginId: "maibuk-maps",
        reason: "out-of-memory",
      },
      {
        kind: "database-error",
        phase: "migrate",
        errorClass: "QuotaExceededError",
        errorCode: "SQLITE_FULL",
      },
      {
        kind: "backup-failure",
        trigger: "pre-sync",
        errorClass: "TypeError",
        errorCode: "DISK_FULL",
      },
      {
        kind: "unhandled-error",
        source: "rejection",
        errorClass: "RangeError",
      },
    ];

    for (const event of events.slice(0, 3)) await recordDiagnostic(event);
    vi.setSystemTime(now + 1);
    for (const event of events.slice(3)) await recordDiagnostic(event);

    const stored = await listDiagnosticEvents();
    expect(stored).toEqual([
      ...events.slice(0, 3).map((event) => ({ ...event, ts: now })),
      ...events.slice(3).map((event) => ({ ...event, ts: now + 1 })),
    ]);
  });

  it("keeps a canvas-file event's operation, reason, versions, size, and unreadable counts", async () => {
    const event = {
      kind: "canvas-file",
      operation: "import",
      reason: "newer-version",
      schemaVersion: 7,
      sizeBytes: 4096,
      unreadable: { text: 2, widget: 1 },
      errorClass: "SyntaxError",
      errorCode: "PARSE_FAILED",
    } as DiagnosticEvent;

    await recordDiagnostic(event);

    expect(await listDiagnosticEvents()).toEqual([{ ...event, ts: expect.any(Number) }]);
  });

  it("strips every canvas-file field that is not on the allowlist", async () => {
    const event = {
      kind: "canvas-file",
      operation: "export",
      reason: "failed",
      title: "My Secret Novel",
      fileName: "my-secret-novel.maibuk-canvas",
      message: "Cannot write My Secret Novel",
      schemaVersion: 1.5,
      sizeBytes: -4,
      unreadable: { text: 3, label: "2", widget: -1, unknown: 2.5, secret: 4, drawing: 0 },
      errorClass: "Error",
      errorCode: "bad code",
    } as unknown as DiagnosticEvent;

    await recordDiagnostic(event);

    const rows = await testDb.select<{ data: string }[]>("SELECT data FROM diagnostic_log");
    expect(rows).toHaveLength(1);
    expect(rows[0].data).not.toContain("Secret");
    expect(JSON.parse(rows[0].data)).toEqual({
      operation: "export",
      reason: "failed",
      unreadable: { text: 3 },
      errorClass: "Error",
    });
  });

  it("drops a canvas-file event whose operation or reason is not allowlisted", async () => {
    await recordDiagnostic({
      kind: "canvas-file",
      operation: "save",
      reason: "failed",
    } as unknown as DiagnosticEvent);
    await recordDiagnostic({
      kind: "canvas-file",
      operation: "import",
      reason: "exploded",
    } as unknown as DiagnosticEvent);
    await recordDiagnostic({
      kind: "canvas-file",
      operation: "import",
    } as unknown as DiagnosticEvent);

    expect(await listDiagnosticEvents()).toEqual([]);
  });

  it("keeps the newest 2000 rows on write", async () => {
    const base = Date.now() - 1_000_000;
    const statements = Array.from({ length: DIAGNOSTIC_LOG_MAX_ROWS }, (_, index) => ({
      sql: "INSERT INTO diagnostic_log (ts, kind, data) VALUES (?, ?, ?)",
      params: [
        base + index,
        "unhandled-error",
        JSON.stringify({ source: "error", errorClass: "Error" }),
      ] as (string | number)[],
    }));
    await testDb.executeAtomic(statements);

    await recordDiagnostic({
      kind: "unhandled-error",
      source: "rejection",
      errorClass: "TypeError",
      ts: base + DIAGNOSTIC_LOG_MAX_ROWS,
    });

    const rows = await testDb.select<{ ts: number }[]>(
      "SELECT ts FROM diagnostic_log ORDER BY ts ASC"
    );
    expect(rows).toHaveLength(DIAGNOSTIC_LOG_MAX_ROWS);
    expect(Number(rows[0].ts)).toBe(base + 1);
    expect(Number(rows[rows.length - 1].ts)).toBe(base + DIAGNOSTIC_LOG_MAX_ROWS);
  });

  it("prunes rows older than 30 days on write", async () => {
    expect(DIAGNOSTIC_LOG_MAX_AGE_MS).toBe(30 * 24 * 60 * 60 * 1000);
    vi.useFakeTimers();
    const start = Date.UTC(2026, 0, 1);
    const day = 24 * 60 * 60 * 1000;
    vi.setSystemTime(start);
    await recordDiagnostic({ kind: "unhandled-error", source: "error", errorClass: "Error" });
    vi.setSystemTime(start + 29 * day);
    await recordDiagnostic({ kind: "unhandled-error", source: "error", errorClass: "Error" });
    vi.setSystemTime(start + 31 * day);
    await recordDiagnostic({ kind: "unhandled-error", source: "error", errorClass: "Error" });

    const stored = await listDiagnosticEvents();
    expect(stored).toHaveLength(2);
    expect(stored[0].ts).toBe(start + 29 * day);
    expect(stored[1].ts).toBe(start + 31 * day);
  });

  it("records nothing while the Diagnostic Log is disabled", async () => {
    settingsState.diagnosticLogEnabled = false;

    await recordDiagnostic({ kind: "unhandled-error", source: "error", errorClass: "Error" });

    const rows = await testDb.select<{ id: number }[]>("SELECT id FROM diagnostic_log");
    expect(rows).toHaveLength(0);
  });

  it("clears the Diagnostic Log", async () => {
    await recordDiagnostic({ kind: "unhandled-error", source: "error", errorClass: "Error" });
    await recordDiagnostic({
      kind: "unhandled-error",
      source: "rejection",
      errorClass: "TypeError",
    });
    expect(await listDiagnosticEvents()).toHaveLength(2);

    await clearDiagnosticLog();

    expect(await listDiagnosticEvents()).toEqual([]);
  });

  it("swallows storage errors", async () => {
    mockPeekAuthorDatabase.mockRejectedValueOnce(new Error("database is locked"));

    await expect(
      recordDiagnostic({ kind: "unhandled-error", source: "error", errorClass: "Error" })
    ).resolves.toBeUndefined();
  });

  it("stays out of SQL_EXPORT_TABLES and exported Backups", async () => {
    expect(SQL_EXPORT_TABLES.map((table) => table.name)).not.toContain("diagnostic_log");

    await recordDiagnostic({
      kind: "sync-item",
      entityType: "book",
      entityId: "diagnostic-marker-1",
      decision: "skipped",
    });
    const rows = await testDb.select<{ id: number }[]>("SELECT id FROM diagnostic_log");
    expect(rows).toHaveLength(1);

    const dump = new TextDecoder().decode(await testDb.exportData());
    expect(dump).not.toContain("diagnostic_log");
    expect(dump).not.toContain("diagnostic-marker-1");
  });
});
