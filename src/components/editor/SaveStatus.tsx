import { useTranslation } from "react-i18next";
import { CheckIcon, SaveIcon, SpinnerIcon } from "@/components/icons";
import { Tooltip } from "@/components/ui";

interface SaveStatusProps {
  status: "idle" | "saving" | "saved" | "error";
  pending?: boolean;
  onSave: () => void;
  disabled?: boolean;
}

export function SaveStatus({ status, pending = false, onSave, disabled }: SaveStatusProps) {
  const { t } = useTranslation();
  const saveState =
    status === "error" ? "error" : pending || status === "saving" ? "pending" : status;

  if (status === "error") {
    return (
      <span
        className="flex items-center gap-1 text-sm text-destructive"
        data-save-state={saveState}
      >
        <span role="status">{t("editor.notSaved")}</span>
        <Tooltip content={t("editor.retrySave")} shortcut="common.save">
          <button
            type="button"
            onClick={onSave}
            disabled={disabled}
            aria-label={t("editor.retrySave")}
            className="p-2 rounded transition-colors text-destructive hover:text-primary"
          >
            <SaveIcon className="w-5 h-5 shrink-0" />
          </button>
        </Tooltip>
      </span>
    );
  }

  if (status === "saving") {
    return (
      <span
        className="flex items-center gap-1 text-sm text-muted-foreground"
        data-save-state={saveState}
      >
        <SpinnerIcon className="w-5 h-5 shrink-0 animate-spin" />
        <span className="hidden sm:inline">{t("editor.saving")}</span>
      </span>
    );
  }

  if (status === "saved") {
    return (
      <span className="flex items-center gap-1 text-sm text-success" data-save-state={saveState}>
        <CheckIcon className="w-5 h-5 shrink-0" />
        <span className="hidden sm:inline">{t("editor.saved")}</span>
      </span>
    );
  }

  return (
    <Tooltip content={t("common.save")} shortcut="common.save">
      <button
        type="button"
        onClick={onSave}
        disabled={disabled}
        data-save-state={saveState}
        aria-label={t("common.save")}
        className="p-2 rounded transition-colors text-muted-foreground hover:text-primary"
      >
        <SaveIcon className="w-5 h-5 shrink-0" />
      </button>
    </Tooltip>
  );
}
