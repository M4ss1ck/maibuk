import { useSyncStore } from "@/features/sync/store";
import { IS_DESKTOP, setTraySyncing } from "@/lib/platform";

let installed = false;

export function installTraySyncIndicator(): void {
  if (!IS_DESKTOP || installed) return;
  installed = true;
  useSyncStore.subscribe((state, prevState) => {
    const isSyncing = state.syncStatus === "syncing";
    const wasSyncing = prevState.syncStatus === "syncing";
    if (isSyncing !== wasSyncing) {
      setTraySyncing(isSyncing).catch(() => {});
    }
  });
}
