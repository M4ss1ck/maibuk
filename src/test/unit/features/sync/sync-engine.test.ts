// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const mockGetDatabase = vi.hoisted(() => vi.fn());
const mockCreateBackupAdapter = vi.hoisted(() => vi.fn());
const mockSerializeBook = vi.hoisted(() => vi.fn());
const mockComputeChecksum = vi.hoisted(() => vi.fn());
const mockEncrypt = vi.hoisted(() => vi.fn());
const mockDecrypt = vi.hoisted(() => vi.fn());
const mockPushBookBlob = vi.hoisted(() => vi.fn());
const mockPullBookBlob = vi.hoisted(() => vi.fn());
const mockListRemoteBooks = vi.hoisted(() => vi.fn());
const mockListRemoteVersions = vi.hoisted(() => vi.fn());
const mockListObjects = vi.hoisted(() => vi.fn().mockResolvedValue([]));
const mockListDeletedObjects = vi.hoisted(() => vi.fn().mockResolvedValue([]));
const mockSoftDeleteObject = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const mockPushVersionBlob = vi.hoisted(() => vi.fn());
const mockPullVersionBlob = vi.hoisted(() => vi.fn());
const mockApplyBookSnapshot = vi.hoisted(() => vi.fn());
const mockSerializeNote = vi.hoisted(() => vi.fn());
const mockNormalizeNoteSnapshotForSync = vi.hoisted(() => vi.fn((json: string) => json));
const mockApplyNoteSnapshot = vi.hoisted(() => vi.fn());
const mockPushNoteBlob = vi.hoisted(() => vi.fn());
const mockPullNoteBlob = vi.hoisted(() => vi.fn());
const mockListObjectsByKey = vi.hoisted(() => vi.fn());
const mockListRemoteNotes = vi.hoisted(() => vi.fn());
const mockSerializeCanvas = vi.hoisted(() => vi.fn());
const mockApplyCanvasSnapshot = vi.hoisted(() => vi.fn());
const mockPushCanvasBlob = vi.hoisted(() => vi.fn());
const mockPullCanvasBlob = vi.hoisted(() => vi.fn());
const mockListRemoteCanvases = vi.hoisted(() => vi.fn());
const mockDeleteRemoteCanvas = vi.hoisted(() => vi.fn());
const mockListRemoteDeletedCanvases = vi.hoisted(() => vi.fn());
const mockRemoveLocalCanvas = vi.hoisted(() => vi.fn());
const mockDeleteRemoteBook = vi.hoisted(() => vi.fn());
const mockDeleteRemoteNote = vi.hoisted(() => vi.fn());
const mockRefreshAuth = vi.hoisted(() => vi.fn());
const mockSyncStoreGetState = vi.hoisted(() => vi.fn());
const mockSyncStoreSetState = vi.hoisted(() => vi.fn());
const mockCreateVersion = vi.hoisted(() => vi.fn());
const mockUseSettingsStoreGetState = vi.hoisted(() => vi.fn());
const mockSyncMetricsRows = vi.hoisted(() => vi.fn());
const mockListPendingTombstones = vi.hoisted(() => vi.fn());
const mockHasTombstone = vi.hoisted(() => vi.fn());
const mockGetTombstone = vi.hoisted(() => vi.fn());
const mockMarkTombstonePushed = vi.hoisted(() => vi.fn());
const mockEnsureGenericCollectionMigration = vi.hoisted(() => vi.fn());
const mockListRemoteDeletedBooks = vi.hoisted(() => vi.fn());
const mockListRemoteDeletedNotes = vi.hoisted(() => vi.fn());
const mockRemoveLocalBook = vi.hoisted(() => vi.fn());
const mockRemoveLocalNote = vi.hoisted(() => vi.fn());
const mockRecordDiagnostic = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("../../../../features/diagnostics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/diagnostics")>();
  return { ...actual, recordDiagnostic: mockRecordDiagnostic };
});

vi.mock("../../../../lib/db", () => ({
  getDatabase: mockGetDatabase,
}));

vi.mock("../../../../features/sync/serializer", () => ({
  serializeBook: mockSerializeBook,
  applyBookSnapshot: mockApplyBookSnapshot,
  serializeNote: mockSerializeNote,
  normalizeNoteSnapshotForSync: mockNormalizeNoteSnapshotForSync,
  applyNoteSnapshot: mockApplyNoteSnapshot,
  serializeCanvas: mockSerializeCanvas,
  applyCanvasSnapshot: mockApplyCanvasSnapshot,
  removeLocalBook: mockRemoveLocalBook,
  removeLocalNote: mockRemoveLocalNote,
  removeLocalCanvas: mockRemoveLocalCanvas,
}));

class FakeSyncCryptoError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

vi.mock("../../../../features/sync/crypto", () => ({
  computeChecksum: mockComputeChecksum,
  encrypt: mockEncrypt,
  decrypt: mockDecrypt,
  isSyncCryptoError: (error: unknown) => error instanceof FakeSyncCryptoError,
}));

vi.mock("../../../../features/sync/client", () => ({
  pushBookBlob: mockPushBookBlob,
  pullBookBlob: mockPullBookBlob,
  listRemoteBooks: mockListRemoteBooks,
  listRemoteVersions: mockListRemoteVersions,
  listObjects: mockListObjects,
  listDeletedObjects: mockListDeletedObjects,
  softDeleteObject: mockSoftDeleteObject,
  pushVersionBlob: mockPushVersionBlob,
  pullVersionBlob: mockPullVersionBlob,
  refreshAuth: mockRefreshAuth,
  pushNoteBlob: mockPushNoteBlob,
  pullNoteBlob: mockPullNoteBlob,
  listRemoteNotes: mockListRemoteNotes,
  listObjectsByKey: mockListObjectsByKey,
  pushCanvasBlob: mockPushCanvasBlob,
  pullCanvasBlob: mockPullCanvasBlob,
  listRemoteCanvases: mockListRemoteCanvases,
  deleteRemoteBook: mockDeleteRemoteBook,
  deleteRemoteNote: mockDeleteRemoteNote,
  deleteRemoteCanvas: mockDeleteRemoteCanvas,
  listRemoteDeletedBooks: mockListRemoteDeletedBooks,
  listRemoteDeletedNotes: mockListRemoteDeletedNotes,
  listRemoteDeletedCanvases: mockListRemoteDeletedCanvases,
}));

vi.mock("../../../../lib/platform", () => ({
  getOS: vi.fn().mockResolvedValue({ locale: vi.fn().mockResolvedValue("en-US") }),
  createBackup: mockCreateBackupAdapter,
}));

vi.mock("../../../../features/sync/store", () => ({
  useSyncStore: {
    getState: mockSyncStoreGetState,
    setState: mockSyncStoreSetState,
  },
}));

vi.mock("../../../../features/settings/store", () => ({
  useSettingsStore: {
    getState: mockUseSettingsStoreGetState,
    setState: vi.fn(),
  },
}));

vi.mock("../../../../features/versions/store", () => ({
  withVersionWrites: (work: () => Promise<unknown>) => work(),
  useVersionStore: {
    getState: () => ({ createVersion: mockCreateVersion }),
  },
}));

const mockBackupServiceCreateBackup = vi.hoisted(() => vi.fn());
const mockBackupServiceDeleteByTrigger = vi.hoisted(() => vi.fn());
vi.mock("../../../../features/backup/backup-service", () => ({
  BackupService: class {
    createBackup = mockBackupServiceCreateBackup;
    deleteByTrigger = mockBackupServiceDeleteByTrigger;
    pruneBackups = vi.fn();
  },
}));

vi.mock("../../../../features/metrics/metrics-sync", () => ({
  syncMetricsRows: mockSyncMetricsRows,
}));

vi.mock("../../../../features/sync/tombstones", () => ({
  listPendingTombstones: mockListPendingTombstones,
  hasTombstone: mockHasTombstone,
  getTombstone: mockGetTombstone,
  markTombstonePushed: mockMarkTombstonePushed,
  tombstoneId: (entityType: string, entityId: string) => `${entityType}:${entityId}`,
}));

vi.mock("../../../../features/sync/migration-reset", () => ({
  ensureGenericCollectionMigration: mockEnsureGenericCollectionMigration,
}));

const secondsNow = () => Math.floor(Date.now() / 1000);

function versionInsertStatements(executeAtomic: ReturnType<typeof vi.fn>) {
  return executeAtomic.mock.calls
    .flatMap((call) => call[0] as { sql: string; params: unknown[] }[])
    .filter((statement) => statement.sql.includes("INSERT OR IGNORE INTO book_versions"));
}

const {
  syncBook,
  syncAllBooks,
  syncSingleNote,
  isNoteOutOfSync,
  fetchRemoteNoteState,
  resetSyncEngineForTests,
  runBetweenSyncRuns,
  TutorialSyncBlockedError,
} = await import("@/features/sync/sync-engine");
const librarySwitch = await import("@/features/tutorial/library-switch");

mockListRemoteNotes.mockResolvedValue([]);

async function rowsByKey(_kind: string, key: string) {
  const live = (await mockListRemoteNotes()) as { noteId: string }[];
  const deleted = (await mockListRemoteDeletedNotes()) as { entityId: string }[];
  return [
    ...live.filter((row) => row.noteId === key).map((row) => ({ ...row, deleted: false })),
    ...deleted.filter((row) => row.entityId === key).map((row) => ({ ...row, deleted: true })),
  ];
}
mockListObjectsByKey.mockImplementation(rowsByKey);
mockSerializeNote.mockResolvedValue('{"note":{}}');
mockPushNoteBlob.mockResolvedValue(undefined);
mockPullNoteBlob.mockResolvedValue(null);
mockListRemoteCanvases.mockResolvedValue([]);
mockSerializeCanvas.mockResolvedValue('{"canvas":{}}');
mockPushCanvasBlob.mockResolvedValue(undefined);
mockPullCanvasBlob.mockResolvedValue(null);
mockDeleteRemoteCanvas.mockResolvedValue(undefined);
mockListRemoteDeletedCanvases.mockResolvedValue([]);
mockListPendingTombstones.mockResolvedValue([]);
mockHasTombstone.mockResolvedValue(false);
mockGetTombstone.mockResolvedValue(null);
mockDeleteRemoteBook.mockResolvedValue(undefined);
mockDeleteRemoteNote.mockResolvedValue(undefined);
mockMarkTombstonePushed.mockResolvedValue(undefined);
mockListRemoteDeletedBooks.mockResolvedValue([]);
mockListRemoteDeletedNotes.mockResolvedValue([]);

beforeEach(() => {
  mockListRemoteDeletedBooks.mockResolvedValue([]);
  mockListRemoteDeletedNotes.mockResolvedValue([]);
  mockListRemoteDeletedCanvases.mockResolvedValue([]);
  mockListPendingTombstones.mockResolvedValue([]);
  mockHasTombstone.mockResolvedValue(false);
  mockGetTombstone.mockResolvedValue(null);
  mockDeleteRemoteBook.mockResolvedValue(undefined);
  mockDeleteRemoteNote.mockResolvedValue(undefined);
  mockMarkTombstonePushed.mockResolvedValue(undefined);
});

describe("syncBook — timestamp fix", () => {
  const mockDb = {
    select: vi.fn(),
    execute: vi.fn(),
    executeAtomic: vi.fn().mockResolvedValue(undefined),
  };
  const noopConflict = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncEngineForTests();
    mockGetDatabase.mockResolvedValue(mockDb);
    mockCreateBackupAdapter.mockResolvedValue({
      saveBackup: vi.fn(),
      listBackups: vi.fn().mockResolvedValue([]),
      readBackup: vi.fn(),
      deleteBackup: vi.fn(),
    });
    mockBackupServiceCreateBackup.mockResolvedValue("mock-backup.sql");
    mockSerializeBook.mockResolvedValue('{"book":{}}');
    mockComputeChecksum.mockResolvedValue("local-checksum");
    mockEncrypt.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: false } });
    mockCreateVersion.mockResolvedValue(null);
    mockListRemoteVersions.mockResolvedValue([]);
    mockPushVersionBlob.mockResolvedValue(undefined);
    mockPullVersionBlob.mockResolvedValue(null);
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 5000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      if (sql.includes("book_versions")) return [];
      return [];
    });
    mockDb.execute.mockResolvedValue({ rowsAffected: 1 });
  });

  it("uses MAX of book and chapter updated_at for local timestamp", async () => {
    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 3000 },
    ]);

    await syncBook("book-1", "pass", noopConflict);

    expect(mockPushBookBlob).toHaveBeenCalled();
    expect(mockPullBookBlob).not.toHaveBeenCalled();
  });

  it("records a sync-run diagnostic scoped to books with item counts", async () => {
    mockListRemoteBooks.mockResolvedValue([]);

    await syncBook("book-1", "pass", noopConflict);

    expect(mockRecordDiagnostic).toHaveBeenCalledWith({
      kind: "sync-run",
      trigger: "manual",
      scope: "books",
      direction: "bidirectional",
      outcome: "ok",
      counts: { pushed: 1, pulled: 0, conflicts: 0, deferred: 0, errors: 0 },
    });
  });

  it("calls onConflict when remote is newer", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);
    noopConflict.mockResolvedValue("cancel");

    const result = await syncBook("book-1", "pass", noopConflict);

    expect(noopConflict).toHaveBeenCalled();
    expect(result).toEqual({ outcome: "cancelled", action: "cancelled" });
  });

  it("pulls and applies remote data when user chooses pull", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);
    noopConflict.mockResolvedValue("pull");
    mockPullBookBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
      checksum: "remote-checksum",
    });
    mockDecrypt.mockResolvedValue('{"book":{"id":"book-1"}}');

    const result = await syncBook("book-1", "pass", noopConflict);

    expect(result).toEqual({ outcome: "success", action: "pulled" });
    expect(mockApplyBookSnapshot).toHaveBeenCalled();
    expect(mockPushBookBlob).not.toHaveBeenCalled();
  });

  it("calls onConflict when timestamps are equal but checksums differ", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 3000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 3000 },
    ]);
    noopConflict.mockResolvedValue("push");

    await syncBook("book-1", "pass", noopConflict);

    expect(noopConflict).toHaveBeenCalled();
    expect(mockPushBookBlob).toHaveBeenCalled();
  });

  it("serializes concurrent syncs in FIFO order instead of rejecting", async () => {
    let resolveConflict: ((choice: "push" | "pull" | "cancel") => void) | null = null;
    const blockedConflict = vi.fn(
      () =>
        new Promise<"push" | "pull" | "cancel">((resolve) => {
          resolveConflict = resolve;
        })
    );
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "different", updatedAt: 5000 },
      { bookId: "book-2", checksum: "different", updatedAt: 5000 },
    ]);

    const firstSync = syncBook("book-1", "pass", blockedConflict);

    await vi.waitFor(() => expect(blockedConflict).toHaveBeenCalledTimes(1));

    const secondOnConflict = vi.fn().mockResolvedValue("cancel");
    const secondSync = syncBook("book-2", "pass", secondOnConflict);

    const release = vi.fn((choice: "cancel") => {
      (resolveConflict as unknown as (c: "cancel") => void)(choice);
    });
    release("cancel");
    const [firstResult, secondResult] = await Promise.all([firstSync, secondSync]);
    expect(mockBackupServiceCreateBackup.mock.invocationCallOrder[1]).toBeGreaterThan(
      release.mock.invocationCallOrder[0]
    );
    expect(firstResult).toEqual({ outcome: "cancelled", action: "cancelled" });
    expect(secondResult).toEqual({ outcome: "cancelled", action: "cancelled" });
    expect(mockBackupServiceCreateBackup).toHaveBeenCalledTimes(2);
    expect(secondOnConflict).toHaveBeenCalled();
  });

  it("rethrows a spec-friendly error when the pre-sync backup fails", async () => {
    mockBackupServiceCreateBackup.mockRejectedValue(new Error("disk full"));

    await expect(syncBook("book-1", "pass", noopConflict)).rejects.toThrow(
      "Could not create a safety backup. Sync aborted. Free up disk space and try again."
    );

    expect(mockRecordDiagnostic).toHaveBeenCalledWith({
      kind: "backup-failure",
      trigger: "pre-sync",
      errorClass: "Error",
    });
    expect(mockPushBookBlob).not.toHaveBeenCalled();
    expect(mockPullBookBlob).not.toHaveBeenCalled();
  });
});

describe("syncAllBooks — truthful outcomes", () => {
  const mockDb = {
    select: vi.fn(),
    execute: vi.fn(),
    executeAtomic: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncEngineForTests();
    mockGetDatabase.mockResolvedValue(mockDb);
    mockCreateBackupAdapter.mockResolvedValue({
      saveBackup: vi.fn(),
      listBackups: vi.fn().mockResolvedValue([]),
      readBackup: vi.fn(),
      deleteBackup: vi.fn(),
    });
    mockBackupServiceCreateBackup.mockResolvedValue("mock-backup.sql");
    mockSerializeBook.mockResolvedValue('{"book":{}}');
    mockComputeChecksum.mockResolvedValue("local-checksum");
    mockEncrypt.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });
    mockCreateVersion.mockResolvedValue(null);
    mockListRemoteVersions.mockResolvedValue([]);
    mockPushVersionBlob.mockResolvedValue(undefined);
    mockPullVersionBlob.mockResolvedValue(null);
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) {
        return [
          { id: "book-1", updated_at: 5000 },
          { id: "book-2", updated_at: 1000 },
        ];
      }
      if (sql.includes("SELECT title") && sql.includes("book-2")) {
        return [{ title: "Book Two" }];
      }
      if (sql.includes("book_versions")) return [];
      return [];
    });
    mockDb.execute.mockResolvedValue({ rowsAffected: 1 });
  });

  it("returns cancelled when the first conflict is cancelled before any sync work lands", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) {
        return [{ id: "book-2", updated_at: 1000 }];
      }
      if (sql.includes("SELECT title")) {
        return [{ title: "Book Two" }];
      }
      return [];
    });
    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-2", checksum: "remote-checksum", updatedAt: 5000 },
    ]);

    const result = await syncAllBooks("pass", vi.fn().mockResolvedValue("cancel"));

    expect(result.outcome).toBe("cancelled");
    expect(result.actions).toEqual(["cancelled"]);
    expect(mockPushBookBlob).not.toHaveBeenCalled();
    expect(mockPullBookBlob).not.toHaveBeenCalled();
  });

  it("returns partial when cancellation happens after earlier books synced", async () => {
    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-one", updatedAt: 3000 },
      { bookId: "book-2", checksum: "remote-two", updatedAt: 5000 },
    ]);

    const onConflict = vi.fn().mockResolvedValue("cancel");
    const result = await syncAllBooks("pass", onConflict);

    expect(result.outcome).toBe("partial");
    expect(result.actions).toEqual(["pushed", "cancelled"]);
    expect(mockPushBookBlob).toHaveBeenCalledTimes(1);
    expect(onConflict).toHaveBeenCalledTimes(1);
  });

  it("recreates the configured backup service for each sync invocation", async () => {
    mockListRemoteBooks.mockResolvedValue([]);

    await syncBook("book-1", "pass", vi.fn());
    await syncAllBooks("pass", vi.fn());

    expect(mockCreateBackupAdapter).toHaveBeenCalledTimes(2);
    expect(mockBackupServiceCreateBackup).toHaveBeenCalledTimes(2);
  });

  it("rethrows the spec-friendly error when the batch pre-sync backup fails", async () => {
    mockBackupServiceCreateBackup.mockRejectedValue(new Error("quota exceeded"));

    await expect(syncAllBooks("pass", vi.fn())).rejects.toThrow(
      "Could not create a safety backup. Sync aborted. Free up disk space and try again."
    );
  });

  it("proceeds with the sync when the local database is empty (BACKUP_EMPTY) on a fresh device whose first sync is a pull with nothing to dump", async () => {
    mockBackupServiceCreateBackup.mockRejectedValue(new Error("BACKUP_EMPTY"));
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [];
      if (sql.includes("book_versions")) return [];
      return [];
    });
    mockListRemoteBooks.mockResolvedValue([
      {
        remoteId: "book-remote-id",
        bookId: "book-remote",
        checksum: "remote-checksum",
        updatedAt: 5000,
      },
    ]);
    mockPullBookBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
      checksum: "remote-checksum",
    });
    mockDecrypt.mockResolvedValue('{"book":{"id":"book-remote"},"chapters":[]}');

    const result = await syncAllBooks("pass", vi.fn());

    expect(result.outcome).toBe("success");
    expect(result.actions).toEqual(["pulled"]);
    expect(mockPullBookBlob).toHaveBeenCalledWith("book-remote", "book-remote-id");
  });
});

describe("syncAllBooks — scoped direction and deletion safety", () => {
  const mockDb = {
    select: vi.fn(),
    execute: vi.fn(),
    executeAtomic: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncEngineForTests();
    mockGetDatabase.mockResolvedValue(mockDb);
    mockCreateBackupAdapter.mockResolvedValue({
      saveBackup: vi.fn(),
      listBackups: vi.fn().mockResolvedValue([]),
      readBackup: vi.fn(),
      deleteBackup: vi.fn(),
    });
    mockBackupServiceCreateBackup.mockResolvedValue("mock-backup.sql");
    mockSerializeBook.mockResolvedValue('{"book":{}}');
    mockSerializeNote.mockResolvedValue('{"note":{}}');
    mockComputeChecksum.mockResolvedValue("local-checksum");
    mockEncrypt.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mockDecrypt.mockResolvedValue('{"book":{"id":"remote-book"},"chapters":[]}');
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: false } });
    mockCreateVersion.mockResolvedValue(null);
    mockListRemoteVersions.mockResolvedValue([]);
    mockPushVersionBlob.mockResolvedValue(undefined);
    mockPullVersionBlob.mockResolvedValue(null);
    mockListRemoteBooks.mockResolvedValue([]);
    mockListRemoteNotes.mockResolvedValue([]);
    mockPushBookBlob.mockResolvedValue(undefined);
    mockPullBookBlob.mockResolvedValue(null);
    mockPushNoteBlob.mockResolvedValue(undefined);
    mockPullNoteBlob.mockResolvedValue(null);
    mockListPendingTombstones.mockResolvedValue([]);
    mockHasTombstone.mockResolvedValue(false);
    mockDeleteRemoteBook.mockResolvedValue(undefined);
    mockDeleteRemoteNote.mockResolvedValue(undefined);
    mockMarkTombstonePushed.mockResolvedValue(undefined);
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [{ id: "book-1", updated_at: 5000 }];
      if (sql.includes("FROM notes")) return [{ id: "note-1", updated_at: 5000 }];
      if (sql.includes("book_versions")) return [];
      return [];
    });
    mockDb.execute.mockResolvedValue({ rowsAffected: 1 });
  });

  it("pull-only never pushes local-only books", async () => {
    await syncAllBooks("pass", vi.fn(), {
      scope: "books",
      direction: "pull",
    });

    expect(mockPushBookBlob).not.toHaveBeenCalled();
    expect(mockPushVersionBlob).not.toHaveBeenCalled();
  });

  it("emits operation log entries from the engine", async () => {
    const onLog = vi.fn();

    await syncAllBooks("pass", vi.fn(), {
      scope: "books",
      direction: "bidirectional",
      onLog,
    });

    expect(onLog).toHaveBeenCalledWith(expect.objectContaining({ event: "backup" }));
    expect(onLog).toHaveBeenCalledWith(
      expect.objectContaining({ event: "push", entityType: "book", entityId: "book-1" })
    );
  });

  it("records a sync-run diagnostic with item counts", async () => {
    await syncAllBooks("pass", vi.fn(), {
      scope: "books",
      direction: "bidirectional",
    });

    expect(mockRecordDiagnostic).toHaveBeenCalledWith({
      kind: "sync-run",
      trigger: "manual",
      scope: "books",
      direction: "bidirectional",
      outcome: "ok",
      counts: { pushed: 1, pulled: 0, conflicts: 0, deferred: 0, errors: 0 },
    });
  });

  it("notes scope does not list or sync books", async () => {
    await syncAllBooks("pass", vi.fn(), {
      scope: "notes",
      direction: "bidirectional",
    });

    expect(mockListRemoteBooks).not.toHaveBeenCalled();
    expect(mockSerializeBook).not.toHaveBeenCalled();
    expect(mockListRemoteNotes).toHaveBeenCalled();
    expect(mockPushNoteBlob).toHaveBeenCalled();
  });

  it("skips remote-only books that have a local tombstone", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [];
      if (sql.includes("book_versions")) return [];
      return [];
    });
    mockListRemoteBooks.mockResolvedValue([
      { bookId: "deleted-book", checksum: "remote", updatedAt: 5000 },
    ]);
    mockGetTombstone.mockImplementation(async (entityType: string, entityId: string) => {
      return entityType === "book" && entityId === "deleted-book"
        ? {
            id: "book:deleted-book",
            entityType: "book",
            entityId: "deleted-book",
            title: "Deleted Draft",
            deletedAt: 1000,
            confirmedAt: null,
            pushedAt: null,
          }
        : null;
    });

    const result = await syncAllBooks("pass", vi.fn(), {
      scope: "books",
      direction: "bidirectional",
    });

    expect(result.actions).toEqual(["skipped"]);
    expect(mockPullBookBlob).not.toHaveBeenCalled();
    expect(mockApplyBookSnapshot).not.toHaveBeenCalled();
  });

  it("returns pending deletions and does not delete remote rows until confirmed", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [];
      if (sql.includes("book_versions")) return [];
      return [];
    });
    mockListPendingTombstones.mockResolvedValue([
      {
        id: "book:book-1",
        entityType: "book",
        entityId: "book-1",
        title: "Deleted Draft",
        deletedAt: 1000,
        confirmedAt: null,
        pushedAt: null,
      },
    ]);

    const result = await syncAllBooks("pass", vi.fn(), {
      scope: "books",
      direction: "bidirectional",
    });

    expect(result.outcome).toBe("partial");
    expect(result.pendingDeletions).toEqual([
      {
        id: "book:book-1",
        entityType: "book",
        entityId: "book-1",
        title: "Deleted Draft",
        deletedAt: 1000,
      },
    ]);
    expect(mockDeleteRemoteBook).not.toHaveBeenCalled();
  });

  it("pushes confirmed book and note tombstones as remote deletes", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [];
      if (sql.includes("FROM notes")) return [];
      if (sql.includes("book_versions")) return [];
      return [];
    });
    mockListPendingTombstones.mockResolvedValue([
      {
        id: "book:book-1",
        entityType: "book",
        entityId: "book-1",
        title: "Deleted Draft",
        deletedAt: 1000,
        confirmedAt: 1100,
        pushedAt: null,
      },
      {
        id: "note:note-1",
        entityType: "note",
        entityId: "note-1",
        title: "Deleted Note",
        deletedAt: 1001,
        confirmedAt: 1100,
        pushedAt: null,
      },
    ]);

    const result = await syncAllBooks("pass", vi.fn(), {
      scope: "all",
      direction: "push",
      confirmedDeletionIds: ["book:book-1", "note:note-1"],
    });

    expect(result.pendingDeletions).toBeUndefined();
    expect(mockDeleteRemoteBook).toHaveBeenCalledWith("book-1");
    expect(mockDeleteRemoteNote).toHaveBeenCalledWith("note-1");
    expect(mockMarkTombstonePushed).toHaveBeenCalledWith("book", "book-1");
    expect(mockMarkTombstonePushed).toHaveBeenCalledWith("note", "note-1");
  });
});

describe("the Tutorial Library (ADR 0008)", () => {
  afterEach(() => {
    librarySwitch.resetLibrarySwitchForTests();
  });

  it("refuses every run that would start while the Tutorial Library is active", async () => {
    mockEnsureGenericCollectionMigration.mockClear();
    librarySwitch.activateTutorialDatabase({} as never);

    await expect(syncAllBooks("pass", vi.fn())).rejects.toBeInstanceOf(TutorialSyncBlockedError);
    await expect(syncBook("tutorial-book-novel", "pass", vi.fn())).rejects.toBeInstanceOf(
      TutorialSyncBlockedError
    );
    await expect(syncSingleNote("tutorial-note-research", "pass", vi.fn())).rejects.toBeInstanceOf(
      TutorialSyncBlockedError
    );
    expect(mockEnsureGenericCollectionMigration).not.toHaveBeenCalled();
  });

  it("checks the switch when the queued run starts, not when it was requested", async () => {
    let releaseSwitch!: () => void;
    const switching = runBetweenSyncRuns(
      () =>
        new Promise<void>((resolve) => {
          releaseSwitch = resolve;
        })
    );
    const queued = syncAllBooks("pass", vi.fn());
    await vi.waitFor(() => expect(releaseSwitch).toBeTypeOf("function"));
    librarySwitch.activateTutorialDatabase({} as never);
    releaseSwitch();
    await switching;

    await expect(queued).rejects.toBeInstanceOf(TutorialSyncBlockedError);
  });
});

describe("ensureAuth — pre-sync auth guard", () => {
  const mockDb = {
    select: vi.fn(),
    execute: vi.fn(),
    executeAtomic: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncEngineForTests();
    mockGetDatabase.mockResolvedValue(mockDb);
    mockCreateBackupAdapter.mockResolvedValue({
      saveBackup: vi.fn(),
      listBackups: vi.fn().mockResolvedValue([]),
      readBackup: vi.fn(),
      deleteBackup: vi.fn(),
    });
    mockBackupServiceCreateBackup.mockResolvedValue("mock-backup.sql");
    mockSerializeBook.mockResolvedValue('{"book":{}}');
    mockComputeChecksum.mockResolvedValue("local-checksum");
    mockEncrypt.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: false } });
    mockCreateVersion.mockResolvedValue(null);
    mockListRemoteVersions.mockResolvedValue([]);
    mockPushVersionBlob.mockResolvedValue(undefined);
    mockPullVersionBlob.mockResolvedValue(null);
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 5000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      if (sql.includes("GROUP BY b.id")) return [{ id: "book-1", updated_at: 5000 }];
      if (sql.includes("book_versions")) return [];
      return [];
    });
    mockDb.execute.mockResolvedValue({ rowsAffected: 1 });
  });

  it("skips refresh when authVerified is true", async () => {
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });

    await syncBook("book-1", "pass", vi.fn());

    expect(mockRefreshAuth).not.toHaveBeenCalled();
  });

  it("calls refreshAuth when authVerified is false and succeeds", async () => {
    mockSyncStoreGetState.mockReturnValue({ authVerified: false });
    mockRefreshAuth.mockResolvedValue({
      email: "user@test.com",
      token: "new-token",
    });

    await syncBook("book-1", "pass", vi.fn());

    expect(mockRefreshAuth).toHaveBeenCalled();
    expect(mockSyncStoreSetState).toHaveBeenCalledWith(
      expect.objectContaining({ authVerified: true })
    );
  });

  it("throws sync.sessionExpired on 401 and clears auth state", async () => {
    mockSyncStoreGetState.mockReturnValue({ authVerified: false });
    const error = new Error("Token expired");
    (error as { status?: number }).status = 401;
    mockRefreshAuth.mockRejectedValue(error);

    await expect(syncBook("book-1", "pass", vi.fn())).rejects.toThrow("sync.sessionExpired");
    expect(mockSyncStoreSetState).toHaveBeenCalledWith(
      expect.objectContaining({
        authStatus: "logged-out",
        authVerified: false,
      })
    );
  });

  it("rethrows network errors without clearing auth state", async () => {
    mockSyncStoreGetState.mockReturnValue({ authVerified: false });
    mockRefreshAuth.mockRejectedValue(new Error("Failed to fetch"));

    await expect(syncBook("book-1", "pass", vi.fn())).rejects.toThrow("Failed to fetch");
    expect(mockSyncStoreSetState).not.toHaveBeenCalledWith(
      expect.objectContaining({ authStatus: "logged-out" })
    );
  });

  it("ensureAuth guard also runs in syncAllBooks", async () => {
    mockSyncStoreGetState.mockReturnValue({ authVerified: false });
    mockRefreshAuth.mockResolvedValue({
      email: "user@test.com",
      token: "new-token",
    });

    await syncAllBooks("pass", vi.fn());

    expect(mockRefreshAuth).toHaveBeenCalled();
  });

  it("renews a verified token that is about to expire before syncing", async () => {
    const { buildTestJwt } = await import("@/test/support/jwt");
    mockSyncStoreGetState.mockReturnValue({
      authVerified: true,
      authToken: buildTestJwt(Date.now() + 60 * 60 * 1000),
      authRefreshedAt: Date.now() - 6 * 24 * 60 * 60 * 1000,
    });
    mockRefreshAuth.mockResolvedValue({ email: "user@test.com", token: "renewed" });

    await syncBook("book-1", "pass", vi.fn());

    expect(mockRefreshAuth).toHaveBeenCalledTimes(1);
    expect(mockSyncStoreSetState).toHaveBeenCalledWith(
      expect.objectContaining({ authToken: "renewed", authRefreshedAt: expect.any(Number) })
    );
  });

  it("skips renewal for a fresh, recently renewed token", async () => {
    const { buildTestJwt } = await import("@/test/support/jwt");
    mockSyncStoreGetState.mockReturnValue({
      authVerified: true,
      authToken: buildTestJwt(Date.now() + 7 * 24 * 60 * 60 * 1000),
      authRefreshedAt: Date.now() - 60_000,
    });

    await syncBook("book-1", "pass", vi.fn());

    expect(mockRefreshAuth).not.toHaveBeenCalled();
  });
});

describe("syncVersions — pure union", () => {
  const mockDb = {
    select: vi.fn(),
    execute: vi.fn(),
    executeAtomic: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncEngineForTests();
    mockGetDatabase.mockResolvedValue(mockDb);
    mockCreateBackupAdapter.mockResolvedValue({
      saveBackup: vi.fn(),
      listBackups: vi.fn().mockResolvedValue([]),
      readBackup: vi.fn(),
      deleteBackup: vi.fn(),
    });
    mockBackupServiceCreateBackup.mockResolvedValue("mock-backup.sql");
    mockSerializeBook.mockResolvedValue('{"book":{}}');
    mockComputeChecksum.mockResolvedValue("local-checksum");
    mockEncrypt.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: false } });
    mockCreateVersion.mockResolvedValue(null);
    mockListRemoteVersions.mockResolvedValue([]);
    mockPushVersionBlob.mockResolvedValue(undefined);
    mockPullVersionBlob.mockResolvedValue(null);
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      if (sql.includes("GROUP BY b.id")) return [{ id: "book-1", updated_at: 1000 }];
      return [];
    });
    mockDb.execute.mockResolvedValue({ rowsAffected: 1 });
  });

  it("pushes only local-only versions and pulls only remote-only versions", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("format = ?")) return [];
      if (sql.includes("book_versions")) {
        return [
          {
            id: "ver-local",
            checksum: "chk-local",
            name: "Local",
            trigger_type: "manual",
            created_at: 1000,
            word_count: 500,
            snapshot: "{}",
          },
        ];
      }
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteVersions.mockResolvedValue([
      {
        remoteId: "rem-1",
        versionId: "ver-remote",
        bookId: "book-1",
        checksum: "chk-remote",
        name: "Remote",
        triggerType: "manual",
        createdAt: 2000,
        wordCount: 600,
      },
    ]);
    mockPullVersionBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
    });
    mockDecrypt.mockResolvedValue('{"book":{},"chapters":[]}');
    mockComputeChecksum.mockResolvedValueOnce("local-checksum");

    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);

    const onConflict = vi.fn().mockResolvedValue("pull");
    mockPullBookBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
      checksum: "remote-checksum",
    });

    await syncBook("book-1", "pass", onConflict);

    expect(mockPushVersionBlob).toHaveBeenCalledTimes(1);
    expect(mockPushVersionBlob).toHaveBeenCalledWith(
      expect.objectContaining({ versionId: "ver-local" }),
      expect.any(Blob)
    );

    expect(mockPullVersionBlob).toHaveBeenCalledWith("rem-1");
    expect(versionInsertStatements(mockDb.executeAtomic)[0]?.params).toContain("ver-remote");
  });

  it("does not push or pull when version is present on both sides", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("format = ?")) return [];
      if (sql.includes("book_versions")) {
        return [
          {
            id: "ver-shared",
            checksum: "chk-shared",
            name: "Shared",
            trigger_type: "manual",
            created_at: 1000,
            word_count: 500,
            snapshot: "{}",
          },
        ];
      }
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteVersions.mockResolvedValue([
      {
        remoteId: "rem-1",
        versionId: "ver-shared",
        bookId: "book-1",
        checksum: "chk-shared",
        name: "Shared",
        triggerType: "manual",
        createdAt: 1000,
        wordCount: 500,
      },
    ]);

    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);

    const onConflict = vi.fn().mockResolvedValue("cancel");
    await syncBook("book-1", "pass", onConflict);

    expect(mockPushVersionBlob).not.toHaveBeenCalled();
    expect(mockPullVersionBlob).not.toHaveBeenCalled();
  });

  it("inserts pulled version with metadata from RemoteVersionMeta", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("book_versions")) return [];
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteVersions.mockResolvedValue([
      {
        remoteId: "rem-1",
        versionId: "ver-remote",
        bookId: "book-1",
        checksum: "chk-remote",
        name: "Remote Draft",
        triggerType: "manual",
        createdAt: 2000,
        wordCount: 600,
      },
    ]);
    mockPullVersionBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
    });
    mockDecrypt.mockResolvedValue('{"book":{"title":"Remote"},"chapters":[]}');
    mockComputeChecksum.mockResolvedValueOnce("local-checksum");

    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);

    const onConflict = vi.fn().mockResolvedValue("pull");
    mockPullBookBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
      checksum: "remote-checksum",
    });

    await syncBook("book-1", "pass", onConflict);

    const insertCall = versionInsertStatements(mockDb.executeAtomic)[0];
    expect(insertCall).toBeDefined();
    expect(insertCall!.params.at(-1)).toBe("split");
    expect(insertCall!.params).toEqual(
      expect.arrayContaining(["ver-remote", "book-1", "Remote Draft", "manual", 2000, 600])
    );
  });

  it("inserts a successfully decrypted version without re-verifying its checksum, which is a content hash of the snapshot rather than the raw blob", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("book_versions")) return [];
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteVersions.mockResolvedValue([
      {
        remoteId: "rem-1",
        versionId: "ver-remote",
        bookId: "book-1",
        checksum: "chk-remote",
        name: null,
        triggerType: "auto-idle",
        createdAt: secondsNow(),
        wordCount: 600,
      },
    ]);
    mockPullVersionBlob.mockResolvedValue({ data: new Uint8Array([1, 2, 3]) });
    mockDecrypt.mockResolvedValue('{"book":{},"chapters":[]}');
    mockComputeChecksum.mockResolvedValue("does-not-match-chk-remote");

    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);
    const onConflict = vi.fn().mockResolvedValue("pull");
    mockPullBookBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
      checksum: "remote-checksum",
    });

    await syncBook("book-1", "pass", onConflict);

    const insertCall = versionInsertStatements(mockDb.executeAtomic)[0];
    expect(insertCall).toBeDefined();
    expect(insertCall!.params.at(-1)).toBe("split");
    expect(insertCall!.params).toEqual(expect.arrayContaining(["ver-remote", "chk-remote"]));
  });

  it("skips a version that fails to decrypt and continues syncing", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("book_versions")) return [];
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteVersions.mockResolvedValue([
      {
        remoteId: "rem-bad",
        versionId: "ver-bad",
        bookId: "book-1",
        checksum: "chk-bad",
        name: null,
        triggerType: "auto-idle",
        createdAt: secondsNow(),
        wordCount: 600,
      },
    ]);
    mockPullVersionBlob.mockResolvedValue({ data: new Uint8Array([9]) });
    mockDecrypt.mockRejectedValue(new Error("corrupt blob"));

    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 500 },
    ]);
    const onConflict = vi.fn();

    const result = await syncBook("book-1", "pass", onConflict);
    expect(result.outcome).toBe("success");

    const insertCall = versionInsertStatements(mockDb.executeAtomic)[0];
    expect(insertCall).toBeUndefined();
  });

  it("re-throws when a version fails to decrypt due to an invalid passphrase", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("book_versions")) return [];
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteVersions.mockResolvedValue([
      {
        remoteId: "rem-1",
        versionId: "ver-remote",
        bookId: "book-1",
        checksum: "chk-remote",
        name: null,
        triggerType: "auto-idle",
        createdAt: secondsNow(),
        wordCount: 600,
      },
    ]);
    mockPullVersionBlob.mockResolvedValue({ data: new Uint8Array([1, 2, 3]) });
    mockDecrypt.mockRejectedValue(new FakeSyncCryptoError("INVALID_PASSPHRASE", "bad passphrase"));

    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 500 },
    ]);
    const onConflict = vi.fn();

    await expect(syncBook("book-1", "pass", onConflict)).rejects.toThrow("bad passphrase");
  });

  it("creates pre-sync version before applyBookSnapshot on a conflict-resolved pull", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });
    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);

    const onConflict = vi.fn().mockResolvedValue("pull");
    mockPullBookBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
      checksum: "remote-checksum",
    });
    mockDecrypt.mockResolvedValue('{"book":{"id":"book-1"}}');

    await syncBook("book-1", "pass", onConflict);

    const preSyncCall = mockCreateVersion.mock.calls.find(
      (call) => call[0].triggerType === "pre-sync"
    );
    expect(preSyncCall).toBeDefined();
    expect(mockApplyBookSnapshot).toHaveBeenCalled();
  });

  it("stamps synced_at on pushed versions", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("format = ?")) return [];
      if (sql.includes("book_versions")) {
        return [
          {
            id: "ver-local",
            checksum: "chk-local",
            name: null,
            trigger_type: "manual",
            created_at: 1000,
            word_count: 500,
            snapshot: "{}",
          },
        ];
      }
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      return [];
    });

    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);

    const onConflict = vi.fn().mockResolvedValue("pull");
    mockPullBookBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
      checksum: "remote-checksum",
    });
    mockDecrypt.mockResolvedValue('{"book":{"id":"book-1"}}');

    await syncBook("book-1", "pass", onConflict);

    const updateCall = mockDb.execute.mock.calls.find((call) =>
      (call[0] as string).includes("UPDATE book_versions SET synced_at")
    );
    expect(updateCall).toBeDefined();
    expect(updateCall![1]).toEqual(expect.arrayContaining(["ver-local"]));
  });
});

describe("syncMetrics — engine integration", () => {
  const mockDb = {
    select: vi.fn(),
    execute: vi.fn(),
    executeAtomic: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncEngineForTests();
    mockGetDatabase.mockResolvedValue(mockDb);
    mockCreateBackupAdapter.mockResolvedValue({
      saveBackup: vi.fn(),
      listBackups: vi.fn().mockResolvedValue([]),
      readBackup: vi.fn(),
      deleteBackup: vi.fn(),
    });
    mockBackupServiceCreateBackup.mockResolvedValue("mock-backup.sql");
    mockSerializeBook.mockResolvedValue('{"book":{}}');
    mockComputeChecksum.mockResolvedValue("local-checksum");
    mockEncrypt.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: false } });
    mockCreateVersion.mockResolvedValue(null);
    mockListRemoteVersions.mockResolvedValue([]);
    mockPushVersionBlob.mockResolvedValue(undefined);
    mockPullVersionBlob.mockResolvedValue(null);
    mockSyncMetricsRows.mockResolvedValue(undefined);
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Test Book" }];
      if (sql.includes("GROUP BY b.id")) return [{ id: "book-1", updated_at: 1000 }];
      if (sql.includes("book_versions")) return [];
      return [];
    });
    mockDb.execute.mockResolvedValue({ rowsAffected: 1 });
  });

  it("skips metrics sync when syncMetrics is disabled", async () => {
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: false } });
    mockListRemoteBooks.mockResolvedValue([]);

    await syncBook("book-1", "pass", vi.fn());

    expect(mockSyncMetricsRows).not.toHaveBeenCalled();
  });

  it("delegates to syncMetricsRows when sync is enabled", async () => {
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: true } });
    mockListRemoteBooks.mockResolvedValue([]);

    await syncBook("book-1", "pass", vi.fn());

    expect(mockSyncMetricsRows).toHaveBeenCalledWith("pass", expect.any(Function));
  });

  it("runs metrics sync in syncAllBooks path when enabled", async () => {
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: true } });
    mockListRemoteBooks.mockResolvedValue([]);

    await syncAllBooks("pass", vi.fn());

    expect(mockSyncMetricsRows).toHaveBeenCalledWith("pass", expect.any(Function));
  });

  it("runs metrics sync even on cancelled syncAllBooks (partial outcome)", async () => {
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: true } });
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [{ id: "book-2", updated_at: 1000 }];
      if (sql.includes("SELECT title")) return [{ title: "Book Two" }];
      return [];
    });
    mockListRemoteBooks.mockResolvedValue([
      { bookId: "book-2", checksum: "remote-checksum", updatedAt: 5000 },
    ]);

    const result = await syncAllBooks("pass", vi.fn().mockResolvedValue("cancel"));

    expect(result.outcome).toBe("cancelled");
    expect(mockSyncMetricsRows).toHaveBeenCalledWith("pass", expect.any(Function));
  });

  it("runs cutover reset before metrics in syncBook", async () => {
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: true } });
    mockListRemoteBooks.mockResolvedValue([]);

    await syncBook("book-1", "pass", vi.fn());

    expect(mockEnsureGenericCollectionMigration).toHaveBeenCalled();
  });

  it("runs the cutover reset but leaves metrics to wider syncs in syncSingleNote", async () => {
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: true } });
    mockListRemoteNotes.mockResolvedValue([]);
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("updated_at") && sql.includes("FROM notes")) return [{ updated_at: 5000 }];
      if (sql.includes("SELECT title FROM notes")) return [{ title: "My Note" }];
      return [];
    });
    mockSerializeNote.mockResolvedValue('{"note":{"id":"note-1"}}');

    await syncSingleNote("note-1", "pass", vi.fn());

    expect(mockEnsureGenericCollectionMigration).toHaveBeenCalled();
    expect(mockSyncMetricsRows).not.toHaveBeenCalled();
  });
});

describe("syncAllNotes — note sync parity with books", () => {
  const mockDb = {
    select: vi.fn(),
    execute: vi.fn(),
    executeAtomic: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncEngineForTests();
    mockGetDatabase.mockResolvedValue(mockDb);
    mockCreateBackupAdapter.mockResolvedValue({
      saveBackup: vi.fn(),
      listBackups: vi.fn().mockResolvedValue([]),
      readBackup: vi.fn(),
      deleteBackup: vi.fn(),
    });
    mockBackupServiceCreateBackup.mockResolvedValue("mock-backup.sql");
    mockComputeChecksum.mockResolvedValue("local-checksum");
    mockEncrypt.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: false } });
    mockListRemoteBooks.mockResolvedValue([]);
    mockListRemoteNotes.mockResolvedValue([]);
    mockSerializeNote.mockResolvedValue('{"note":{"id":"note-1"}}');
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [];
      if (sql.includes("FROM notes") && sql.includes("updated_at")) {
        return [{ id: "note-1", updated_at: 5000 }];
      }
      if (sql.includes("SELECT title FROM notes")) return [{ title: "My Note" }];
      return [];
    });
    mockDb.execute.mockResolvedValue({ rowsAffected: 1 });
  });

  it("pushes a local-only note", async () => {
    mockListRemoteNotes.mockResolvedValue([]);

    const result = await syncAllBooks("pass", vi.fn());

    expect(mockPushNoteBlob).toHaveBeenCalledWith("note-1", expect.anything(), "local-checksum");
    expect(result.actions).toContain("pushed");
  });

  it("skips a note whose checksum matches the remote", async () => {
    mockListRemoteNotes.mockResolvedValue([
      { remoteId: "r1", noteId: "note-1", checksum: "local-checksum", updatedAt: 5000 },
    ]);

    const result = await syncAllBooks("pass", vi.fn());

    expect(mockPushNoteBlob).not.toHaveBeenCalled();
    expect(result.actions).toContain("skipped");
  });

  it("pushes when local note is newer than a diverged remote", async () => {
    mockListRemoteNotes.mockResolvedValue([
      { remoteId: "r1", noteId: "note-1", checksum: "remote-checksum", updatedAt: 3000 },
    ]);

    await syncAllBooks("pass", vi.fn());

    expect(mockPushNoteBlob).toHaveBeenCalled();
  });

  it("asks for conflict resolution and applies remote on pull", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [];
      if (sql.includes("FROM notes") && sql.includes("updated_at")) {
        return [{ id: "note-1", updated_at: 1000 }];
      }
      if (sql.includes("SELECT title FROM notes")) return [{ title: "My Note" }];
      return [];
    });
    mockListRemoteNotes.mockResolvedValue([
      { remoteId: "r1", noteId: "note-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);
    const onConflict = vi.fn().mockResolvedValue("pull");
    mockPullNoteBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
      checksum: "remote-checksum",
    });
    mockDecrypt.mockResolvedValue('{"note":{"id":"note-1"}}');

    const result = await syncAllBooks("pass", onConflict);

    expect(onConflict).toHaveBeenCalledWith(
      expect.objectContaining({ bookId: "note-1", bookTitle: "My Note" })
    );
    expect(mockApplyNoteSnapshot).toHaveBeenCalled();
    expect(result.actions).toContain("pulled");
  });

  it("pulls remote-only notes that have no local copy", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [];
      if (sql.includes("FROM notes") && sql.includes("updated_at")) return [];
      return [];
    });
    mockListRemoteNotes.mockResolvedValue([
      { remoteId: "r1", noteId: "note-remote", checksum: "remote-checksum", updatedAt: 5000 },
    ]);
    mockPullNoteBlob.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
      checksum: "remote-checksum",
    });
    mockDecrypt.mockResolvedValue('{"note":{"id":"note-remote"}}');

    const result = await syncAllBooks("pass", vi.fn());

    expect(mockApplyNoteSnapshot).toHaveBeenCalled();
    expect(result.actions).toContain("pulled");
  });

  it("aborts the rest of note sync when a conflict is cancelled", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [];
      if (sql.includes("FROM notes") && sql.includes("updated_at")) {
        return [{ id: "note-1", updated_at: 1000 }];
      }
      if (sql.includes("SELECT title FROM notes")) return [{ title: "My Note" }];
      return [];
    });
    mockListRemoteNotes.mockResolvedValue([
      { remoteId: "r1", noteId: "note-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);

    const result = await syncAllBooks("pass", vi.fn().mockResolvedValue("cancel"));

    expect(result.outcome).toBe("cancelled");
    expect(result.actions).toContain("cancelled");
  });
});

describe("three-way sync against the last-synced base", () => {
  const mockDb = {
    select: vi.fn(),
    execute: vi.fn(),
    executeAtomic: vi.fn().mockResolvedValue(undefined),
  };
  let bookBase: { local_checksum: string; remote_checksum: string } | null;
  let noteBase: { local_checksum: string; remote_checksum: string } | null;
  let localBookUpdatedAt: number;

  const baseWrites = () =>
    mockDb.execute.mock.calls.filter(([sql]) => String(sql).includes("INSERT INTO sync_state"));

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncEngineForTests();
    bookBase = null;
    noteBase = null;
    localBookUpdatedAt = 5000;
    mockGetDatabase.mockResolvedValue(mockDb);
    mockCreateBackupAdapter.mockResolvedValue({
      saveBackup: vi.fn(),
      listBackups: vi.fn().mockResolvedValue([]),
      readBackup: vi.fn(),
      deleteBackup: vi.fn(),
    });
    mockBackupServiceCreateBackup.mockResolvedValue("mock-backup.sql");
    mockSerializeBook.mockResolvedValue('{"book":{"id":"book-1"},"chapters":[]}');
    mockSerializeNote.mockResolvedValue('{"note":{"id":"note-1"}}');
    mockComputeChecksum.mockResolvedValue("local-checksum");
    mockEncrypt.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mockDecrypt.mockResolvedValue('{"book":{"id":"book-1"},"chapters":[]}');
    mockPullBookBlob.mockResolvedValue({ data: new Uint8Array([1]), checksum: "" });
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: false } });
    mockCreateVersion.mockResolvedValue(null);
    mockListRemoteVersions.mockResolvedValue([]);
    mockListRemoteNotes.mockResolvedValue([]);
    mockDb.select.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes("FROM sync_state")) {
        const base = params?.[0] === "book" ? bookBase : noteBase;
        return base ? [base] : [];
      }
      if (sql.includes("GROUP BY b.id")) return [{ id: "book-1", updated_at: localBookUpdatedAt }];
      if (sql.includes("SELECT title FROM books")) return [{ title: "Novel" }];
      if (sql.includes("FROM notes") && sql.includes("updated_at")) return [];
      return [];
    });
    mockDb.execute.mockResolvedValue({ rowsAffected: 1 });
  });

  it("pulls a remote-only change without asking, even when the local timestamp is newer, instead of the pre-base-tracking silent push that overwrote the other device edit", async () => {
    localBookUpdatedAt = 9999;
    bookBase = { local_checksum: "local-checksum", remote_checksum: "remote-v1" };
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "remote-v2", updatedAt: 1000 },
    ]);
    const onConflict = vi.fn();

    const result = await syncAllBooks("pass", onConflict);

    expect(onConflict).not.toHaveBeenCalled();
    expect(mockPushBookBlob).not.toHaveBeenCalled();
    expect(mockPullBookBlob).toHaveBeenCalledWith("book-1", "r1");
    expect(mockApplyBookSnapshot).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ outcome: "success", actions: ["pulled"] });
    expect(baseWrites()).toEqual([
      [
        expect.stringContaining("INSERT INTO sync_state"),
        ["book", "book-1", "local-checksum", "remote-v2", expect.any(Number)],
      ],
    ]);
  });

  it("pushes a local-only change without asking, even when the remote timestamp is newer", async () => {
    localBookUpdatedAt = 1000;
    bookBase = { local_checksum: "older-local", remote_checksum: "remote-v1" };
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "remote-v1", updatedAt: 9999 },
    ]);
    const onConflict = vi.fn();

    const result = await syncAllBooks("pass", onConflict);

    expect(onConflict).not.toHaveBeenCalled();
    expect(mockPushBookBlob).toHaveBeenCalledWith(
      "book-1",
      expect.anything(),
      "local-checksum",
      "r1"
    );
    expect(result.actions).toEqual(["pushed"]);
    expect(baseWrites()[0][1]).toEqual([
      "book",
      "book-1",
      "local-checksum",
      "local-checksum",
      expect.any(Number),
    ]);
  });

  it("leaves an item alone when neither side moved since the base", async () => {
    bookBase = { local_checksum: "local-checksum", remote_checksum: "remote-v1" };
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "remote-v1", updatedAt: 1 },
    ]);

    const result = await syncAllBooks("pass", vi.fn());

    expect(mockPushBookBlob).not.toHaveBeenCalled();
    expect(mockPullBookBlob).not.toHaveBeenCalled();
    expect(result.actions).toEqual(["skipped"]);
    expect(baseWrites()).toEqual([]);
  });

  it("asks when both sides changed during a manual sync", async () => {
    bookBase = { local_checksum: "older-local", remote_checksum: "remote-v1" };
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "remote-v2", updatedAt: 1 },
    ]);
    const onConflict = vi.fn().mockResolvedValue("pull");

    const result = await syncAllBooks("pass", onConflict);

    expect(onConflict).toHaveBeenCalledTimes(1);
    expect(mockApplyBookSnapshot).toHaveBeenCalledTimes(1);
    expect(result.actions).toEqual(["pulled"]);
  });

  it("defers a true conflict during an automatic sync and keeps syncing the rest", async () => {
    bookBase = { local_checksum: "older-local", remote_checksum: "remote-v1" };
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "remote-v2", updatedAt: 1 },
    ]);
    mockDb.select.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes("FROM sync_state")) return params?.[0] === "book" ? [bookBase] : [];
      if (sql.includes("GROUP BY b.id")) return [{ id: "book-1", updated_at: 5000 }];
      if (sql.includes("SELECT title")) return [{ title: "Item" }];
      if (sql.includes("FROM notes") && sql.includes("updated_at")) {
        return [{ id: "note-1", updated_at: 5000 }];
      }
      return [];
    });

    const result = await syncAllBooks("pass", async () => "skip", { trigger: "auto" });

    expect(mockPushBookBlob).not.toHaveBeenCalled();
    expect(mockApplyBookSnapshot).not.toHaveBeenCalled();
    expect(mockPushNoteBlob).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ outcome: "partial", actions: ["deferred", "pushed"] });
  });

  it("does not replace an edit that lands while an automatic pull is deciding", async () => {
    const { registerPendingEditsFlush } = await import("@/features/sync/pending-edits");
    bookBase = { local_checksum: "local-checksum", remote_checksum: "remote-v1" };
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "remote-v2", updatedAt: 1 },
    ]);
    const flush = vi
      .fn()
      .mockImplementationOnce(() => {})
      .mockImplementation(() => {
        mockComputeChecksum.mockResolvedValue("edited-during-sync");
      });
    const unregister = registerPendingEditsFlush(flush);

    try {
      const result = await syncAllBooks("pass", vi.fn(), { trigger: "auto" });

      expect(flush).toHaveBeenCalledTimes(2);
      expect(mockApplyBookSnapshot).not.toHaveBeenCalled();
      expect(result).toMatchObject({ outcome: "partial", actions: ["deferred"] });
    } finally {
      unregister();
    }
  });

  it.each(["manual", "auto"] as const)(
    "lands pending edits before a %s sync backs up or reads the Library",
    async (trigger) => {
      const { registerPendingEditsFlush } = await import("@/features/sync/pending-edits");
      bookBase = { local_checksum: "older-local", remote_checksum: "remote-v1" };
      mockListRemoteBooks.mockResolvedValue([
        { remoteId: "r1", bookId: "book-1", checksum: "remote-v1", updatedAt: 1 },
      ]);
      const flush = vi.fn();
      const unregister = registerPendingEditsFlush(flush);

      try {
        await syncAllBooks("pass", vi.fn(), { trigger });
      } finally {
        unregister();
      }

      expect(flush).toHaveBeenCalled();
      const firstRead = mockDb.select.mock.invocationCallOrder[0];
      expect(flush.mock.invocationCallOrder[0]).toBeLessThan(firstRead);
      if (trigger === "manual") {
        expect(flush.mock.invocationCallOrder[0]).toBeLessThan(
          mockBackupServiceCreateBackup.mock.invocationCallOrder[0]
        );
      }
    }
  );

  it.each(["manual", "auto"] as const)(
    "stops a %s sync when an open editor cannot save",
    async (trigger) => {
      const { PendingEditsFlushError, registerPendingEditsFlush } = await import(
        "@/features/sync/pending-edits"
      );
      bookBase = { local_checksum: "older-local", remote_checksum: "remote-v2" };
      mockListRemoteBooks.mockResolvedValue([
        { remoteId: "r1", bookId: "book-1", checksum: "remote-v2", updatedAt: 1 },
      ]);
      const unregister = registerPendingEditsFlush(() => Promise.reject(new Error("disk full")));

      try {
        await expect(syncAllBooks("pass", vi.fn(), { trigger })).rejects.toBeInstanceOf(
          PendingEditsFlushError
        );
      } finally {
        unregister();
      }

      expect(mockBackupServiceCreateBackup).not.toHaveBeenCalled();
      expect(mockListRemoteBooks).not.toHaveBeenCalled();
      expect(mockPushBookBlob).not.toHaveBeenCalled();
      expect(mockApplyBookSnapshot).not.toHaveBeenCalled();
    }
  );

  it("stops before pulling when the pre-pull flush cannot save", async () => {
    const { PendingEditsFlushError, registerPendingEditsFlush } = await import(
      "@/features/sync/pending-edits"
    );
    bookBase = { local_checksum: "local-checksum", remote_checksum: "remote-v1" };
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "remote-v2", updatedAt: 1 },
    ]);
    const flush = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValue(new Error("disk full"));
    const unregister = registerPendingEditsFlush(flush);

    try {
      await expect(syncAllBooks("pass", vi.fn(), { trigger: "auto" })).rejects.toBeInstanceOf(
        PendingEditsFlushError
      );
    } finally {
      unregister();
    }

    expect(mockApplyBookSnapshot).not.toHaveBeenCalled();
  });

  it("stops a single-book sync when an open editor cannot save", async () => {
    const { PendingEditsFlushError, registerPendingEditsFlush } = await import(
      "@/features/sync/pending-edits"
    );
    const unregister = registerPendingEditsFlush(() => Promise.reject(new Error("disk full")));

    try {
      await expect(syncBook("book-1", "pass", vi.fn())).rejects.toBeInstanceOf(
        PendingEditsFlushError
      );
    } finally {
      unregister();
    }

    expect(mockBackupServiceCreateBackup).not.toHaveBeenCalled();
    expect(mockListRemoteBooks).not.toHaveBeenCalled();
  });

  it("stops a single-note sync when an open editor cannot save", async () => {
    const { PendingEditsFlushError, registerPendingEditsFlush } = await import(
      "@/features/sync/pending-edits"
    );
    const unregister = registerPendingEditsFlush(() => Promise.reject(new Error("disk full")));

    try {
      await expect(syncSingleNote("note-1", "pass", vi.fn())).rejects.toBeInstanceOf(
        PendingEditsFlushError
      );
    } finally {
      unregister();
    }

    expect(mockBackupServiceCreateBackup).not.toHaveBeenCalled();
    expect(mockListObjectsByKey).not.toHaveBeenCalled();
    expect(mockPushNoteBlob).not.toHaveBeenCalled();
  });

  it("backs up lazily in automatic syncs: only when something is pulled", async () => {
    bookBase = { local_checksum: "local-checksum", remote_checksum: "remote-v1" };
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "remote-v1", updatedAt: 1 },
    ]);

    await syncAllBooks("pass", vi.fn(), { trigger: "auto" });
    expect(mockBackupServiceCreateBackup).not.toHaveBeenCalled();

    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "remote-v2", updatedAt: 1 },
    ]);
    await syncAllBooks("pass", vi.fn(), { trigger: "auto" });
    expect(mockBackupServiceCreateBackup).toHaveBeenCalledTimes(1);
    expect(mockBackupServiceCreateBackup.mock.invocationCallOrder[0]).toBeLessThan(
      mockApplyBookSnapshot.mock.invocationCallOrder[0]
    );
  });

  it("still backs up up front in a manual sync", async () => {
    bookBase = { local_checksum: "local-checksum", remote_checksum: "remote-v1" };
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "remote-v1", updatedAt: 1 },
    ]);

    await syncAllBooks("pass", vi.fn());

    expect(mockBackupServiceCreateBackup).toHaveBeenCalledTimes(1);
  });

  it("records the base when the checksums already match", async () => {
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "local-checksum", updatedAt: 1 },
    ]);

    await syncAllBooks("pass", vi.fn());

    expect(baseWrites()[0][1]).toEqual([
      "book",
      "book-1",
      "local-checksum",
      "local-checksum",
      expect.any(Number),
    ]);
  });

  it("pulls a remote-only note change without asking", async () => {
    noteBase = { local_checksum: "local-checksum", remote_checksum: "note-v1" };
    mockListRemoteBooks.mockResolvedValue([]);
    mockDb.select.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes("FROM sync_state")) return params?.[0] === "note" ? [noteBase] : [];
      if (sql.includes("GROUP BY b.id")) return [];
      if (sql.includes("FROM notes") && sql.includes("updated_at")) {
        return [{ id: "note-1", updated_at: 9999 }];
      }
      if (sql.includes("SELECT title FROM notes")) return [{ title: "Note" }];
      return [];
    });
    mockListRemoteNotes.mockResolvedValue([
      { remoteId: "n1", noteId: "note-1", checksum: "note-v2", updatedAt: 1 },
    ]);
    mockPullNoteBlob.mockResolvedValue({ data: new Uint8Array([1]), checksum: "" });
    mockDecrypt.mockResolvedValue('{"note":{"id":"note-1"}}');
    const onConflict = vi.fn();

    const result = await syncAllBooks("pass", onConflict);

    expect(onConflict).not.toHaveBeenCalled();
    expect(mockPullNoteBlob).toHaveBeenCalledWith("note-1", "n1");
    expect(mockApplyNoteSnapshot).toHaveBeenCalledTimes(1);
    expect(result.actions).toEqual(["pulled"]);
  });

  it("adopts a legacy raw book checksum as the base instead of asking", async () => {
    mockSerializeBook.mockResolvedValue(
      '{"book":{"id":"book-1","lastOpenedAt":7,"lastChapterId":null,"updatedAt":3},"chapters":[]}'
    );
    mockComputeChecksum.mockImplementation(async (text: string) =>
      text.includes("lastOpenedAt") ? "legacy-raw" : "normalized"
    );
    mockListRemoteBooks.mockResolvedValue([
      { remoteId: "r1", bookId: "book-1", checksum: "legacy-raw", updatedAt: 9999 },
    ]);
    const onConflict = vi.fn();

    const result = await syncAllBooks("pass", onConflict);

    expect(onConflict).not.toHaveBeenCalled();
    expect(mockPushBookBlob).not.toHaveBeenCalled();
    expect(mockPullBookBlob).not.toHaveBeenCalled();
    expect(result.actions).toEqual(["skipped"]);
    expect(baseWrites()[0][1]).toEqual([
      "book",
      "book-1",
      "normalized",
      "legacy-raw",
      expect.any(Number),
    ]);
  });

  it("keeps an automatic sync going past deletions that still need review", async () => {
    mockListPendingTombstones.mockResolvedValue([
      {
        id: "note:old",
        entityType: "note",
        entityId: "old",
        title: "Deleted note",
        deletedAt: 1,
        confirmedAt: null,
        pushedAt: null,
      },
    ]);
    mockListRemoteBooks.mockResolvedValue([]);

    const auto = await syncAllBooks("pass", vi.fn(), { trigger: "auto" });

    expect(mockDeleteRemoteNote).not.toHaveBeenCalled();
    expect(mockPushBookBlob).toHaveBeenCalledTimes(1);
    expect(auto).toMatchObject({
      outcome: "partial",
      actions: ["pushed"],
      pendingDeletions: [expect.objectContaining({ id: "note:old" })],
    });

    mockPushBookBlob.mockClear();
    const manual = await syncAllBooks("pass", vi.fn());
    expect(mockPushBookBlob).not.toHaveBeenCalled();
    expect(manual.outcome).toBe("partial");
  });

  it("forgets the base once a deletion is pushed", async () => {
    mockListPendingTombstones.mockResolvedValue([
      {
        id: "book:book-9",
        entityType: "book",
        entityId: "book-9",
        title: "Gone",
        deletedAt: 1,
        confirmedAt: 2,
        pushedAt: null,
      },
    ]);
    mockListRemoteBooks.mockResolvedValue([]);
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("GROUP BY b.id")) return [];
      return [];
    });

    await syncAllBooks("pass", vi.fn());

    expect(mockDb.execute).toHaveBeenCalledWith(
      "DELETE FROM sync_state WHERE entity_type = ? AND entity_id = ?",
      ["book", "book-9"]
    );
  });
});

describe("syncSingleNote — scoped current-note push", () => {
  const mockDb = {
    select: vi.fn(),
    execute: vi.fn(),
    executeAtomic: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncEngineForTests();
    mockGetDatabase.mockResolvedValue(mockDb);
    mockCreateBackupAdapter.mockResolvedValue({
      saveBackup: vi.fn(),
      listBackups: vi.fn().mockResolvedValue([]),
      readBackup: vi.fn(),
      deleteBackup: vi.fn(),
    });
    mockBackupServiceCreateBackup.mockResolvedValue("mock-backup.sql");
    mockComputeChecksum.mockResolvedValue("local-checksum");
    mockEncrypt.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: false } });
    mockSerializeNote.mockResolvedValue('{"note":{"id":"note-1"}}');
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("updated_at") && sql.includes("FROM notes")) {
        return [{ updated_at: 5000 }];
      }
      if (sql.includes("SELECT title FROM notes")) return [{ title: "My Note" }];
      return [];
    });
    mockDb.execute.mockResolvedValue({ rowsAffected: 1 });
  });

  it("pushes the note when it is local-only", async () => {
    mockListRemoteNotes.mockResolvedValue([]);

    const result = await syncSingleNote("note-1", "pass", vi.fn());

    expect(mockPushNoteBlob).toHaveBeenCalledWith("note-1", expect.anything(), "local-checksum");
    expect(result.outcome).toBe("success");
    expect(result.action).toBe("pushed");
  });

  it("skips when the note checksum matches the remote", async () => {
    mockListRemoteNotes.mockResolvedValue([
      { remoteId: "r1", noteId: "note-1", checksum: "local-checksum", updatedAt: 5000 },
    ]);

    const result = await syncSingleNote("note-1", "pass", vi.fn());

    expect(mockPushNoteBlob).not.toHaveBeenCalled();
    expect(result.action).toBe("skipped");
  });

  it("pushes when the local note is newer than a diverged remote", async () => {
    mockListRemoteNotes.mockResolvedValue([
      { remoteId: "r1", noteId: "note-1", checksum: "remote-checksum", updatedAt: 3000 },
    ]);

    const result = await syncSingleNote("note-1", "pass", vi.fn());

    expect(mockPushNoteBlob).toHaveBeenCalled();
    expect(result.action).toBe("pushed");
  });

  it("cancels without overwriting when the remote is newer", async () => {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("updated_at") && sql.includes("FROM notes")) {
        return [{ updated_at: 1000 }];
      }
      if (sql.includes("SELECT title FROM notes")) return [{ title: "My Note" }];
      return [];
    });
    mockListRemoteNotes.mockResolvedValue([
      { remoteId: "r1", noteId: "note-1", checksum: "remote-checksum", updatedAt: 5000 },
    ]);

    const result = await syncSingleNote("note-1", "pass", vi.fn().mockResolvedValue("cancel"));

    expect(mockPushNoteBlob).not.toHaveBeenCalled();
    expect(result.outcome).toBe("cancelled");
    expect(result.action).toBe("cancelled");
  });

  it("does not perform a full sync of books", async () => {
    mockListRemoteNotes.mockResolvedValue([]);

    await syncSingleNote("note-1", "pass", vi.fn());

    expect(mockListRemoteBooks).not.toHaveBeenCalled();
  });

  const newerRemote = { remoteId: "r1", noteId: "note-1", checksum: "remote-v2", updatedAt: 9000 };

  function withBase(localChecksum: string, remoteChecksum = "remote-v1") {
    mockDb.select.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sync_state")) {
        return [{ local_checksum: localChecksum, remote_checksum: remoteChecksum }];
      }
      if (sql.includes("updated_at") && sql.includes("FROM notes")) return [{ updated_at: 5000 }];
      if (sql.includes("SELECT title FROM notes")) return [{ title: "My Note" }];
      return [];
    });
  }

  function pullable() {
    mockListRemoteNotes.mockResolvedValue([newerRemote]);
    mockPullNoteBlob.mockResolvedValue({ data: new Uint8Array([1]), checksum: "remote-v2" });
    mockDecrypt.mockResolvedValue('{"note":{"id":"note-1","title":"My Note"}}');
  }

  it("uploads without a backup and asks the server for this Note only", async () => {
    mockListRemoteNotes.mockResolvedValue([]);

    await syncSingleNote("note-1", "pass", vi.fn());

    expect(mockPushNoteBlob).toHaveBeenCalled();
    expect(mockBackupServiceCreateBackup).not.toHaveBeenCalled();
    expect(mockListObjectsByKey).toHaveBeenCalledExactlyOnceWith("note", "note-1");
  });

  it("backs up before a pull replaces the Note", async () => {
    withBase("local-checksum");
    pullable();

    const result = await syncSingleNote("note-1", "pass", vi.fn());

    expect(result.action).toBe("pulled");
    expect(mockBackupServiceCreateBackup).toHaveBeenCalledTimes(1);
    expect(mockBackupServiceCreateBackup.mock.invocationCallOrder[0]).toBeLessThan(
      mockApplyNoteSnapshot.mock.invocationCallOrder[0]
    );
  });

  it("backs up before a conflict resolved to the other device's copy", async () => {
    withBase("older-local");
    pullable();

    const result = await syncSingleNote("note-1", "pass", vi.fn().mockResolvedValue("pull"));

    expect(result.action).toBe("pulled");
    expect(mockBackupServiceCreateBackup.mock.invocationCallOrder[0]).toBeLessThan(
      mockApplyNoteSnapshot.mock.invocationCallOrder[0]
    );
  });

  it.each([
    ["a pull", "local-checksum", [newerRemote], []],
    ["a conflict resolved to the other copy", "older-local", [newerRemote], []],
    [
      "a remote deletion",
      "local-checksum",
      [],
      [{ remoteId: "r1", entityId: "note-1", updatedAt: 9 }],
    ],
    [
      "a deletion conflict",
      "older-local",
      [],
      [{ remoteId: "r1", entityId: "note-1", updatedAt: 9 }],
    ],
  ])("keeps text typed while the backup before %s runs", async (_case, base, live, deleted) => {
    withBase(base);
    pullable();
    mockListRemoteNotes.mockResolvedValue(live);
    mockListRemoteDeletedNotes.mockResolvedValue(deleted);
    mockBackupServiceCreateBackup.mockImplementation(async () => {
      mockComputeChecksum.mockResolvedValue("typed-meanwhile");
      return "mock-backup.sql";
    });

    const result = await syncSingleNote("note-1", "pass", vi.fn().mockResolvedValue("pull"), {
      confirmedDeletionIds: ["note:note-1"],
    });
    mockListRemoteDeletedNotes.mockResolvedValue([]);

    expect(result.action).toBe("deferred");
    expect(mockApplyNoteSnapshot).not.toHaveBeenCalled();
    expect(mockRemoveLocalNote).not.toHaveBeenCalled();
  });

  it("leaves the Note alone when the backup before a pull fails", async () => {
    withBase("local-checksum");
    pullable();
    mockBackupServiceCreateBackup.mockRejectedValue(new Error("disk full"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(syncSingleNote("note-1", "pass", vi.fn())).rejects.toThrow(/safety backup/);

    consoleError.mockRestore();
    expect(mockApplyNoteSnapshot).not.toHaveBeenCalled();
  });

  it("backs up before a confirmed remote deletion removes the Note", async () => {
    withBase("local-checksum");
    mockListRemoteNotes.mockResolvedValue([]);
    mockListRemoteDeletedNotes.mockResolvedValue([
      { remoteId: "r1", entityId: "note-1", updatedAt: 9000 },
    ]);

    await syncSingleNote("note-1", "pass", vi.fn(), { confirmedDeletionIds: ["note:note-1"] });
    mockListRemoteDeletedNotes.mockResolvedValue([]);

    expect(mockRemoveLocalNote).toHaveBeenCalledWith("note-1");
    expect(mockBackupServiceCreateBackup.mock.invocationCallOrder[0]).toBeLessThan(
      mockRemoveLocalNote.mock.invocationCallOrder[0]
    );
  });

  describe("isNoteOutOfSync", () => {
    const row = (checksum: string) => ({
      remotes: [{ remoteId: "r1", entityId: "note-1", checksum, updatedAt: 9000 }],
      deletions: [],
    });

    it("counts local edits, and a Note never synced, without the server", async () => {
      expect(await isNoteOutOfSync("note-1")).toBe(true);
      withBase("older-local");
      expect(await isNoteOutOfSync("note-1")).toBe(true);
      withBase("local-checksum");
      expect(await isNoteOutOfSync("note-1")).toBe(false);
    });

    it("adds changes and deletions from another device", async () => {
      withBase("local-checksum");
      expect(await isNoteOutOfSync("note-1", row("remote-v1"))).toBe(false);
      expect(await isNoteOutOfSync("note-1", row("remote-v2"))).toBe(true);
      expect(await isNoteOutOfSync("note-1", { remotes: [], deletions: [] })).toBe(true);
    });

    it("is in sync when both sides match, whatever the base says", async () => {
      expect(await isNoteOutOfSync("note-1", row("local-checksum"))).toBe(false);
    });
  });

  it("renews a stale session before asking the server about a Note", async () => {
    mockSyncStoreGetState.mockReturnValue({ authVerified: false });
    mockRefreshAuth.mockResolvedValue({ email: "a@example.com", token: "t" });
    mockListRemoteNotes.mockResolvedValue([]);

    await fetchRemoteNoteState("note-1");

    expect(mockRefreshAuth.mock.invocationCallOrder[0]).toBeLessThan(
      mockListObjectsByKey.mock.invocationCallOrder[0]
    );
  });
});

describe("items deleted on another device keep their server identity instead of creating a second row", () => {
  const mockDb = {
    select: vi.fn(),
    execute: vi.fn(),
    executeAtomic: vi.fn().mockResolvedValue(undefined),
  };
  let bookBase: { local_checksum: string; remote_checksum: string } | null;
  let noteBase: { local_checksum: string; remote_checksum: string } | null;
  let localNotes: { id: string; updated_at: number }[];
  let localBooks: { id: string; updated_at: number }[];

  const noteDeletion = { remoteId: "dead-note", entityId: "note-1", updatedAt: 7000 };
  const bookDeletion = { remoteId: "dead-book", entityId: "book-1", updatedAt: 7100 };
  const noteReview = {
    id: "note:note-1",
    entityType: "note",
    entityId: "note-1",
    title: "My Note",
    deletedAt: 7000,
    deletedRemotely: true,
    localUpdatedAt: 5000,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncEngineForTests();
    bookBase = null;
    noteBase = { local_checksum: "local-checksum", remote_checksum: "remote-v1" };
    localNotes = [{ id: "note-1", updated_at: 5000 }];
    localBooks = [];
    mockGetDatabase.mockResolvedValue(mockDb);
    mockCreateBackupAdapter.mockResolvedValue({
      saveBackup: vi.fn(),
      listBackups: vi.fn().mockResolvedValue([]),
      readBackup: vi.fn(),
      deleteBackup: vi.fn(),
    });
    mockBackupServiceCreateBackup.mockResolvedValue("mock-backup.sql");
    mockSerializeBook.mockResolvedValue('{"book":{"id":"book-1"},"chapters":[]}');
    mockSerializeNote.mockResolvedValue('{"note":{"id":"note-1"}}');
    mockComputeChecksum.mockResolvedValue("local-checksum");
    mockEncrypt.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mockSyncStoreGetState.mockReturnValue({ authVerified: true });
    mockUseSettingsStoreGetState.mockReturnValue({ metrics: { syncMetrics: false } });
    mockCreateVersion.mockResolvedValue(null);
    mockListRemoteVersions.mockResolvedValue([]);
    mockListRemoteBooks.mockResolvedValue([]);
    mockListRemoteNotes.mockResolvedValue([]);
    mockListRemoteDeletedNotes.mockResolvedValue([noteDeletion]);
    mockListRemoteDeletedBooks.mockResolvedValue([]);
    mockPushNoteBlob.mockResolvedValue(undefined);
    mockPushBookBlob.mockResolvedValue(undefined);
    mockRemoveLocalNote.mockResolvedValue(undefined);
    mockRemoveLocalBook.mockResolvedValue(undefined);
    mockDb.select.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes("FROM sync_state")) {
        const base = params?.[0] === "book" ? bookBase : noteBase;
        return base ? [base] : [];
      }
      if (sql.includes("GROUP BY b.id")) return localBooks;
      if (sql.includes("SELECT title FROM books")) return [{ title: "Novel" }];
      if (sql.includes("SELECT title FROM notes")) return [{ title: "My Note" }];
      if (sql.includes("SELECT updated_at FROM notes")) return [{ updated_at: 5000 }];
      if (sql.includes("FROM notes") && sql.includes("updated_at")) return localNotes;
      if (sql.includes("COALESCE(MAX(ts)")) return [{ updated_at: 5000 }];
      return [];
    });
    mockDb.execute.mockResolvedValue({ rowsAffected: 1 });
  });

  it("does not re-create an unedited note; lists the deletion for review instead", async () => {
    const onConflict = vi.fn();
    const onLog = vi.fn();

    const result = await syncAllBooks("pass", onConflict, { scope: "notes", onLog });

    expect(mockPushNoteBlob).not.toHaveBeenCalled();
    expect(mockRemoveLocalNote).not.toHaveBeenCalled();
    expect(onConflict).not.toHaveBeenCalled();
    expect(result.outcome).toBe("partial");
    expect(result.pendingDeletions).toEqual([noteReview]);
    expect(onLog).toHaveBeenCalledWith(
      expect.objectContaining({ event: "delete-pending", entityType: "note", entityId: "note-1" })
    );
  });

  it("removes the local note once the deletion is confirmed", async () => {
    const result = await syncAllBooks("pass", vi.fn(), {
      scope: "notes",
      trigger: "auto",
      confirmedDeletionIds: ["note:note-1"],
    });

    expect(mockBackupServiceCreateBackup).toHaveBeenCalledWith("pre-sync");
    expect(mockRemoveLocalNote).toHaveBeenCalledWith("note-1");
    expect(mockPushNoteBlob).not.toHaveBeenCalled();
    expect(mockDb.execute).toHaveBeenCalledWith(
      "DELETE FROM sync_state WHERE entity_type = ? AND entity_id = ?",
      ["note", "note-1"]
    );
    expect(result).toEqual({ outcome: "success", actions: ["pulled"] });
  });

  it("keeps a confirmed note whose pending edit lands during the sync", async () => {
    const { registerPendingEditsFlush } = await import("@/features/sync/pending-edits");
    const flush = vi
      .fn()
      .mockImplementationOnce(() => {})
      .mockImplementation(() => {
        mockComputeChecksum.mockResolvedValue("edited-during-sync");
      });
    const unregister = registerPendingEditsFlush(flush);

    try {
      const result = await syncAllBooks("pass", vi.fn(), {
        scope: "notes",
        confirmedDeletionIds: ["note:note-1"],
      });

      expect(flush).toHaveBeenCalledTimes(2);
      expect(mockRemoveLocalNote).not.toHaveBeenCalled();
      expect(mockPushNoteBlob).not.toHaveBeenCalled();
      expect(result).toMatchObject({ outcome: "partial", actions: ["deferred"] });
    } finally {
      unregister();
    }
  });

  it("asks when the note was edited here; keeping it revives the deleted row", async () => {
    noteBase = { local_checksum: "older-local", remote_checksum: "remote-v1" };
    const onConflict = vi.fn().mockResolvedValue("push");

    const result = await syncAllBooks("pass", onConflict, { scope: "notes" });

    expect(onConflict).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: "note",
        entityId: "note-1",
        entityTitle: "My Note",
        remoteDeleted: true,
        remoteUpdatedAt: 7000,
      })
    );
    expect(mockPushNoteBlob).toHaveBeenCalledWith(
      "note-1",
      expect.anything(),
      "local-checksum",
      "dead-note"
    );
    expect(mockRemoveLocalNote).not.toHaveBeenCalled();
    expect(result).toEqual({ outcome: "success", actions: ["pushed"] });
  });

  it("removes an edited note when the user accepts the deletion", async () => {
    noteBase = { local_checksum: "older-local", remote_checksum: "remote-v1" };

    const result = await syncAllBooks("pass", vi.fn().mockResolvedValue("pull"), {
      scope: "notes",
    });

    expect(mockRemoveLocalNote).toHaveBeenCalledWith("note-1");
    expect(mockPushNoteBlob).not.toHaveBeenCalled();
    expect(result.actions).toEqual(["pulled"]);
  });

  it("treats a note with no sync base as edited and asks", async () => {
    noteBase = null;
    const onConflict = vi.fn().mockResolvedValue("cancel");

    const result = await syncAllBooks("pass", onConflict, { scope: "notes" });

    expect(onConflict).toHaveBeenCalledWith(expect.objectContaining({ remoteDeleted: true }));
    expect(mockPushNoteBlob).not.toHaveBeenCalled();
    expect(result.outcome).toBe("cancelled");
  });

  it("defers an edited note during an automatic sync", async () => {
    noteBase = { local_checksum: "older-local", remote_checksum: "remote-v1" };

    const result = await syncAllBooks("pass", async () => "skip", {
      scope: "notes",
      trigger: "auto",
    });

    expect(mockPushNoteBlob).not.toHaveBeenCalled();
    expect(mockRemoveLocalNote).not.toHaveBeenCalled();
    expect(result).toMatchObject({ outcome: "partial", actions: ["deferred"] });
  });

  it("push-only skips an unedited note without re-creating or removing it", async () => {
    const onLog = vi.fn();

    const result = await syncAllBooks("pass", vi.fn(), {
      scope: "notes",
      direction: "push",
      onLog,
    });

    expect(mockPushNoteBlob).not.toHaveBeenCalled();
    expect(mockRemoveLocalNote).not.toHaveBeenCalled();
    expect(result.pendingDeletions).toBeUndefined();
    expect(result.actions).toEqual(["skipped"]);
    expect(onLog).toHaveBeenCalledWith(
      expect.objectContaining({ level: "warning", event: "skip", entityId: "note-1" })
    );
  });

  it("pull-only lists even an edited note for review instead of asking", async () => {
    noteBase = { local_checksum: "older-local", remote_checksum: "remote-v1" };
    const onConflict = vi.fn();

    const result = await syncAllBooks("pass", onConflict, { scope: "notes", direction: "pull" });

    expect(onConflict).not.toHaveBeenCalled();
    expect(mockRemoveLocalNote).not.toHaveBeenCalled();
    expect(result.pendingDeletions).toEqual([noteReview]);
  });

  it("syncSingleNote lists the deletion for review instead of creating", async () => {
    const result = await syncSingleNote("note-1", "pass", vi.fn());

    expect(mockPushNoteBlob).not.toHaveBeenCalled();
    expect(result).toEqual({
      outcome: "partial",
      action: "skipped",
      pendingDeletions: [noteReview],
    });
  });

  it("does not re-create an unedited book or sync its versions", async () => {
    localNotes = [];
    localBooks = [{ id: "book-1", updated_at: 5000 }];
    bookBase = { local_checksum: "local-checksum", remote_checksum: "remote-v1" };
    mockListRemoteDeletedNotes.mockResolvedValue([]);
    mockListRemoteDeletedBooks.mockResolvedValue([bookDeletion]);

    const result = await syncAllBooks("pass", vi.fn());

    expect(mockPushBookBlob).not.toHaveBeenCalled();
    expect(mockListRemoteVersions).not.toHaveBeenCalled();
    expect(result.pendingDeletions).toEqual([
      {
        id: "book:book-1",
        entityType: "book",
        entityId: "book-1",
        title: "Novel",
        deletedAt: 7100,
        deletedRemotely: true,
        localUpdatedAt: 5000,
      },
    ]);
  });

  it("removes a confirmed book without syncing its versions", async () => {
    localNotes = [];
    localBooks = [{ id: "book-1", updated_at: 5000 }];
    bookBase = { local_checksum: "local-checksum", remote_checksum: "remote-v1" };
    mockListRemoteDeletedNotes.mockResolvedValue([]);
    mockListRemoteDeletedBooks.mockResolvedValue([bookDeletion]);

    const result = await syncAllBooks("pass", vi.fn(), { confirmedDeletionIds: ["book:book-1"] });

    expect(mockRemoveLocalBook).toHaveBeenCalledWith("book-1");
    expect(mockListRemoteVersions).not.toHaveBeenCalled();
    expect(result).toEqual({ outcome: "success", actions: ["pulled"] });
  });

  it("syncBook revives an edited book the user keeps, then syncs its versions", async () => {
    bookBase = { local_checksum: "older-local", remote_checksum: "remote-v1" };
    mockListRemoteDeletedBooks.mockResolvedValue([bookDeletion]);

    const result = await syncBook("book-1", "pass", vi.fn().mockResolvedValue("push"));

    expect(mockPushBookBlob).toHaveBeenCalledWith(
      "book-1",
      expect.anything(),
      "local-checksum",
      "dead-book"
    );
    expect(mockListRemoteVersions).toHaveBeenCalledWith("book-1");
    expect(result).toEqual({ outcome: "success", action: "pushed" });
  });
});
