import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Modal, Switch } from "@/components/ui";
import { toast } from "@/components/ui/Toast";
import { SettingRow } from "@/components/settings/SettingRow";
import { SettingsSection, SETTINGS_ROW_CLASS } from "@/components/settings/SettingsSection";
import { useShortcuts } from "@/lib/shortcuts";
import { getClipboard, openExternal } from "@/lib/platform";
import {
  isWebViewDebuggingAvailable,
  isWebViewDebuggingEnabled,
  setWebViewDebugging,
} from "@/lib/platform/webview-debugging";
import { useSettingsStore } from "@/features/settings/store";
import { saveBinaryFile } from "@/features/export/save-binary-file";
import {
  clearDiagnosticLog,
  collectProblemReport,
  problemReportFileName,
  problemReportIssueUrl,
  serializeProblemReport,
} from "@/features/diagnostics";

const JSON_FILTER = { name: "JSON", extensions: ["json"] };

export function DiagnosticsSection() {
  const { t } = useTranslation();
  const diagnosticLogEnabled = useSettingsStore((state) => state.diagnosticLogEnabled);
  const setDiagnosticLogEnabled = useSettingsStore((state) => state.setDiagnosticLogEnabled);
  const webViewDebuggingAvailable = isWebViewDebuggingAvailable();
  const [webViewDebuggingEnabled, setWebViewDebuggingEnabled] = useState(() =>
    isWebViewDebuggingEnabled()
  );
  const [confirmWebViewDebugging, setConfirmWebViewDebugging] = useState(false);
  const [previewReport, setPreviewReport] = useState<string | null>(null);
  const previewButtonRef = useRef<HTMLButtonElement>(null);

  const handlePreview = async () => {
    try {
      const report = await collectProblemReport();
      setPreviewReport(serializeProblemReport(report));
    } catch (error) {
      console.error("Failed to build the Problem Report:", error);
      toast.error(t("settings.diagnostics.failed"));
    }
  };

  const handleCopy = async () => {
    try {
      const serialized = serializeProblemReport(await collectProblemReport());
      const clipboard = await getClipboard();
      await clipboard.writeText(serialized);
      toast.success(t("settings.diagnostics.copied"));
    } catch (error) {
      console.error("Failed to copy the Problem Report:", error);
      toast.error(t("settings.diagnostics.failed"));
    }
  };

  const handleSave = async () => {
    try {
      const serialized = serializeProblemReport(await collectProblemReport());
      const bytes = new TextEncoder().encode(serialized);
      const saved = await saveBinaryFile(
        problemReportFileName(new Date()),
        bytes,
        "application/json",
        JSON_FILTER
      );
      if (saved) {
        toast.success(t("settings.diagnostics.saved"));
      }
    } catch (error) {
      console.error("Failed to save the Problem Report:", error);
      toast.error(t("settings.diagnostics.failed"));
    }
  };

  const handleReport = async () => {
    try {
      const report = await collectProblemReport();
      await openExternal(problemReportIssueUrl(report));
    } catch (error) {
      console.error("Failed to open the Problem Report issue:", error);
      toast.error(t("settings.diagnostics.failed"));
    }
  };

  const handleClear = async () => {
    try {
      await clearDiagnosticLog();
      toast.success(t("settings.diagnostics.cleared"));
    } catch (error) {
      console.error("Failed to clear the Diagnostic Log:", error);
      toast.error(t("settings.diagnostics.failed"));
    }
  };

  const handleWebViewDebuggingChange = (enabled: boolean) => {
    if (!webViewDebuggingAvailable) return;
    if (enabled) {
      setConfirmWebViewDebugging(true);
      return;
    }
    if (setWebViewDebugging(false)) {
      setWebViewDebuggingEnabled(false);
    }
  };

  const handleConfirmWebViewDebugging = () => {
    setConfirmWebViewDebugging(false);
    if (setWebViewDebugging(true)) {
      setWebViewDebuggingEnabled(true);
    }
  };

  useShortcuts([
    { id: "settings.diagnosticsPreview", onTrigger: () => void handlePreview() },
    { id: "settings.diagnosticsCopy", onTrigger: () => void handleCopy() },
    { id: "settings.diagnosticsSave", onTrigger: () => void handleSave() },
    { id: "settings.diagnosticsReport", onTrigger: () => void handleReport() },
    { id: "settings.diagnosticsClear", onTrigger: () => void handleClear() },
    {
      id: "settings.diagnosticsWebViewDebugging",
      onTrigger: () => handleWebViewDebuggingChange(!webViewDebuggingEnabled),
    },
  ]);

  return (
    <>
      <SettingsSection
        sectionId="diagnostics"
        title={t("settings.diagnostics.title")}
        data-tutorial="settings.diagnostics"
      >
        <SettingRow
          id="diagnosticLogEnabled"
          labelWrapperClassName="flex-1"
          className={SETTINGS_ROW_CLASS}
        >
          <Switch
            checked={diagnosticLogEnabled}
            onChange={setDiagnosticLogEnabled}
            label={t("settings.diagnostics.enabled")}
          />
        </SettingRow>

        {webViewDebuggingAvailable && (
          <SettingRow
            id="diagnosticsWebViewDebugging"
            labelWrapperClassName="flex-1"
            className={SETTINGS_ROW_CLASS}
          >
            <Switch
              checked={webViewDebuggingEnabled}
              onChange={handleWebViewDebuggingChange}
              label={t("settings.diagnostics.webViewDebuggingLabel")}
              data-command="settings.diagnosticsWebViewDebugging"
            />
          </SettingRow>
        )}

        <SettingRow
          id="diagnosticsPreview"
          labelWrapperClassName="flex-1"
          className={SETTINGS_ROW_CLASS}
        >
          <Button
            ref={previewButtonRef}
            variant="primary"
            size="sm"
            data-command="settings.diagnosticsPreview"
            onClick={() => void handlePreview()}
          >
            {t("settings.diagnostics.previewButton")}
          </Button>
        </SettingRow>

        <SettingRow
          id="diagnosticsCopy"
          labelWrapperClassName="flex-1"
          className={SETTINGS_ROW_CLASS}
        >
          <Button
            variant="secondary"
            size="sm"
            data-command="settings.diagnosticsCopy"
            onClick={() => void handleCopy()}
          >
            {t("settings.diagnostics.copyButton")}
          </Button>
        </SettingRow>

        <SettingRow
          id="diagnosticsSave"
          labelWrapperClassName="flex-1"
          className={SETTINGS_ROW_CLASS}
        >
          <Button
            variant="secondary"
            size="sm"
            data-command="settings.diagnosticsSave"
            onClick={() => void handleSave()}
          >
            {t("settings.diagnostics.saveButton")}
          </Button>
        </SettingRow>

        <SettingRow
          id="diagnosticsReport"
          labelWrapperClassName="flex-1"
          className={SETTINGS_ROW_CLASS}
        >
          <Button
            variant="secondary"
            size="sm"
            data-command="settings.diagnosticsReport"
            onClick={() => void handleReport()}
          >
            {t("settings.diagnostics.reportButton")}
          </Button>
        </SettingRow>

        <SettingRow
          id="diagnosticsClear"
          labelWrapperClassName="flex-1"
          className={SETTINGS_ROW_CLASS}
        >
          <Button
            variant="destructive"
            size="sm"
            data-command="settings.diagnosticsClear"
            onClick={() => void handleClear()}
          >
            {t("settings.diagnostics.clearButton")}
          </Button>
        </SettingRow>
      </SettingsSection>

      <Modal
        isOpen={confirmWebViewDebugging}
        onClose={() => setConfirmWebViewDebugging(false)}
        title={t("settings.diagnostics.webViewDebuggingConfirmTitle")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmWebViewDebugging(false)}>
              {t("settings.diagnostics.webViewDebuggingCancel")}
            </Button>
            <Button onClick={handleConfirmWebViewDebugging}>
              {t("settings.diagnostics.webViewDebuggingConfirm")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          {t("settings.diagnostics.webViewDebuggingConfirmBody")}
        </p>
      </Modal>

      <Modal
        isOpen={previewReport !== null}
        onClose={() => setPreviewReport(null)}
        title={t("settings.diagnostics.reportTitle")}
        size="lg"
        restoreFocusTarget={() => previewButtonRef.current}
      >
        <pre
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrollable report takes focus so arrow keys and Page Down scroll it
          tabIndex={0}
          data-autofocus
          className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/50 p-3 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        >
          {previewReport}
        </pre>
      </Modal>
    </>
  );
}
