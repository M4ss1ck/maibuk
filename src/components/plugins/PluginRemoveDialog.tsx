import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Checkbox } from "@/components/ui/Checkbox";
import { PluginConfirmDialog } from "@/components/plugins/PluginConfirmDialog";

interface PluginRemoveDialogProps {
  isOpen: boolean;
  name: string;
  builtIn: boolean;
  onClose: () => void;
  onConfirm: (deleteData: boolean) => void;
}

export function PluginRemoveDialog({
  isOpen,
  name,
  builtIn,
  onClose,
  onConfirm,
}: PluginRemoveDialogProps) {
  const { t } = useTranslation();
  const [deleteData, setDeleteData] = useState(false);
  const checkboxId = useId();

  if (!isOpen) return null;

  return (
    <PluginConfirmDialog
      isOpen={isOpen}
      title={t("plugins.management.removeTitleNamed", { name })}
      text={t("plugins.management.removeText")}
      confirmLabel={t("plugins.management.confirm")}
      onClose={onClose}
      onConfirm={() => onConfirm(deleteData)}
    >
      {!builtIn && (
        <p className="mt-2 text-sm text-destructive">{t("plugins.management.thirdWarning")}</p>
      )}
      <div className="mt-3 flex items-center gap-2">
        <Checkbox
          id={checkboxId}
          checked={deleteData}
          onChange={setDeleteData}
          label={t("plugins.management.deleteAlso")}
        />
        <label htmlFor={checkboxId} className="text-sm">
          {t("plugins.management.deleteAlso")}
        </label>
      </div>
    </PluginConfirmDialog>
  );
}
