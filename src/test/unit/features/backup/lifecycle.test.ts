import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCreateBackupAdapter = vi.hoisted(() => vi.fn());
const mockCreateBackup = vi.hoisted(() => vi.fn());
const mockPruneBackups = vi.hoisted(() => vi.fn());
const mockHasBackupForToday = vi.hoisted(() => vi.fn());
const mockHasRecentBackup = vi.hoisted(() => vi.fn());
const mockWaitForDatabaseReady = vi.hoisted(() => vi.fn());
const mockSettingsState = vi.hoisted(() => ({
  backupRetention: 12,
  backupDirectory: "/tmp/backups",
}));

const mockIsAndroid = vi.hoisted(() => ({ value: false }));
const mockRecordDiagnostic = vi.hoisted(() => vi.fn());

vi.mock("../../../../features/diagnostics", () => ({
  recordDiagnostic: mockRecordDiagnostic,
  errorFields: () => ({ errorClass: "Error" }),
}));

vi.mock("../../../../lib/platform", () => ({
  createBackup: mockCreateBackupAdapter,
  get IS_ANDROID() {
    return mockIsAndroid.value;
  },
}));

vi.mock("../../../../lib/db", () => ({
  waitForDatabaseReady: mockWaitForDatabaseReady,
}));

vi.mock("../../../../features/settings/store", () => ({
  useSettingsStore: {
    getState: () => mockSettingsState,
  },
}));

vi.mock("../../../../features/backup/backup-service", () => ({
  BackupService: class {
    createBackup = mockCreateBackup;
    pruneBackups = mockPruneBackups;
    hasBackupForToday = mockHasBackupForToday;
    hasRecentBackup = mockHasRecentBackup;
  },
}));

const {
  createDailyBackup,
  createPreRestoreBackupOrThrow,
  runBackgroundBackup,
  runDailyBackupOnce,
  resetBackupLifecycleForTests,
  scheduleDailyBackup,
  hasLaunchBackupSettled,
  onLaunchBackupSettled,
} = await import("@/features/backup/lifecycle");
const librarySwitch = await import("@/features/tutorial/library-switch");

describe("backup lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    mockIsAndroid.value = false;
    resetBackupLifecycleForTests();
    mockWaitForDatabaseReady.mockResolvedValue(undefined);
    mockCreateBackupAdapter.mockResolvedValue({});
    mockCreateBackup.mockResolvedValue("backup.sql");
    mockPruneBackups.mockResolvedValue(undefined);
    mockHasBackupForToday.mockResolvedValue(false);
    mockHasRecentBackup.mockResolvedValue(false);
  });

  it("takes no daily or background Backup while the Tutorial Library is active", async () => {
    librarySwitch.activateTutorialDatabase({} as never);
    try {
      await createDailyBackup();
      await runBackgroundBackup();
    } finally {
      librarySwitch.resetLibrarySwitchForTests();
    }

    expect(mockCreateBackupAdapter).not.toHaveBeenCalled();
    expect(mockCreateBackup).not.toHaveBeenCalled();
  });

  it("creates a pre-restore backup using persisted settings", async () => {
    await createPreRestoreBackupOrThrow();

    expect(mockCreateBackupAdapter).toHaveBeenCalledWith("/tmp/backups");
    expect(mockCreateBackup).toHaveBeenCalledWith("pre-restore");
  });

  it("resolves the pre-restore backup when the Library is empty", async () => {
    mockCreateBackup.mockRejectedValue(new Error("BACKUP_EMPTY"));

    await expect(createPreRestoreBackupOrThrow()).resolves.toBeUndefined();
  });

  it("throws when the pre-restore backup fails for a reason other than an empty Library", async () => {
    mockCreateBackup.mockRejectedValue(new Error("disk full"));

    await expect(createPreRestoreBackupOrThrow()).rejects.toThrow("disk full");
  });

  it("throws when the backup adapter cannot be created", async () => {
    mockCreateBackupAdapter.mockRejectedValue(new Error("backup directory refused"));

    await expect(createPreRestoreBackupOrThrow()).rejects.toThrow("backup directory refused");
    expect(mockCreateBackup).not.toHaveBeenCalled();
  });

  it("does not record a backup-failure diagnostic when a daily or close backup is empty", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mockCreateBackup.mockRejectedValue(new Error("BACKUP_EMPTY"));

    await createDailyBackup();
    await runBackgroundBackup();

    expect(mockRecordDiagnostic).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("creates a daily backup using persisted settings", async () => {
    await createDailyBackup();

    expect(mockCreateBackupAdapter).toHaveBeenCalledWith("/tmp/backups");
    expect(mockHasBackupForToday).toHaveBeenCalledWith("daily");
    expect(mockCreateBackup).toHaveBeenCalledWith("daily");
    expect(mockPruneBackups).toHaveBeenCalledWith(12);
  });

  it("creates and prunes a close backup using persisted settings", async () => {
    await runBackgroundBackup();

    expect(mockCreateBackupAdapter).toHaveBeenCalledWith("/tmp/backups");
    expect(mockCreateBackup).toHaveBeenCalledWith("close");
    expect(mockPruneBackups).toHaveBeenCalledWith(12);
  });

  it("skips background backup when a recent close backup exists", async () => {
    mockHasRecentBackup.mockResolvedValue(true);

    await runBackgroundBackup();

    expect(mockHasRecentBackup).toHaveBeenCalledWith("close", 21600000);
    expect(mockCreateBackup).not.toHaveBeenCalled();
    expect(mockPruneBackups).not.toHaveBeenCalled();
  });

  it("creates background backup when no recent close backup exists", async () => {
    mockHasRecentBackup.mockResolvedValue(false);

    await runBackgroundBackup();

    expect(mockHasRecentBackup).toHaveBeenCalledWith("close", 21600000);
    expect(mockCreateBackup).toHaveBeenCalledWith("close");
    expect(mockPruneBackups).toHaveBeenCalledWith(12);
  });

  it("swallows a background backup creation failure without pruning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mockCreateBackup.mockRejectedValueOnce(new Error("create failed"));

    await expect(runBackgroundBackup()).resolves.toBeUndefined();

    expect(mockPruneBackups).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith("Failed to create background backup:", expect.any(Error));
    warn.mockRestore();
  });

  it("swallows a background backup prune failure after creating the backup", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mockPruneBackups.mockRejectedValueOnce(new Error("prune failed"));

    await expect(runBackgroundBackup()).resolves.toBeUndefined();

    expect(mockCreateBackup).toHaveBeenCalledWith("close");
    expect(warn).toHaveBeenCalledWith("Failed to create background backup:", expect.any(Error));
    warn.mockRestore();
  });

  it("skips daily backup if one already exists for today", async () => {
    mockHasBackupForToday.mockResolvedValue(true);

    await createDailyBackup();

    expect(mockHasBackupForToday).toHaveBeenCalledWith("daily");
    expect(mockCreateBackup).not.toHaveBeenCalled();
    expect(mockPruneBackups).not.toHaveBeenCalled();
  });

  it("runs daily backup only once per session", async () => {
    await runDailyBackupOnce();
    await runDailyBackupOnce();

    expect(mockWaitForDatabaseReady).toHaveBeenCalledTimes(1);
    expect(mockCreateBackup).toHaveBeenCalledTimes(1);
    expect(mockCreateBackup).toHaveBeenCalledWith("daily");
  });

  it("marks the launch Backup settled once and notifies the waiters", async () => {
    const settled = vi.fn();
    const off = onLaunchBackupSettled(settled);
    expect(hasLaunchBackupSettled()).toBe(false);

    await runDailyBackupOnce();

    expect(hasLaunchBackupSettled()).toBe(true);
    expect(settled).toHaveBeenCalledTimes(1);

    await runDailyBackupOnce();
    expect(settled).toHaveBeenCalledTimes(1);
    off();
  });

  it("scheduleDailyBackup runs the backup immediately when not on Android", async () => {
    mockIsAndroid.value = false;

    scheduleDailyBackup();

    await vi.waitFor(() => expect(mockCreateBackup).toHaveBeenCalledWith("daily"));
    expect(mockWaitForDatabaseReady).toHaveBeenCalledTimes(1);
  });

  it("scheduleDailyBackup defers via requestIdleCallback on Android", async () => {
    mockIsAndroid.value = true;
    let captured: (deadline: unknown) => void = () => undefined;
    const mockRequestIdleCallback = vi.fn((cb: (deadline: unknown) => void) => {
      captured = cb;
      return 1;
    });
    vi.stubGlobal("requestIdleCallback", mockRequestIdleCallback);

    scheduleDailyBackup();

    expect(mockRequestIdleCallback).toHaveBeenCalledTimes(1);
    // time-budget: the production idle-callback deadline, not a test wait.
    expect(mockRequestIdleCallback).toHaveBeenCalledWith(expect.any(Function), { timeout: 30000 });
    expect(mockWaitForDatabaseReady).not.toHaveBeenCalled();
    expect(mockCreateBackup).not.toHaveBeenCalled();

    captured({ didTimeout: false, timeRemaining: () => 50 });

    await vi.waitFor(() => expect(mockCreateBackup).toHaveBeenCalledWith("daily"));
    expect(mockWaitForDatabaseReady).toHaveBeenCalledTimes(1);
  });

  it("scheduleDailyBackup falls back to setTimeout on Android without requestIdleCallback", async () => {
    mockIsAndroid.value = true;
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers();

    scheduleDailyBackup();

    expect(mockWaitForDatabaseReady).not.toHaveBeenCalled();
    expect(mockCreateBackup).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(10000);

    expect(mockWaitForDatabaseReady).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(mockCreateBackup).toHaveBeenCalledWith("daily"));
  });
});
