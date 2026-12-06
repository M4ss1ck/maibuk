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
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";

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
  "inline-flex min-h-8 cursor-pointer items-center rounded-lg border-2 border-transparent px-1.5 py-1 text-xs text-muted-foreground outline-none transition-colors hover:text-foreground data-selected:border-primary data-selected:text-foreground data-focus-visible:ring-2 data-focus-visible:ring-primary data-focus-visible:ring-offset-1";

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
  const [sizeDraft, setSizeDraft] = useState(String(label.size));
  // A size committed on Enter must not be sent again when the field later blurs.
  const committedDraftRef = useRef<string | null>(null);

  // An edit elsewhere changes the stored size; keep the field in step with it.
  useEffect(() => {
    setSizeDraft(String(label.size));
    committedDraftRef.current = null;
  }, [label.size]);

  const commitSize = () => {
    const draft = sizeDraft.trim();
    const size = Number(draft);
    if (!draft || !Number.isFinite(size) || size <= 0) {
      setSizeDraft(String(label.size));
      committedDraftRef.current = null;
      return;
    }
    if (size === label.size || committedDraftRef.current === draft) return;
    committedDraftRef.current = draft;
    setSizeDraft(String(size));
    onStyleChange({ size });
  };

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
        />
      </div>
      <Input
        id="canvas-label-size"
        label={t("canvas.labelSize")}
        type="number"
        min={1}
        value={sizeDraft}
        onChange={(event) => setSizeDraft(event.target.value)}
        onBlur={commitSize}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !isIgnoredKeyEvent(event.nativeEvent)) {
            event.preventDefault();
            commitSize();
          }
        }}
      />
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
        />
      </div>
      <RadioGroup
        orientation="horizontal"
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
        <Button variant="secondary" size="sm" onClick={() => onStyleChange({ sizing: "auto" })}>
          {t("canvas.labelAutoWidth")}
        </Button>
      )}
      <Button variant="destructive" size="sm" onClick={onDelete}>
        {t("common.delete")}
      </Button>
    </div>
  );
}
