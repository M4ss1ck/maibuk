import { createBackup as createBackupAdapter, IS_ANDROID } from "@/lib/platform";
import { waitForDatabaseReady } from "@/lib/db";
import { useSettingsStore } from "@/features/settings/store";
import { BackupService } from "@/features/backup/backup-service";
import { isTutorialLibraryActive } from "@/features/tutorial/library-switch";
import { errorFields, recordDiagnostic } from "@/features/diagnostics";

let dailyBackupStarted = false;
let launchBackupSettled = false;
const launchBackupSettledListeners = new Set<() => void>();
let pendingDailyBackupTimer: ReturnType<typeof setTimeout> | null = null;
let pendingDailyBackupIdleHandle: number | null = null;

const CLOSE_BACKUP_MIN_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function hasLaunchBackupSettled(): boolean {
  return launchBackupSettled;
}

export function onLaunchBackupSettled(listener: () => void): () => void {
  launchBackupSettledListeners.add(listener);
  return () => {
    launchBackupSettledListeners.delete(listener);
  };
}

function markLaunchBackupSettled(): void {
  if (launchBackupSettled) return;
  launchBackupSettled = true;
  for (const listener of [...launchBackupSettledListeners]) listener();
}

function getRetention(): number {
  return useSettingsStore.getState().backupRetention;
}

async function createConfiguredBackupService(): Promise<BackupService> {
  const adapter = await createBackupAdapter(useSettingsStore.getState().backupDirectory);
  return new BackupService(adapter);
}

export async function createPreRestoreBackupOrThrow(): Promise<void> {
  try {
    const service = await createConfiguredBackupService();
    await service.createBackup("pre-restore");
  } catch (error) {
    if (error instanceof Error && error.message === "BACKUP_EMPTY") {
      return;
    }
    void recordDiagnostic({
      kind: "backup-failure",
      trigger: "pre-restore",
      ...errorFields(error),
    });
    throw error;
  }
}

export async function createDailyBackup(): Promise<void> {
  if (isTutorialLibraryActive()) return;
  try {
    const service = await createConfiguredBackupService();
    if (await service.hasBackupForToday("daily")) {
      return;
    }
    await service.createBackup("daily");
    const retention = getRetention();
    await service.pruneBackups(retention);
  } catch (error) {
    console.warn("Failed to create daily backup:", error);
    if (!(error instanceof Error && error.message === "BACKUP_EMPTY")) {
      void recordDiagnostic({ kind: "backup-failure", trigger: "daily", ...errorFields(error) });
    }
  }
}

export async function runBackgroundBackup(): Promise<void> {
  if (isTutorialLibraryActive()) return;
  try {
    const service = await createConfiguredBackupService();
    if (await service.hasRecentBackup("close", CLOSE_BACKUP_MIN_INTERVAL_MS)) {
      return;
    }
    await service.createBackup("close");
    await service.pruneBackups(getRetention());
  } catch (error) {
    console.warn("Failed to create background backup:", error);
    if (!(error instanceof Error && error.message === "BACKUP_EMPTY")) {
      void recordDiagnostic({ kind: "backup-failure", trigger: "close", ...errorFields(error) });
    }
  }
}

export async function runDailyBackupOnce(): Promise<void> {
  if (dailyBackupStarted) {
    return;
  }

  dailyBackupStarted = true;
  try {
    await waitForDatabaseReady();
    await createDailyBackup();
  } finally {
    markLaunchBackupSettled();
  }
}

export function resetBackupLifecycleForTests(): void {
  dailyBackupStarted = false;
  launchBackupSettled = false;
  launchBackupSettledListeners.clear();
  try {
    if (pendingDailyBackupTimer !== null) {
      clearTimeout(pendingDailyBackupTimer);
      pendingDailyBackupTimer = null;
    }
    if (pendingDailyBackupIdleHandle !== null) {
      if (typeof cancelIdleCallback === "function") {
        cancelIdleCallback(pendingDailyBackupIdleHandle);
      }
      pendingDailyBackupIdleHandle = null;
    }
  } catch {
    pendingDailyBackupTimer = null;
    pendingDailyBackupIdleHandle = null;
  }
}

export function scheduleDailyBackup(): void {
  try {
    if (!IS_ANDROID) {
      void runDailyBackupOnce();
      return;
    }
    const run = (): void => {
      pendingDailyBackupTimer = null;
      pendingDailyBackupIdleHandle = null;
      void runDailyBackupOnce();
    };
    if (typeof requestIdleCallback === "function") {
      pendingDailyBackupIdleHandle = requestIdleCallback(run, { timeout: 30000 });
    } else {
      pendingDailyBackupTimer = setTimeout(run, 10000);
    }
  } catch {}
}
