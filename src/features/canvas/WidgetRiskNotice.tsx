import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Modal } from "@/components/ui/Modal";
import { useSettingsStore } from "@/features/settings/store";

/** The notice informs only: the Widget is placed whatever the author does with it. */
export function WidgetRiskNotice({
  isOpen,
  onClose,
  kind = "widget",
}: {
  isOpen: boolean;
  onClose: () => void;
  kind?: "widget" | "network";
}) {
  const { t } = useTranslation();
  const checkboxId = useId();
  const [dontShow, setDontShow] = useState(false);
  const setWidgetRiskNoticeDismissed = useSettingsStore(
    (state) => state.setWidgetRiskNoticeDismissed
  );
  const setWidgetNetworkNoticeDismissed = useSettingsStore(
    (state) => state.setWidgetNetworkNoticeDismissed
  );

  useEffect(() => {
    if (isOpen) setDontShow(false);
  }, [isOpen]);

  const close = () => {
    if (dontShow) {
      if (kind === "network") setWidgetNetworkNoticeDismissed(true);
      else setWidgetRiskNoticeDismissed(true);
    }
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title={t(kind === "network" ? "canvas.widgetNetworkTitle" : "canvas.widgetRiskTitle")}
      footer={
        <Button variant="primary" onClick={close}>
          {t("common.ok")}
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">
        {t(kind === "network" ? "canvas.widgetNetworkBody" : "canvas.widgetRiskBody")}
      </p>
      <div className="mt-4 flex items-center gap-2">
        <Checkbox
          id={checkboxId}
          checked={dontShow}
          onChange={setDontShow}
          label={t("canvas.widgetRiskDontShow")}
        />
        <label htmlFor={checkboxId} className="text-sm">
          {t("canvas.widgetRiskDontShow")}
        </label>
      </div>
    </Modal>
  );
}
