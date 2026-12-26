import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  CircleCheck,
  CircleX,
  ListChecks,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useSyncStore } from "@/features/sync/store";
import type { SyncDirection, SyncEntityType, SyncOptions, SyncScope } from "@/features/sync/types";

interface SyncControlsProps {
  onSync: (options?: Partial<SyncOptions>) => Promise<void>;
  layout?: "popover" | "settings";
  defaultScope?: SyncScope;
}

export function SyncControls({
  onSync,
  layout = "popover",
  defaultScope = "all",
}: SyncControlsProps) {
  const { t } = useTranslation();
  const { syncStatus, pendingDeletions, syncLog, confirmPendingDeletions, clearSyncLog } =
    useSyncStore();
  const [scope, setScope] = useState<SyncScope>(defaultScope);
  const [direction, setDirection] = useState<SyncDirection>("bidirectional");
  const [isLogOpen, setIsLogOpen] = useState(true);
  const isSettingsLayout = layout === "settings";

  const entityLabel = (entityType: SyncEntityType) =>
    entityType === "note"
      ? t("sync.entityNote")
      : entityType === "canvas"
        ? t("sync.entityCanvas")
        : entityType === "presentation"
          ? t("sync.entityPresentation")
          : t("sync.entityBook");

  const scopeOptions = useMemo(
    () => [
      { value: "all" as const, label: t("sync.scopeAll") },
      { value: "books" as const, label: t("sync.scopeBooks") },
      { value: "notes" as const, label: t("sync.scopeNotes") },
      { value: "canvases" as const, label: t("sync.scopeCanvases") },
      { value: "presentations" as const, label: t("sync.scopePresentations") },
      { value: "metrics" as const, label: t("sync.scopeMetrics") },
    ],
    [t]
  );

  const directionOptions = useMemo(
    () => [
      { value: "bidirectional" as const, label: t("sync.directionBidirectional") },
      { value: "pull" as const, label: t("sync.directionPull") },
      { value: "push" as const, label: t("sync.directionPush") },
    ],
    [t]
  );

  const deletionGroups = useMemo(() => {
    const local = pendingDeletions.filter((item) => !item.deletedRemotely);
    const remote = pendingDeletions.filter((item) => item.deletedRemotely);
    return [
      {
        titleKey: "sync.pendingDeletionsTitle" as const,
        descriptionKey: "sync.pendingDeletionsDescription" as const,
        items: local,
      },
      {
        titleKey: "sync.remoteDeletionsTitle" as const,
        descriptionKey: "sync.remoteDeletionsDescription" as const,
        items: remote,
      },
    ].filter((group) => group.items.length > 0);
  }, [pendingDeletions]);

  const hasLocalDeletions = pendingDeletions.some((item) => !item.deletedRemotely);
  const hasRemoteDeletions = pendingDeletions.some((item) => item.deletedRemotely);
  const confirmDeletionsKey =
    hasLocalDeletions && hasRemoteDeletions
      ? "sync.confirmDeletions"
      : hasRemoteDeletions
        ? "sync.confirmLocalDeletions"
        : "sync.confirmRemoteDeletions";

  const isSyncing = syncStatus === "syncing";

  const handleSync = async () => {
    if (isSyncing) return;
    try {
      await onSync({ scope, direction });
    } catch {}
  };

  const handleConfirmDeletions = async () => {
    const ids = pendingDeletions.map((item) => item.id);
    await confirmPendingDeletions(ids);
    await onSync({ scope, direction, confirmedDeletionIds: ids });
  };

  const syncButton = (
    <Button
      variant="primary"
      size="sm"
      className={`aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${isSettingsLayout ? "w-full sm:w-auto sm:min-w-36" : "w-full"}`}
      onClick={handleSync}
      aria-disabled={isSyncing || undefined}
    >
      <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
      {isSyncing ? t("sync.syncing") : t("sync.syncAll")}
    </Button>
  );

  return (
    <div className={isSettingsLayout ? "space-y-4" : "space-y-3"}>
      <div
        className={
          isSettingsLayout
            ? "grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
            : "grid grid-cols-2 gap-2"
        }
      >
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{t("sync.scope")}</p>
          <Select
            ariaLabel={t("sync.scope")}
            value={scope}
            onChange={setScope}
            options={scopeOptions}
            minWidth="none"
          />
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{t("sync.direction")}</p>
          <Select
            ariaLabel={t("sync.direction")}
            value={direction}
            onChange={setDirection}
            options={directionOptions}
            minWidth="none"
          />
        </div>
        {isSettingsLayout && syncButton}
      </div>

      {!isSettingsLayout && syncButton}

      {pendingDeletions.length > 0 && (
        <div className="rounded-lg border border-border bg-warning-bg p-3 text-warning-text">
          {deletionGroups.map((group, index) => (
            <div
              key={group.titleKey}
              className={`flex items-start gap-2 ${index > 0 ? "mt-3" : ""}`}
            >
              <Trash2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t(group.titleKey)}</p>
                <p className="mt-0.5 text-xs">{t(group.descriptionKey)}</p>
                <ul className="mt-2 space-y-1">
                  {group.items.map((item) => (
                    <li key={item.id} className="text-xs">
                      <span className="block truncate">
                        {item.title?.trim()
                          ? item.title
                          : t("sync.untitledItem", { entity: entityLabel(item.entityType) })}
                      </span>
                      {item.localUpdatedAt != null && (
                        <span className="block truncate text-muted-foreground">
                          {t("sync.localLastModified", {
                            date: new Date(item.localUpdatedAt * 1000).toLocaleString(),
                          })}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
          <Button
            variant="destructive"
            size="sm"
            className="mt-3 w-full"
            onClick={handleConfirmDeletions}
            disabled={syncStatus === "syncing"}
          >
            <Trash2 className="h-4 w-4" />
            {t(confirmDeletionsKey)}
          </Button>
        </div>
      )}

      {syncLog.length > 0 && (
        <div className="rounded-lg border border-border">
          <button
            type="button"
            onClick={() => setIsLogOpen((open) => !open)}
            className={`flex w-full items-center justify-between px-3 py-2 text-left ${
              isLogOpen ? "border-b border-border" : ""
            }`}
            aria-expanded={isLogOpen}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <ListChecks className="h-4 w-4" />
              <span>{t("sync.logTitle")}</span>
              <span className="text-xs text-muted-foreground">({syncLog.length})</span>
            </span>
            <ChevronDown
              className={`h-4 w-4 text-muted-foreground transition-transform ${
                isLogOpen ? "rotate-180" : ""
              }`}
            />
          </button>
          {isLogOpen && (
            <div className="px-3 py-2">
              <div className="max-h-40 overflow-y-auto">
                {syncLog.slice(0, 12).map((entry) => (
                  <div key={entry.id} className="py-1 text-xs">
                    <p
                      className={
                        entry.level === "error"
                          ? "text-destructive"
                          : entry.level === "warning"
                            ? "text-warning-text"
                            : entry.level === "success"
                              ? "text-success"
                              : "text-muted-foreground"
                      }
                    >
                      {entry.level === "error" ? (
                        <CircleX className="inline h-3 w-3 mr-1 shrink-0" aria-hidden />
                      ) : entry.level === "warning" ? (
                        <TriangleAlert className="inline h-3 w-3 mr-1 shrink-0" aria-hidden />
                      ) : entry.level === "success" ? (
                        <CircleCheck className="inline h-3 w-3 mr-1 shrink-0" aria-hidden />
                      ) : null}
                      {entry.message}
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-end">
                <Button variant="ghost" size="sm" onClick={clearSyncLog}>
                  {t("sync.clearLog")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
