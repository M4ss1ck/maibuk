import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

interface ReplaceBuiltInDialogProps {
  isOpen: boolean;
  onClose: () => void;
  name: string;
  onConfirm: () => void;
}

export function ReplaceBuiltInDialog({
  isOpen,
  onClose,
  name,
  onConfirm,
}: ReplaceBuiltInDialogProps) {
  const { t } = useTranslation();
  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t("plugins.replaceTitle")}
      role="alertdialog"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            {t("plugins.replace")}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{t("plugins.replaceBody", { name })}</p>
    </Modal>
  );
}
