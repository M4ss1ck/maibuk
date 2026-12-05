import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { WIDGET_TEMPLATES, type WidgetTemplate } from "@/features/canvas/widgetTemplates";

const TEMPLATE_LABEL_KEYS = {
  blank: "canvas.widgetTemplateBlank",
  calculator: "canvas.widgetTemplateCalculator",
  dice: "canvas.widgetTemplateDice",
} as const;

/** Every Widget insert goes through one of the starting points, in list order. */
export function WidgetTemplatePicker({
  isOpen,
  onPick,
  onClose,
}: {
  isOpen: boolean;
  onPick: (template: WidgetTemplate) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t("canvas.widgetPickerTitle")}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t("common.cancel")}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        {WIDGET_TEMPLATES.map((template) => (
          <Button key={template.id} variant="secondary" onClick={() => onPick(template)}>
            {t(TEMPLATE_LABEL_KEYS[template.id])}
          </Button>
        ))}
      </div>
    </Modal>
  );
}
