import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Modal } from "@/components/ui";
import { toast } from "@/components/ui/Toast";
import { ChevronDownIcon } from "@/components/icons";
import { exportDatabase, resetDatabase } from "@/lib/db";
import { loadLibraryFile, packLibraryFile } from "@/features/backup/library-file";
import { flushPendingEdits } from "@/features/sync/pending-edits";
import { getFileSystem, IS_TAURI, getDialog, getWebDialog } from "@/lib/platform";
import { createPreRestoreBackupOrThrow } from "@/features/backup/lifecycle";
import { useSettingsRevealStore } from "@/features/settings/settings-reveal-store";
import { resetAllSettings } from "@/features/settings/reset-all";
import { SettingRow } from "@/components/settings/SettingRow";
import { SettingsSection, SETTINGS_ROW_CLASS } from "@/components/settings/SettingsSection";
import { useShortcuts } from "@/lib/shortcuts";

export function AdvancedSection() {
  const { t } = useTranslation();
  const advancedOpen = useSettingsRevealStore((state) => state.advancedOpen);
  const setAdvancedOpen = useSettingsRevealStore((state) => state.setAdvancedOpen);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetSettingsModalOpen, setResetSettingsModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isResettingSettings, setIsResettingSettings] = useState(false);
  useEffect(() => () => setAdvancedOpen(false), [setAdvancedOpen]);

  useShortcuts([
    {
      id: "settings.resetSettings",
      onTrigger: () => setResetSettingsModalOpen(true),
    },
  ]);

  const handleExportDatabase = async () => {
    setIsExporting(true);
    try {
      const data = await packLibraryFile(await exportDatabase());
      const filename = `maibuk-backup-${new Date().toISOString().split("T")[0]}.zip`;

      if (IS_TAURI) {
        const dialog = await getDialog();
        const path = await dialog.save({
          defaultPath: filename,
          filters: [{ name: "ZIP", extensions: ["zip"] }],
        });
        if (path) {
          const fs = await getFileSystem();
          await fs.writeFile(path, data);
        }
      } else {
        const fs = await getFileSystem();
        fs.downloadFile(filename, data, "application/zip");
      }
    } catch (error) {
      console.error("Failed to export database:", error);
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportDatabase = async () => {
    setIsImporting(true);
    try {
      let content: Uint8Array | null = null;

      if (IS_TAURI) {
        const dialog = await getDialog();
        const path = await dialog.open({
          filters: [{ name: t("settings.exportDatabase"), extensions: ["zip", "sql"] }],
        });
        if (path) {
          const fs = await getFileSystem();
          content = await fs.readFile(path);
        }
      } else {
        const webDialog = await getWebDialog();
        const file = await webDialog.openWithData({
          filters: [{ name: t("settings.exportDatabase"), extensions: ["zip", "sql"] }],
        });
        if (file) {
          content = file.data;
        }
      }

      if (content) {
        await flushPendingEdits();
        await createPreRestoreBackupOrThrow();
        await loadLibraryFile(content);
        window.location.reload();
      }
    } catch (error) {
      console.error("Failed to import database:", error);
      alert(
        error instanceof Error && error.message === "DUMP_TOO_NEW"
          ? t("backup.dumpTooNew")
          : t("settings.importDatabaseFailed")
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleResetDatabase = async () => {
    setIsResetting(true);
    try {
      await createPreRestoreBackupOrThrow();
      await resetDatabase();
      setResetModalOpen(false);
      window.location.reload();
    } catch (error) {
      console.error("Failed to reset database:", error);
      alert(t("settings.resetDatabaseFailed"));
    } finally {
      setIsResetting(false);
    }
  };

  const handleResetSettings = async () => {
    setIsResettingSettings(true);
    try {
      await resetAllSettings();
      setResetSettingsModalOpen(false);
    } catch (error) {
      console.error("Failed to reset settings:", error);
      toast.error(t("settings.resetSettingsFailed"));
    } finally {
      setIsResettingSettings(false);
    }
  };

  return (
    <>
      <SettingsSection
        sectionId="advanced"
        title={t("settings.advanced")}
        tone="destructive"
        data-tutorial="settings.advanced"
        renderTitle={(heading) => (
          <button
            type="button"
            onClick={() => setAdvancedOpen(!advancedOpen)}
            aria-expanded={advancedOpen}
            className="flex items-center justify-between w-full text-left"
          >
            {heading}
            <ChevronDownIcon
              className={`w-5 h-5 text-muted-foreground transition-transform ${advancedOpen ? "rotate-180" : ""}`}
            />
          </button>
        )}
      >
        {advancedOpen && (
          <>
            <SettingRow id="exportDatabase" className={SETTINGS_ROW_CLASS}>
              <Button
                variant="primary"
                size="sm"
                onClick={handleExportDatabase}
                disabled={isExporting}
              >
                {isExporting ? t("common.loading") : t("settings.exportDatabaseButton")}
              </Button>
            </SettingRow>

            <SettingRow id="importDatabase" className={SETTINGS_ROW_CLASS}>
              <Button
                variant="primary"
                size="sm"
                onClick={handleImportDatabase}
                disabled={isImporting}
              >
                {isImporting ? t("common.loading") : t("settings.importDatabaseButton")}
              </Button>
            </SettingRow>

            <SettingRow
              id="resetDatabase"
              labelClassName="font-medium text-destructive"
              className={SETTINGS_ROW_CLASS}
            >
              <Button variant="destructive" size="sm" onClick={() => setResetModalOpen(true)}>
                {t("settings.resetDatabaseButton")}
              </Button>
            </SettingRow>

            <SettingRow
              id="resetSettings"
              labelClassName="font-medium text-destructive"
              className={SETTINGS_ROW_CLASS}
            >
              <Button
                variant="destructive"
                size="sm"
                data-command="settings.resetSettings"
                onClick={() => setResetSettingsModalOpen(true)}
              >
                {t("settings.resetSettings")}
              </Button>
            </SettingRow>
          </>
        )}
      </SettingsSection>

      <Modal
        isOpen={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title={t("settings.resetDatabase")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetModalOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" onClick={handleResetDatabase} disabled={isResetting}>
              {isResetting ? t("common.loading") : t("settings.confirmReset")}
            </Button>
          </>
        }
      >
        <p className="text-muted-foreground">{t("settings.resetDatabaseConfirm")}</p>
      </Modal>

      <Modal
        isOpen={resetSettingsModalOpen}
        onClose={() => setResetSettingsModalOpen(false)}
        title={t("settings.resetTitle")}
        role="alertdialog"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetSettingsModalOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={handleResetSettings}
              disabled={isResettingSettings}
            >
              {isResettingSettings ? t("common.loading") : t("settings.reset")}
            </Button>
          </>
        }
      >
        <p className="text-muted-foreground">{t("settings.resetBody")}</p>
      </Modal>
    </>
  );
}
