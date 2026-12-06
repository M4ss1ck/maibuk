import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Label, RadioButton, RadioField, RadioGroup } from "react-aria-components";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ColorPickerControl } from "@/components/ui/ColorPickerControl";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import {
  CANVAS_COLOR_PRESETS,
  type LabelCanvasNode,
  type LabelStylePatch,
} from "@/features/canvas/types";
import { readThemeColor } from "@/lib/color";
import { FONT_FAMILIES } from "@/lib/fonts";
import { browserLabelMeasure, layoutLabel } from "@/lib/label-layout";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";

/** One numeric field's draft: edit freely, commit once on Enter or blur. */
function useNumberDraft(
  value: number,
  isValid: (candidate: number) => boolean,
  commit: (candidate: number) => void
) {
  const [draft, setDraft] = useState(String(value));
  // A value committed on Enter must not be sent again when the field later blurs.
  const committedDraftRef = useRef<string | null>(null);

  // An edit elsewhere changes the stored value; keep the field in step with it.
  useEffect(() => {
    setDraft(String(value));
    committedDraftRef.current = null;
  }, [value]);

  const commitDraft = () => {
    const text = draft.trim();
    const candidate = Number(text);
    if (!text || !isValid(candidate)) {
      setDraft(String(value));
      committedDraftRef.current = null;
      return;
    }
    if (candidate === value || committedDraftRef.current === text) return;
    committedDraftRef.current = text;
    setDraft(String(candidate));
    commit(candidate);
  };

  return { draft, setDraft, commitDraft };
}

const LABEL_WEIGHTS = [
  { value: "normal", labelKey: "canvas.labelWeightNormal" },
  { value: "bold", labelKey: "canvas.labelWeightBold" },
] as const;

const LABEL_ALIGNS = [
  { value: "left", labelKey: "canvas.labelAlignLeft" },
  { value: "center", labelKey: "canvas.labelAlignCenter" },
  { value: "right", labelKey: "canvas.labelAlignRight" },
] as const;

const OPTION_CLASSES =
  "inline-flex min-h-8 cursor-pointer items-center rounded-lg border-2 border-transparent px-1.5 py-1 text-xs text-muted-foreground outline-none transition-colors hover:text-foreground data-selected:border-primary data-selected:text-foreground data-focus-visible:ring-2 data-focus-visible:ring-primary data-focus-visible:ring-offset-1 data-disabled:cursor-not-allowed data-disabled:opacity-50";

export function LabelInspectorCard({
  label,
  onStyleChange,
  onDelete,
  onClose,
}: {
  label: LabelCanvasNode;
  onStyleChange: (patch: LabelStylePatch) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const sizeDraft = useNumberDraft(
    label.size,
    (size) => Number.isFinite(size) && size > 0,
    (size) => onStyleChange({ size })
  );
  const bendDraft = useNumberDraft(label.bend, Number.isFinite, (bend) => onStyleChange({ bend }));

  // Only a one-line Label has one baseline to bend.
  const oneLine =
    layoutLabel(
      label,
      browserLabelMeasure({ font: label.font, size: label.size, weight: label.weight })
    ).lines.length === 1;
  const bendHintId = "canvas-label-bend-hint";
  const locked = label.locked === true;

  return (
    <div
      className="flex w-56 flex-col gap-3 rounded-lg border border-border bg-card/95 p-3 shadow-lg backdrop-blur"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-foreground">{t("canvas.labelCard")}</h2>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 w-6 p-0"
          onClick={onClose}
          aria-label={t("common.close")}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">{t("canvas.labelFont")}</span>
        <Select
          ariaLabel={t("canvas.labelFont")}
          value={label.font}
          onChange={(font) => onStyleChange({ font })}
          options={FONT_FAMILIES.map((font) => ({ value: font, label: font }))}
          className="w-full"
          minWidth="none"
          isDisabled={locked}
        />
      </div>
      <Input
        id="canvas-label-size"
        label={t("canvas.labelSize")}
        type="number"
        min={1}
        value={sizeDraft.draft}
        disabled={locked}
        onChange={(event) => sizeDraft.setDraft(event.target.value)}
        onBlur={sizeDraft.commitDraft}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !isIgnoredKeyEvent(event.nativeEvent)) {
            event.preventDefault();
            sizeDraft.commitDraft();
          }
        }}
      />
      <div className="flex flex-col gap-1">
        <Input
          id="canvas-label-bend"
          label={t("canvas.labelBend")}
          type="number"
          step={1}
          value={bendDraft.draft}
          disabled={!oneLine || locked}
          aria-describedby={oneLine ? undefined : bendHintId}
          onChange={(event) => bendDraft.setDraft(event.target.value)}
          onBlur={bendDraft.commitDraft}
          onKeyDown={(event) => {
            // Step in one place so a step is the same in every webview and in jsdom.
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              const input = event.currentTarget;
              if (event.key === "ArrowUp") input.stepUp();
              else input.stepDown();
              bendDraft.setDraft(input.value);
              return;
            }
            if (event.key === "Enter" && !isIgnoredKeyEvent(event.nativeEvent)) {
              event.preventDefault();
              bendDraft.commitDraft();
            }
          }}
        />
        {!oneLine && (
          <p id={bendHintId} className="text-xs text-muted-foreground">
            {t("canvas.labelBendOneLine")}
          </p>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{t("canvas.labelColor")}</span>
        <ColorPickerControl
          label={t("canvas.labelColor")}
          value={label.color ?? ""}
          // An unset color draws in the theme's text color, so the swatch shows that.
          fallbackColor={readThemeColor("--color-foreground") || "#000000"}
          presets={CANVAS_COLOR_PRESETS}
          onCommit={(color) => onStyleChange({ color })}
          onClear={() => onStyleChange({ color: "" })}
          clearLabel={t("canvas.labelThemeColor")}
          contrastAgainst={() => readThemeColor("--color-background")}
          contrastKind="text"
          isDisabled={locked}
        />
      </div>
      <RadioGroup
        orientation="horizontal"
        isDisabled={locked}
        value={label.weight}
        onChange={(value) => {
          const weight = LABEL_WEIGHTS.find((option) => option.value === value);
          if (weight) onStyleChange({ weight: weight.value });
        }}
        className="flex flex-wrap items-center gap-1"
      >
        <Label className="w-full text-xs text-muted-foreground">{t("canvas.labelWeight")}</Label>
        {LABEL_WEIGHTS.map((option) => (
          <RadioField key={option.value} value={option.value} className="contents">
            <RadioButton className={OPTION_CLASSES}>{t(option.labelKey)}</RadioButton>
          </RadioField>
        ))}
      </RadioGroup>
      <RadioGroup
        orientation="horizontal"
        isDisabled={locked}
        value={label.align}
        onChange={(value) => {
          const align = LABEL_ALIGNS.find((option) => option.value === value);
          if (align) onStyleChange({ align: align.value });
        }}
        className="flex flex-wrap items-center gap-1"
      >
        <Label className="w-full text-xs text-muted-foreground">{t("canvas.labelAlign")}</Label>
        {LABEL_ALIGNS.map((option) => (
          <RadioField key={option.value} value={option.value} className="contents">
            <RadioButton className={OPTION_CLASSES}>{t(option.labelKey)}</RadioButton>
          </RadioField>
        ))}
      </RadioGroup>
      {label.sizing === "fixed" && (
        <Button
          variant="secondary"
          size="sm"
          disabled={locked}
          onClick={() => onStyleChange({ sizing: "auto" })}
        >
          {t("canvas.labelAutoWidth")}
        </Button>
      )}
      {!locked && (
        <Button variant="destructive" size="sm" onClick={onDelete}>
          {t("common.delete")}
        </Button>
      )}
    </div>
  );
}
