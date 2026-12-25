import { useTranslation } from "react-i18next";
import { LogOut, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useSyncStore } from "@/features/sync/store";
import { useNoteOutOfSync } from "@/features/sync/useNoteOutOfSync";
import type { SyncOptions, SyncScope } from "@/features/sync/types";
import { SyncControls } from "@/components/sync/SyncControls";
import { timeAgo } from "@/components/notes/timeAgo";
import { Tooltip } from "@/components/ui";

interface SyncPanelProps {
  onClose: () => void;
  onSync: (options?: Partial<SyncOptions>) => Promise<void>;
  defaultScope?: SyncScope;
  noteId?: string;
  onSyncNote?: (noteId: string) => Promise<void>;
}

export function SyncPanel({
  onClose,
  onSync,
  defaultScope = "all",
  noteId,
  onSyncNote,
}: SyncPanelProps) {
  const { t, i18n } = useTranslation();
  const { userEmail, lastSyncedAt, syncError, syncStatus, logout } = useSyncStore();
  const isSyncing = syncStatus === "syncing";
  const noteOutOfSync = useNoteOutOfSync(noteId);
  const canSyncNote = noteOutOfSync && !isSyncing;

  const handleLogout = () => {
    logout();
    onClose();
  };

  const formatLastSynced = (tooltip = false): string => {
    if (!lastSyncedAt) return t("sync.neverSynced");
    if (tooltip) return new Date(lastSyncedAt * 1000).toLocaleString();
    return t("sync.lastSynced", {
      time: timeAgo(lastSyncedAt, i18n.language, t),
    });
  };

  return (
    <div>
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium truncate">{userEmail}</p>
          <Tooltip content={formatLastSynced(true)}>
            <p className="text-xs text-muted-foreground mt-0.5">{formatLastSynced()}</p>
          </Tooltip>
        </div>
        {noteId && onSyncNote && (
          <Tooltip
            content={t(noteOutOfSync || isSyncing ? "sync.syncThisNote" : "sync.noteInSync")}
          >
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              aria-label={t("sync.syncThisNote")}
              aria-disabled={!canSyncNote || undefined}
              onClick={() => {
                if (canSyncNote) onSyncNote(noteId).catch(() => {});
              }}
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
            </Button>
          </Tooltip>
        )}
      </div>

      {syncError && (
        <div className="px-4 py-2 bg-destructive/10 text-destructive text-xs">{syncError}</div>
      )}

      <div className="p-3 space-y-3">
        <SyncControls onSync={onSync} defaultScope={defaultScope} />

        <Button variant="destructive" size="sm" className="w-full" onClick={handleLogout}>
          <LogOut className="w-4 h-4" />
          {t("sync.logout")}
        </Button>
      </div>
    </div>
  );
}
