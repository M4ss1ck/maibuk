import { useEffect, useState } from "react";
import { isEntityChange, onChange } from "@/features/sync/change-feed";
import type { RemoteItemState } from "@/features/sync/remote-port";
import { useSyncStore } from "@/features/sync/store";
import { fetchRemoteNoteState, isNoteOutOfSync } from "@/features/sync/sync-engine";
import { isTutorialLibraryActive } from "@/features/tutorial/library-switch";

export function useNoteOutOfSync(noteId: string | undefined): boolean {
  const syncStatus = useSyncStore((state) => state.syncStatus);
  const [outOfSyncId, setOutOfSyncId] = useState<string | null>(null);
  const isRunning = syncStatus === "syncing" || syncStatus === "awaiting-confirmation";

  useEffect(() => {
    if (!noteId || isRunning || isTutorialLibraryActive()) return;

    let latestCheck = 0;
    let stopped = false;
    let seen: RemoteItemState | undefined;

    const check = async () => {
      latestCheck += 1;
      const thisCheck = latestCheck;
      const outOfSync = await isNoteOutOfSync(noteId, seen).catch(() => false);
      if (!stopped && thisCheck === latestCheck) setOutOfSyncId(outOfSync ? noteId : null);
    };

    void check();
    fetchRemoteNoteState(noteId).then(
      (state) => {
        seen = state;
        if (!stopped) void check();
      },
      () => {}
    );
    const stopChanges = onChange((signal) => {
      if (isEntityChange(signal) && signal.entity === "note" && signal.id === noteId) void check();
    });

    return () => {
      stopped = true;
      stopChanges();
    };
  }, [noteId, isRunning]);

  return noteId !== undefined && outOfSyncId === noteId;
}
