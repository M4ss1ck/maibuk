import { whenBackupQueueIdle } from "@/features/backup/backup-service";
import { useSyncStore } from "@/features/sync/store";
import { flushPendingEdits } from "@/features/sync/pending-edits";
import { deactivateTutorialDatabase } from "@/features/tutorial/library-switch";
import { metricsService } from "@/lib/metrics/MetricsService";

export type ShutdownMode = "exit" | "restart" | "install";

export interface ShutdownSteps {
  leaveTutorial(): void;
  flushEdits(): Promise<void>;
  settleBackgroundWork(): Promise<void>;
  flushMetrics(): Promise<void>;
  exit(): Promise<void>;
  restart(): Promise<void>;
  install(): Promise<void>;
  settleLimitMs: number;
}

const SETTLE_LIMIT_MS = 3000;
const METRICS_LIMIT_MS = 200;

function within(work: Promise<void>, ms: number): Promise<void> {
  return Promise.race([
    work.catch(() => {}),
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
  ]);
}

async function waitForSync(): Promise<void> {
  if (useSyncStore.getState().syncStatus !== "syncing") return;
  await new Promise<void>((resolve) => {
    const unsubscribe = useSyncStore.subscribe((state) => {
      if (state.syncStatus === "syncing") return;
      unsubscribe();
      resolve();
    });
  });
}

const defaultSteps: ShutdownSteps = {
  leaveTutorial: deactivateTutorialDatabase,
  flushEdits: flushPendingEdits,
  async settleBackgroundWork() {
    await Promise.all([whenBackupQueueIdle(), waitForSync()]);
  },
  async flushMetrics() {
    metricsService.endSession();
    await metricsService.flushNow();
  },
  async exit() {
    const { exit } = await import("@tauri-apps/plugin-process");
    await exit(0);
  },
  async restart() {
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  },
  async install() {
    throw new Error("No downloaded Update to install");
  },
  settleLimitMs: SETTLE_LIMIT_MS,
};

export async function runShutdown(
  mode: ShutdownMode,
  overrides: Partial<ShutdownSteps> = {}
): Promise<void> {
  const steps = { ...defaultSteps, ...overrides };
  steps.leaveTutorial();
  try {
    await steps.flushEdits();
  } catch (error) {
    if (mode !== "exit") throw error;
    console.warn("Edit Session not saved before exit", error);
  }
  await within(steps.settleBackgroundWork(), steps.settleLimitMs);
  await within(steps.flushMetrics(), METRICS_LIMIT_MS);
  if (mode === "install") await steps.install();
  else await (mode === "restart" ? steps.restart() : steps.exit());
}
