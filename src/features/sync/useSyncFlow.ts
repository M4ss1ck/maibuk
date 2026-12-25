import { useCallback, useState } from "react";
import { getPassphrase } from "@/features/sync/crypto";
import { useSyncStore } from "@/features/sync/store";
import { useConflictStore } from "@/features/sync/conflict-store";
import type { ConflictResolver, SyncOptions } from "@/features/sync/types";

type SyncRun = (passphrase: string, onConflict: ConflictResolver) => Promise<void>;

export function useSyncFlow() {
  const [showPassphraseDialog, setShowPassphraseDialog] = useState(false);
  const [pendingRun, setPendingRun] = useState<SyncRun | null>(null);

  const onConflict: ConflictResolver = useConflictStore((state) => state.requestConflict);

  const closePassphraseDialog = useCallback(() => {
    setShowPassphraseDialog(false);
    setPendingRun(null);
  }, []);

  const runWithPassphrase = useCallback(
    async (run: SyncRun) => {
      const passphrase = getPassphrase();
      if (!passphrase) {
        setPendingRun(() => run);
        setShowPassphraseDialog(true);
        return false;
      }

      await run(passphrase, onConflict);
      return true;
    },
    [onConflict]
  );

  const syncAllWithSessionPassphrase = useCallback(
    (options?: Partial<SyncOptions>) =>
      runWithPassphrase((passphrase, resolve) =>
        useSyncStore.getState().syncAll(passphrase, resolve, options)
      ),
    [runWithPassphrase]
  );

  const syncBookWithSessionPassphrase = useCallback(
    (bookId: string) =>
      runWithPassphrase((passphrase, resolve) =>
        useSyncStore.getState().syncSingleBook(bookId, passphrase, resolve)
      ),
    [runWithPassphrase]
  );

  const syncNoteWithSessionPassphrase = useCallback(
    (noteId: string) =>
      runWithPassphrase((passphrase, resolve) =>
        useSyncStore.getState().syncSingleNote(noteId, passphrase, resolve)
      ),
    [runWithPassphrase]
  );

  const completePassphraseFlow = useCallback(async () => {
    setShowPassphraseDialog(false);
    setPendingRun(null);

    const passphrase = getPassphrase();
    if (!pendingRun || !passphrase) return false;

    try {
      await pendingRun(passphrase, onConflict);
      return true;
    } catch {
      return false;
    }
  }, [pendingRun, onConflict]);

  return {
    showPassphraseDialog,
    closePassphraseDialog,
    syncAllWithSessionPassphrase,
    syncBookWithSessionPassphrase,
    syncNoteWithSessionPassphrase,
    completePassphraseFlow,
    onConflict,
  };
}
