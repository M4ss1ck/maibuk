import { useCallback, useState } from "react";
import { getPassphrase } from "@/features/sync/crypto";
import { useSyncStore } from "@/features/sync/store";
import { useConflictStore } from "@/features/sync/conflict-store";
import type { ConflictResolver, SyncOptions } from "@/features/sync/types";

export function useSyncFlow() {
  const { syncAll } = useSyncStore();
  const [showPassphraseDialog, setShowPassphraseDialog] = useState(false);
  const [pendingSyncAfterPassphrase, setPendingSyncAfterPassphrase] = useState(false);
  const [pendingSyncOptions, setPendingSyncOptions] = useState<Partial<SyncOptions> | undefined>();

  const onConflict: ConflictResolver = useConflictStore((state) => state.requestConflict);

  const closePassphraseDialog = useCallback(() => {
    setShowPassphraseDialog(false);
    setPendingSyncAfterPassphrase(false);
    setPendingSyncOptions(undefined);
  }, []);

  const requestPassphraseForSync = useCallback((options?: Partial<SyncOptions>) => {
    setPendingSyncAfterPassphrase(true);
    setPendingSyncOptions(options);
    setShowPassphraseDialog(true);
  }, []);

  const syncAllWithSessionPassphrase = useCallback(
    async (options?: Partial<SyncOptions>) => {
      const passphrase = getPassphrase();
      if (!passphrase) {
        requestPassphraseForSync(options);
        return false;
      }

      await syncAll(passphrase, onConflict, options);
      return true;
    },
    [requestPassphraseForSync, syncAll, onConflict]
  );

  const completePassphraseFlow = useCallback(async () => {
    setShowPassphraseDialog(false);

    if (!pendingSyncAfterPassphrase) return false;

    const passphrase = getPassphrase();
    if (!passphrase) {
      setPendingSyncAfterPassphrase(false);
      return false;
    }

    try {
      await syncAll(passphrase, onConflict, pendingSyncOptions);
      return true;
    } catch {
      return false;
    } finally {
      setPendingSyncAfterPassphrase(false);
      setPendingSyncOptions(undefined);
    }
  }, [pendingSyncAfterPassphrase, pendingSyncOptions, syncAll, onConflict]);

  return {
    showPassphraseDialog,
    closePassphraseDialog,
    requestPassphraseForSync,
    syncAllWithSessionPassphrase,
    completePassphraseFlow,
    onConflict,
  };
}
