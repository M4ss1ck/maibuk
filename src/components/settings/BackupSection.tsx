import { useState, useEffect, useCallback, useId, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  BACKUP_DIRECTORY_NOT_APPROVED,
  createBackup,
  forgetBackupDirectory,
  getDefaultBackupDirectory,
  IS_DESKTOP,
  pickBackupDirectory,
  requestBackupDirectory,
} from "@/lib/platform";
import { BackupService } from "@/features/backup/backup-service";
import { errorFields, recordDiagnostic } from "@/features/diagnostics";
import {
  formatBackupDate,
  isAbsoluteDirectoryPath,
  isSameDirectory,
} from "@/features/backup/utils";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { toast } from "@/components/ui/Toast";
import { filterRows } from "@/features/data-table";
import type { BackupEntry } from "@/lib/platform/types";
import { useSettingsStore } from "@/features/settings/store";
import { BACKUP_LIST_PAGE_SIZE_OPTIONS } from "@/features/settings/types";
import { SettingRow } from "@/components/settings/SettingRow";
import { SETTINGS_ROW_CLASS } from "@/components/settings/SettingsSection";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";

const SIZE_WARNING_THRESHOLD = 500 * 1024 * 1024;

export function BackupSection() {
  const { t, i18n } = useTranslation();
  const {
    backupRetention,
    backupDirectory,
    backupListPageSize,
    setBackupRetention,
    setBackupDirectory,
    setBackupListPageSize,
  } = useSettingsStore();
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [service, setService] = useState<BackupService | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [directoryDraft, setDirectoryDraft] = useState<string | null>(null);
  const [defaultDirectory, setDefaultDirectory] = useState<string | null>(null);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [directoryNeedsApproval, setDirectoryNeedsApproval] = useState(false);
  const [serviceGeneration, setServiceGeneration] = useState(0);
  const directoryInputId = useId();
  const directoryInputRef = useRef<HTMLInputElement>(null);
  const committingDirectoryRef = useRef(false);

  const effectiveDirectory = backupDirectory ?? defaultDirectory;
  const directoryValue = directoryDraft ?? effectiveDirectory ?? "";

  useEffect(() => {
    let cancelled = false;

    void getDefaultBackupDirectory()
      .then((path) => {
        if (!cancelled) setDefaultDirectory(path);
      })
      .catch((error) => {
        console.warn("Failed to resolve the default backup directory:", error);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const applyDirectory = useCallback(
    (next: string | null) => {
      setDirectoryDraft(null);
      setDirectoryError(null);
      setDirectoryNeedsApproval(false);
      if (next === backupDirectory) {
        setServiceGeneration((generation) => generation + 1);
        return;
      }
      setBackupDirectory(next);
      if (next === null) {
        void forgetBackupDirectory().catch((error) => {
          console.warn("Failed to forget the backup directory approval:", error);
        });
      }
    },
    [backupDirectory, setBackupDirectory]
  );

  const commitDirectoryDraft = useCallback(async () => {
    const draft = directoryDraft ?? (directoryNeedsApproval ? backupDirectory : null);
    if (draft === null || committingDirectoryRef.current) return;
    const trimmed = draft.trim();
    if (!trimmed || (defaultDirectory !== null && isSameDirectory(trimmed, defaultDirectory))) {
      applyDirectory(null);
      return;
    }
    if (
      !directoryNeedsApproval &&
      backupDirectory !== null &&
      isSameDirectory(trimmed, backupDirectory)
    ) {
      setDirectoryDraft(null);
      setDirectoryError(null);
      return;
    }
    if (!isAbsoluteDirectoryPath(trimmed)) {
      setDirectoryError(t("backup.directoryNotAbsolute"));
      return;
    }

    committingDirectoryRef.current = true;
    try {
      if (await requestBackupDirectory(trimmed, i18n.language)) {
        applyDirectory(trimmed);
      } else {
        setDirectoryDraft(null);
        setDirectoryError(null);
      }
    } catch (error) {
      console.error("Failed to approve the backup directory:", error);
      setDirectoryError(t("backup.directoryAccessFailed"));
    } finally {
      committingDirectoryRef.current = false;
    }
  }, [
    applyDirectory,
    backupDirectory,
    defaultDirectory,
    directoryDraft,
    directoryNeedsApproval,
    i18n.language,
    t,
  ]);

  useEffect(() => {
    let cancelled = false;

    async function loadService(): Promise<void> {
      setLoading(true);
      try {
        const adapter = await createBackup(backupDirectory);
        const svc = new BackupService(adapter);
        if (cancelled) return;
        setService(svc);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof Error && error.message === BACKUP_DIRECTORY_NOT_APPROVED) {
          setDirectoryNeedsApproval(true);
          setDirectoryError(t("backup.directoryNeedsApproval"));
        } else {
          setErrorMessage(t("backup.loadFailed"));
        }
        setLoading(false);
      }
    }

    setService(null);
    setBackups([]);
    void loadService();

    return () => {
      cancelled = true;
    };
  }, [backupDirectory, serviceGeneration, t]);

  const refresh = useCallback(async () => {
    if (!service) return;
    const entries = await service.listBackups();
    setBackups(entries);
  }, [service]);

  useEffect(() => {
    let cancelled = false;

    async function loadEntries(): Promise<void> {
      if (!service) return;
      setLoading(true);
      try {
        const entries = await service.listBackups();
        if (cancelled) return;
        setBackups(entries);
      } catch {
        if (!cancelled) {
          setErrorMessage(t("backup.loadFailed"));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadEntries();

    return () => {
      cancelled = true;
    };
  }, [service, t]);

  const handleCreate = useCallback(async () => {
    if (!service) return;
    setErrorMessage(null);
    try {
      await service.createBackup("manual");
      toast.success(t("backup.backupCreated"));
      try {
        await service.pruneBackups(backupRetention);
      } catch {
        console.warn("Failed to prune backups after manual backup creation.");
      }
    } catch (error) {
      console.error("Failed to create backup:", error);
      if (error instanceof Error && error.message === "BACKUP_EMPTY") {
        setErrorMessage(t("backup.backupEmpty"));
      } else {
        void recordDiagnostic({ kind: "backup-failure", trigger: "manual", ...errorFields(error) });
        setErrorMessage(t("backup.createFailed"));
      }
    } finally {
      await refresh().catch(() => {});
    }
  }, [service, backupRetention, refresh, t]);

  const handleChooseDirectory = useCallback(async () => {
    let path: string | null;
    try {
      path = await pickBackupDirectory(directoryDraft?.trim() || effectiveDirectory || undefined);
    } catch (error) {
      console.error("Failed to choose the backup directory:", error);
      setDirectoryError(t("backup.directoryAccessFailed"));
      return;
    }
    if (!path) {
      if (directoryDraft !== null) directoryInputRef.current?.focus();
      return;
    }
    applyDirectory(defaultDirectory && isSameDirectory(path, defaultDirectory) ? null : path);
  }, [applyDirectory, defaultDirectory, directoryDraft, effectiveDirectory, t]);

  const handleDelete = useCallback(
    async (filename: string) => {
      if (!service) return;
      setErrorMessage(null);
      try {
        await service.deleteBackup(filename);
      } catch (error) {
        console.error("Failed to delete backup:", error);
        setErrorMessage(t("backup.deleteFailed"));
      } finally {
        await refresh().catch(() => {});
      }
    },
    [service, refresh, t]
  );

  const handleBulkDelete = useCallback(
    async (filenames: readonly string[]) => {
      if (!service) return;
      setErrorMessage(null);
      const { deleted, failed } = await service.deleteBackups([...filenames]);
      if (deleted.length > 0) {
        toast.success(t("backup.deletedCount", { count: deleted.length }));
      }
      await refresh().catch(() => {});
      if (failed.length > 0) {
        setErrorMessage(t("backup.deleteSomeFailed", { count: failed.length }));
      }
    },
    [refresh, service, t]
  );

  const handleRestore = useCallback(
    async (filename: string) => {
      if (!service) return;
      setErrorMessage(null);
      try {
        await service.restoreBackup(filename);
        toast.success(t("backup.restoreSuccess"));
      } catch (error) {
        console.error("Backup restore failed:", error);
        if (error instanceof Error) {
          if (error.message === "BACKUP_CORRUPT") {
            setErrorMessage(t("backup.backupCorrupt"));
          } else if (error.message === "DUMP_TOO_NEW") {
            setErrorMessage(t("backup.dumpTooNew"));
          } else if (error.message === "RESTORE_INVALID") {
            setErrorMessage(t("backup.restoreInvalid"));
          } else if (error.message.startsWith("RESTORE_FAILED:")) {
            const detail = error.message.slice("RESTORE_FAILED: ".length);
            setErrorMessage(`${t("backup.restoreFailed")}\n\n${detail}`);
          } else {
            setErrorMessage(t("backup.restoreFailed"));
          }
        } else {
          setErrorMessage(t("backup.restoreFailed"));
        }
      } finally {
        setConfirmRestore(null);
        await refresh().catch(() => {});
      }
    },
    [refresh, service, t]
  );

  const totalCount = backups.length;
  const totalSizeBytes = backups.reduce((sum, backup) => sum + backup.sizeBytes, 0);
  const pageSizeOptions = BACKUP_LIST_PAGE_SIZE_OPTIONS.map((size) => ({
    value: size,
    label: String(size),
  }));

  const columns = useMemo<DataTableColumnDef<BackupEntry>[]>(
    () => [
      {
        id: "createdAt",
        kind: "datetime",
        value: (row) => row.createdAt.getTime(),
        filter: "date-range",
        header: t("backup.columnDate"),
        cell: (row) => formatBackupDate(row.createdAt, i18n.language),
      },
      {
        id: "trigger",
        kind: "badge",
        value: (row) => row.trigger,
        filter: "facet",
        header: t("backup.columnTrigger"),
        cell: (row) => t(`backup.trigger.${row.trigger}`),
      },
      {
        id: "sizeBytes",
        kind: "bytes",
        value: (row) => row.sizeBytes,
        header: t("backup.columnSize"),
        cell: (row) =>
          row.sizeBytes < 1024 ? `${row.sizeBytes} B` : `${(row.sizeBytes / 1024).toFixed(0)} KB`,
      },
    ],
    [i18n.language, t]
  );

  return (
    <>
      <SettingRow id="backupRetention" className={SETTINGS_ROW_CLASS}>
        <div className="w-28">
          <Input
            type="number"
            aria-label={t("backup.retentionLimit")}
            min={1}
            max={100}
            value={backupRetention}
            onChange={(e) => setBackupRetention(Number(e.target.value))}
          />
        </div>
      </SettingRow>

      {IS_DESKTOP && (
        <SettingRow
          id="backupDirectory"
          labelHidden
          className={`flex flex-col gap-3 py-3 @sm:flex-row ${directoryError ? "@sm:items-start" : "@sm:items-end"}`}
          onBlur={(e) => {
            if (e.currentTarget.contains(e.relatedTarget) || !document.hasFocus()) return;
            void commitDirectoryDraft();
          }}
        >
          <Input
            ref={directoryInputRef}
            id={directoryInputId}
            label={t("backup.directoryLabel")}
            value={directoryValue}
            error={directoryError ?? undefined}
            onChange={(e) => {
              setDirectoryDraft(e.target.value);
              if (!directoryNeedsApproval) setDirectoryError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isIgnoredKeyEvent(e.nativeEvent)) {
                e.preventDefault();
                void commitDirectoryDraft();
              } else if (e.key === "Escape" && directoryDraft !== null) {
                e.preventDefault();
                setDirectoryDraft(null);
                if (!directoryNeedsApproval) setDirectoryError(null);
              }
            }}
            placeholder={t("backup.directoryPlaceholder")}
          />
          <Button
            variant="secondary"
            className={`shrink-0 h-11 ${directoryError ? "@sm:mt-[1.625rem]" : ""}`}
            onClick={() => void handleChooseDirectory()}
          >
            {t("backup.chooseDirectory")}
          </Button>
        </SettingRow>
      )}

      <SettingRow id="backupCreate" labelHidden className="py-3">
        <Button variant="primary" onClick={handleCreate} disabled={!service}>
          {t("backup.createBackup")}
        </Button>
      </SettingRow>

      {totalSizeBytes > SIZE_WARNING_THRESHOLD && (
        <p className="py-3 text-sm text-destructive">{t("backup.sizeWarning")}</p>
      )}

      <SettingRow id="backupsList" visuallyHiddenLabel className="py-3">
        {loading && totalCount === 0 ? (
          <p role="status" data-settings-loading className="text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        ) : totalCount === 0 ? (
          <p className="text-sm text-muted-foreground">{t("backup.noBackups")}</p>
        ) : (
          <div className="space-y-3">
            <DataTable
              tableId="settings.backups"
              label={t("backup.title")}
              columns={columns}
              rows={backups}
              getRowId={(row) => row.filename}
              selectable
              pageSize={backupListPageSize}
              rowActions={(row) => [
                {
                  id: "restore",
                  label: t("backup.restoreBackup"),
                  commandId: "settings.restoreBackup",
                  onAction: () => setConfirmRestore(row.filename),
                },
                {
                  id: "delete",
                  label: t("backup.deleteBackup"),
                  commandId: "settings.deleteBackup",
                  isDestructive: true,
                  onAction: () => {
                    void handleDelete(row.filename);
                  },
                },
              ]}
              bulkActions={[
                // command-exempt: bulk actions are supplied by the Data Table owner, not menu entries
                {
                  id: "delete",
                  label: t("backup.deleteBackup"),
                  isDestructive: true,
                  onAction: (target) => {
                    const filenames =
                      target.ids !== null
                        ? [...target.ids]
                        : filterRows([...backups], [...columns], target.filter).map(
                            (backup) => backup.filename
                          );
                    void handleBulkDelete(filenames);
                  },
                },
              ]}
            />

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>{t("backup.itemsPerPage")}</span>
                <Select
                  ariaLabel={t("backup.itemsPerPage")}
                  value={backupListPageSize}
                  onChange={setBackupListPageSize}
                  options={pageSizeOptions}
                  minWidth="none"
                  className="w-20"
                />
              </div>
            </div>
          </div>
        )}
      </SettingRow>

      <Modal
        isOpen={confirmRestore !== null}
        onClose={() => setConfirmRestore(null)}
        title={t("backup.restoreBackup")}
        footer={
          <div className="flex gap-2">
            <Button
              variant="destructive"
              onClick={() => confirmRestore && handleRestore(confirmRestore)}
            >
              {t("backup.restoreBackup")}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmRestore(null)}>
              {t("backup.cancel")}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted-foreground">{t("backup.restoreConfirm")}</p>
      </Modal>

      <Modal
        isOpen={errorMessage !== null}
        onClose={() => setErrorMessage(null)}
        title={t("backup.title")}
        footer={
          <Button variant="primary" onClick={() => setErrorMessage(null)}>
            {t("backup.ok")}
          </Button>
        }
      >
        <p className="text-sm text-destructive">{errorMessage}</p>
      </Modal>
    </>
  );
}
