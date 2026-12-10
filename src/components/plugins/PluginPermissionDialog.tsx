import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PluginPermissionList } from "@/components/plugins/PluginPermissionList";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import type { PluginManifest, PluginPermissionId } from "@/features/plugins/types";

interface PluginPermissionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  manifest: PluginManifest | null;
  onApprove: (optionalGranted: PluginPermissionId[]) => void;
}

export function PluginPermissionDialog({
  isOpen,
  onClose,
  manifest,
  onApprove,
}: PluginPermissionDialogProps) {
  const { t } = useTranslation();
  const [selection, setSelection] = useState<string[] | null>(null);
  const required = manifest?.permissions.required ?? [];
  const optional = manifest?.permissions.optional ?? [];

  useEffect(() => {
    if (!isOpen) setSelection(null);
  }, [isOpen]);

  if (!isOpen || manifest === null) return null;

  const chosen = selection ?? optional;
  const declared = [
    ...required,
    ...optional.filter((permission) => !required.includes(permission)),
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t("plugins.permissions.reviewTitle")}
      size="lg"
      footer={
        <Button onClick={() => onApprove(chosen as PluginPermissionId[])}>
          {t("plugins.permissions.approve")}
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">{t("plugins.permissions.responsibility")}</p>
      <p className="mt-2 text-sm text-muted-foreground">{t("plugins.permissions.first")}</p>
      <PluginPermissionList
        className="mt-3"
        declared={declared}
        required={required}
        checked={(permission) => required.includes(permission) || chosen.includes(permission)}
        onToggle={(permission, next) =>
          setSelection((current) => {
            const base = current ?? optional;
            return next ? [...base, permission] : base.filter((entry) => entry !== permission);
          })
        }
      />
      {manifest.customUi === true && (
        <p className="mt-3 rounded-lg border border-border bg-muted/30 p-3 text-sm">
          {t("plugins.permissions.frame")}
        </p>
      )}
    </Modal>
  );
}
