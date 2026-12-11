import { useSettingsStore } from "@/features/settings/store";
import { useSyncStore } from "@/features/sync/store";
import { getPassphrase } from "@/features/sync/crypto";
import { isEntityChange, onChange } from "@/features/sync/change-feed";
import { isTutorialLibraryActive } from "@/features/tutorial/library-switch";
import type { ConflictResolver } from "@/features/sync/types";

export const AUTO_SYNC_IDLE_DELAY_MS = 30_000;

export type AutoSyncTrigger = "launch" | "idle";
export type AutoSyncResult = "synced" | "disabled" | "ineligible" | "busy" | "tutorial";

const deferConflicts: ConflictResolver = async () => "skip";

let idleTimer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let uninstall: (() => void) | null = null;
let launchSettled = false;
const launchSettledListeners = new Set<() => void>();

function markLaunchSettled(): void {
  if (launchSettled) return;
  launchSettled = true;
  for (const listener of [...launchSettledListeners]) listener();
}

export function hasLaunchAutoSyncSettled(): boolean {
  if (launchSettled || !useSettingsStore.getState().autoSync) return true;
  return useSyncStore.getState().authStatus !== "logged-in";
}

export function onLaunchAutoSyncSettled(listener: () => void): () => void {
  launchSettledListeners.add(listener);
  return () => {
    launchSettledListeners.delete(listener);
  };
}

export function scheduleAutoSync(delayMs = AUTO_SYNC_IDLE_DELAY_MS): void {
  if (idleTimer !== null) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    void runAutoSync("idle");
  }, delayMs);
}

export async function runAutoSync(trigger: AutoSyncTrigger): Promise<AutoSyncResult> {
  try {
    return await runAutoSyncOnce();
  } finally {
    if (trigger === "launch") markLaunchSettled();
  }
}

async function runAutoSyncOnce(): Promise<AutoSyncResult> {
  if (isTutorialLibraryActive()) return "tutorial";
  if (!useSettingsStore.getState().autoSync) return "disabled";

  const { authStatus, passphrase: storedPassphrase, syncStatus } = useSyncStore.getState();
  const passphrase = getPassphrase() ?? storedPassphrase;
  if (authStatus !== "logged-in" || !passphrase || !navigator.onLine) return "ineligible";

  if (running || syncStatus === "syncing" || syncStatus === "awaiting-confirmation") {
    scheduleAutoSync();
    return "busy";
  }

  running = true;
  try {
    await useSyncStore.getState().syncAll(passphrase, deferConflicts, { trigger: "auto" });
  } catch {
  } finally {
    running = false;
  }
  return "synced";
}

export function installAutoSync(): () => void {
  if (uninstall) return uninstall;

  const stopChanges = onChange((signal) => {
    if (!isEntityChange(signal)) return;
    if (signal.origin !== "local" || isTutorialLibraryActive()) return;
    scheduleAutoSync();
  });
  const stopAuth = useSyncStore.subscribe((state, previous) => {
    if (state.authVerified && !previous.authVerified) void runAutoSync("launch");
  });
  if (useSyncStore.getState().authVerified) void runAutoSync("launch");

  uninstall = () => {
    stopChanges();
    stopAuth();
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = null;
    uninstall = null;
  };
  return uninstall;
}

export function resetAutoSyncForTests(): void {
  uninstall?.();
  running = false;
  launchSettled = false;
  launchSettledListeners.clear();
}
