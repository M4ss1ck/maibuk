import { useEffect, useMemo, useState } from "react";
import { RadioButton, RadioField, RadioGroup } from "react-aria-components";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { PRESETS } from "@/features/covers/scene/defaults";
import { fitLabelsToText } from "@/features/covers/scene/fit-labels";
import { buildTemplateSceneV2, TEMPLATES } from "@/features/covers/scene/templates";
import { browserCoverMeasure, coverSceneSvg } from "@/features/covers/scene/svg";
import type { CoverSceneV2 } from "@/features/covers/scene/v2";

interface CoverTemplatePickerProps {
  isOpen: boolean;
  onClose(): void;
  presetId: string;
  title: string;
  author: string;
  hasLayers: boolean;
  onApply(scene: CoverSceneV2): void;
}

function thumbnail(templateId: string, title: string, author: string, presetId: string): string {
  const svg = coverSceneSvg(
    buildTemplateSceneV2(templateId, { title, author, presetId }),
    browserCoverMeasure
  );
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Picks a Cover Template and size preset for an empty Cover, or replaces a Cover's Layers. */
export function CoverTemplatePicker({
  isOpen,
  onClose,
  presetId,
  title,
  author,
  hasLayers,
  onApply,
}: CoverTemplatePickerProps) {
  const { t } = useTranslation();
  const [chosenPreset, setChosenPreset] = useState(presetId);
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id);
  const [pendingScene, setPendingScene] = useState<CoverSceneV2 | null>(null);

  const previews = useMemo(
    () =>
      TEMPLATES.map((template) => ({
        ...template,
        src: thumbnail(template.id, title, author, chosenPreset),
      })),
    [title, author, chosenPreset]
  );

  useEffect(() => {
    if (!isOpen) return;
    setChosenPreset(presetId);
    setTemplateId(TEMPLATES[0].id);
    setPendingScene(null);
  }, [isOpen, presetId]);

  const apply = () => {
    const scene = fitLabelsToText(
      buildTemplateSceneV2(templateId, { title, author, presetId: chosenPreset }),
      browserCoverMeasure
    );
    if (!hasLayers) {
      onApply(scene);
      onClose();
      return;
    }
    setPendingScene(scene);
  };

  const cancelConfirm = () => setPendingScene(null);

  const replace = () => {
    if (pendingScene !== null) onApply(pendingScene);
    setPendingScene(null);
    onClose();
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={t("cover.templates")}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" onClick={apply}>
              {t("cover.svg.applyTemplate")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Select
            ariaLabel={t("cover.sizePreset")}
            value={chosenPreset}
            onChange={setChosenPreset}
            options={PRESETS.map((preset) => ({
              value: preset.id,
              label: `${preset.name} (${preset.description})`,
            }))}
          />
          <RadioGroup
            aria-label={t("cover.templates")}
            value={templateId}
            onChange={setTemplateId}
            className="grid grid-cols-3 gap-3"
          >
            {previews.map((template) => (
              <RadioField key={template.id} value={template.id} className="contents">
                <RadioButton className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-border bg-card p-2 text-center text-sm text-foreground outline-none data-selected:border-primary data-selected:bg-primary/10 data-focus-visible:ring-2 data-focus-visible:ring-primary">
                  <img
                    src={template.src}
                    alt=""
                    className="aspect-2/3 w-full rounded border border-border object-contain"
                  />
                  <span>{template.name}</span>
                </RadioButton>
              </RadioField>
            ))}
          </RadioGroup>
        </div>
      </Modal>

      <Modal
        isOpen={pendingScene !== null}
        onClose={cancelConfirm}
        title={t("cover.svg.replaceLayersTitle")}
        role="alertdialog"
        footer={
          <>
            <Button variant="secondary" onClick={cancelConfirm}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" onClick={replace}>
              {t("cover.svg.replaceLayers")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">{t("cover.svg.replaceLayersBody")}</p>
      </Modal>
    </>
  );
}
