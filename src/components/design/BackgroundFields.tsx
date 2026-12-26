import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ColorPickerControl } from "@/components/ui/ColorPickerControl";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { PropertyField } from "@/components/design/PropertyField";
import type { DesignEditor } from "@/features/design/editor/design-editor";
import { ingestDesignImage } from "@/features/design/image-ingest";
import { DEFAULT_FILTERS } from "@/features/design/scene/constants";
import type {
  DesignPictureFilters,
  DesignScene,
  DesignShadow,
} from "@/features/design/scene/model";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";

function displayNumber(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function useNumberDraft(
  value: number,
  isValid: (candidate: number) => boolean,
  commit: (candidate: number) => void
) {
  const [draft, setDraft] = useState(displayNumber(value));
  const committedDraft = useRef<string | null>(null);

  useEffect(() => {
    setDraft(displayNumber(value));
    committedDraft.current = null;
  }, [value]);

  const commitDraft = () => {
    const text = draft.trim();
    const candidate = Number(text);
    if (!text || !isValid(candidate)) {
      setDraft(displayNumber(value));
      committedDraft.current = null;
      return;
    }
    if (candidate === value || committedDraft.current === text) return;
    committedDraft.current = text;
    setDraft(displayNumber(candidate));
    commit(candidate);
  };

  return { draft, setDraft, commitDraft };
}

export function NumberField({
  label,
  value,
  isValid,
  onCommit,
  disabled,
  min,
  max,
  step,
}: {
  label: string;
  value: number;
  isValid: (candidate: number) => boolean;
  onCommit: (candidate: number) => void;
  disabled: boolean;
  min?: number;
  max?: number;
  step?: number;
}) {
  const { draft, setDraft, commitDraft } = useNumberDraft(value, isValid, onCommit);
  return (
    <Input
      label={label}
      type="number"
      value={draft}
      disabled={disabled}
      min={min}
      max={max}
      step={step}
      className="px-2 py-1 text-right text-sm"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commitDraft}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !isIgnoredKeyEvent(event.nativeEvent)) {
          event.preventDefault();
          commitDraft();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          setDraft(displayNumber(value));
        }
      }}
    />
  );
}

const FILTER_FIELDS = [
  { key: "brightness", label: "cover.filters.brightness", min: -1, max: 1 },
  { key: "contrast", label: "cover.filters.contrast", min: -1, max: 1 },
  { key: "saturation", label: "cover.filters.saturation", min: -1, max: 1 },
  { key: "blur", label: "cover.filters.blur", min: 0, max: 1 },
] as const;

export function FilterFields({
  filters,
  disabled,
  onChange,
}: {
  filters: DesignPictureFilters;
  disabled: boolean;
  onChange: (patch: Partial<DesignPictureFilters>) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {FILTER_FIELDS.map((field) => (
        <NumberField
          key={field.key}
          label={t(field.label)}
          value={filters[field.key]}
          min={field.min}
          max={field.max}
          step={0.05}
          isValid={(value) => Number.isFinite(value) && value >= field.min && value <= field.max}
          disabled={disabled}
          onCommit={(value) => onChange({ [field.key]: value })}
        />
      ))}
    </>
  );
}

export function ColorControl({
  label,
  color,
  solid,
  disabled,
  onCommit,
  showLabel = true,
}: {
  label: string;
  color: string;
  solid: boolean;
  disabled: boolean;
  onCommit: (color: string) => void;
  showLabel?: boolean;
}) {
  const control = (
    <ColorPickerControl
      label={label}
      value={color}
      isDisabled={disabled || !solid}
      onCommit={onCommit}
    />
  );
  return showLabel ? <PropertyField label={label}>{control}</PropertyField> : control;
}

export function ShadowFields({
  shadow,
  disabled,
  onCommit,
}: {
  shadow: DesignShadow;
  disabled: boolean;
  onCommit: (shadow: DesignShadow) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <NumberField
        label={t("cover.svg.props.shadowBlur")}
        value={shadow.blur}
        min={0}
        isValid={(blur) => Number.isFinite(blur) && blur >= 0}
        disabled={disabled}
        onCommit={(blur) => onCommit({ ...shadow, blur })}
      />
      <NumberField
        label={t("cover.svg.props.shadowOffsetX")}
        value={shadow.offsetX}
        isValid={Number.isFinite}
        disabled={disabled}
        onCommit={(offsetX) => onCommit({ ...shadow, offsetX })}
      />
      <NumberField
        label={t("cover.svg.props.shadowOffsetY")}
        value={shadow.offsetY}
        isValid={Number.isFinite}
        disabled={disabled}
        onCommit={(offsetY) => onCommit({ ...shadow, offsetY })}
      />
    </>
  );
}

export function paintColor(paint: {
  type: string;
  color?: string;
  stops?: { color: string }[];
}): string {
  return paint.color ?? paint.stops?.[0]?.color ?? "#ffffff";
}

const FITS = ["cover", "contain", "stretch"] as const;

export function BackgroundFields({
  scene,
  editor,
  readOnly,
  keepAnimated,
}: {
  scene: DesignScene;
  editor: DesignEditor;
  readOnly: boolean;
  keepAnimated: boolean;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const background = scene.background;

  async function chooseFile(file: File) {
    try {
      const image = await ingestDesignImage(file, scene.doc, keepAnimated);
      setError(null);
      editor.dispatch({ type: "setBackgroundImage", src: image.src });
    } catch {
      setError(t("cover.svg.insertFailed"));
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {background.type === "image" ? (
        <>
          <PropertyField label={t("cover.svg.props.backgroundFit")}>
            <Select
              ariaLabel={t("cover.svg.props.backgroundFit")}
              value={background.fit}
              onChange={(fit) =>
                editor.dispatch({ type: "setBackground", background: { ...background, fit } })
              }
              options={FITS.map((fit) => ({ value: fit, label: t(`cover.fit.${fit}`) }))}
              isDisabled={readOnly}
              className="w-full"
              minWidth="none"
            />
          </PropertyField>
          <NumberField
            label={t("cover.props.opacity")}
            value={background.opacity}
            min={0}
            max={1}
            step={0.05}
            isValid={(opacity) => Number.isFinite(opacity) && opacity >= 0 && opacity <= 1}
            disabled={readOnly}
            onCommit={(opacity) =>
              editor.dispatch({ type: "setBackground", background: { ...background, opacity } })
            }
          />
          <FilterFields
            filters={background.filters ?? DEFAULT_FILTERS}
            disabled={readOnly}
            onChange={(patch) =>
              editor.dispatch({
                type: "setBackground",
                background: {
                  ...background,
                  filters: { ...(background.filters ?? DEFAULT_FILTERS), ...patch },
                },
              })
            }
          />
          <button
            type="button"
            disabled={readOnly}
            className="rounded border border-border px-2 py-1 text-sm text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() =>
              editor.dispatch({
                type: "setBackground",
                background: { type: "solid", color: "#1a1a2e" },
              })
            }
          >
            {t("cover.svg.props.removePicture")}
          </button>
        </>
      ) : (
        <>
          {(background.type === "linear-gradient" || background.type === "radial-gradient") && (
            <p className="text-xs text-muted-foreground">
              {t("cover.svg.props.gradientBackground")}
            </p>
          )}
          <ColorControl
            label={t("cover.svg.props.backgroundColor")}
            color={paintColor(background)}
            solid
            disabled={readOnly}
            onCommit={(color) =>
              editor.dispatch({ type: "setBackground", background: { type: "solid", color } })
            }
          />
        </>
      )}
      <button
        type="button"
        disabled={readOnly}
        className="rounded border border-border px-2 py-1 text-sm text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        onClick={() => inputRef.current?.click()}
      >
        {t("cover.svg.props.choosePicture")}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        aria-label={t("cover.svg.props.choosePicture")}
        className="hidden"
        tabIndex={-1}
        disabled={readOnly}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void chooseFile(file);
        }}
      />
      {error !== null && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
