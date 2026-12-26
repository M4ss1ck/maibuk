import { useTranslation } from "react-i18next";
import { NumberField } from "@/components/design/BackgroundFields";
import { PropertyField } from "@/components/design/PropertyField";
import { effectLabel } from "@/components/presentations/effect-label";
import { SwitchRow } from "@/components/presentations/SwitchRow";
import { Select } from "@/components/ui/Select";
import type { DesignLayer } from "@/features/design/scene/model";
import { buildFor } from "@/features/presentations/builds";
import type { DeckEditor } from "@/features/presentations/deck-editor";
import {
  EFFECT_EASINGS,
  type EffectId,
  EFFECTS,
  type EffectSettings,
  effectsFor,
  type EffectUse,
  MAX_EFFECT_MS,
  MAX_INTENSITY,
  MIN_EFFECT_MS,
  MIN_INTENSITY,
} from "@/features/presentations/effects/catalogue";
import type { Build, Slide } from "@/features/presentations/types";

function EffectFields({
  label,
  use,
  text,
  settings,
  disabled,
  onPick,
  onChange,
}: {
  label: string;
  use: EffectUse;
  text: boolean;
  settings: EffectSettings | null;
  disabled: boolean;
  onPick: (effect: EffectId | null) => void;
  onChange: (settings: EffectSettings) => void;
}) {
  const { t } = useTranslation();
  const spec = settings && EFFECTS[settings.effect];
  const within = (min: number, max: number) => (value: number) =>
    Number.isFinite(value) && value >= min && value <= max;
  const options = effectsFor(use, { text }).map((value) => ({
    value,
    label: effectLabel(t, value, use),
  }));
  return (
    <>
      <PropertyField label={t("presentations.effectSettings.effect")}>
        <Select<EffectId>
          ariaLabel={`${label}: ${t("presentations.effectSettings.effect")}`}
          value={settings?.effect ?? "none"}
          onChange={(effect) => onPick(effect === "none" && use !== "slide" ? null : effect)}
          options={
            use === "slide"
              ? options
              : [{ value: "none", label: t("presentations.effects.none") }, ...options]
          }
          isDisabled={disabled}
          className="w-full"
          minWidth="none"
        />
      </PropertyField>
      {settings && spec && spec.duration > 0 && (
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label={t("presentations.effectSettings.duration")}
            value={settings.duration / 1000}
            min={MIN_EFFECT_MS / 1000}
            max={MAX_EFFECT_MS / 1000}
            step={0.1}
            isValid={within(MIN_EFFECT_MS / 1000, MAX_EFFECT_MS / 1000)}
            disabled={disabled}
            onCommit={(seconds) => onChange({ ...settings, duration: Math.round(seconds * 1000) })}
          />
          {settings.intensity !== undefined && (
            <NumberField
              label={t("presentations.effectSettings.intensity")}
              value={Math.round(settings.intensity * 100)}
              min={MIN_INTENSITY * 100}
              max={MAX_INTENSITY * 100}
              step={10}
              isValid={within(MIN_INTENSITY * 100, MAX_INTENSITY * 100)}
              disabled={disabled}
              onCommit={(intensity) => onChange({ ...settings, intensity: intensity / 100 })}
            />
          )}
          {Object.entries(spec.extras ?? {}).map(([name, extra]) => (
            <NumberField
              key={name}
              label={t(
                `presentations.effectSettings.${name}` as "presentations.effectSettings.pieces"
              )}
              value={settings.extras?.[name] ?? extra.default}
              min={extra.min}
              max={extra.max}
              step={extra.step}
              isValid={(value) => Number.isInteger(value) && within(extra.min, extra.max)(value)}
              disabled={disabled}
              onCommit={(value) =>
                onChange({ ...settings, extras: { ...settings.extras, [name]: value } })
              }
            />
          ))}
          {spec.directions && (
            <PropertyField label={t("presentations.effectSettings.direction")}>
              <Select
                ariaLabel={`${label}: ${t("presentations.effectSettings.direction")}`}
                value={settings.direction ?? spec.directions[0]}
                onChange={(direction) => onChange({ ...settings, direction })}
                options={spec.directions.map((value) => ({
                  value,
                  label: t(`presentations.effectSettings.${value}`),
                }))}
                isDisabled={disabled}
                className="w-full"
                minWidth="none"
              />
            </PropertyField>
          )}
          <div className="col-span-2">
            <PropertyField label={t("presentations.effectSettings.easing")}>
              <Select
                ariaLabel={`${label}: ${t("presentations.effectSettings.easing")}`}
                value={settings.easing}
                onChange={(easing) => onChange({ ...settings, easing })}
                options={EFFECT_EASINGS.map((value) => ({
                  value,
                  label: t(`presentations.effectSettings.${value}`),
                }))}
                isDisabled={disabled}
                className="w-full"
                minWidth="none"
              />
            </PropertyField>
          </div>
        </div>
      )}
    </>
  );
}

const SECTION = "flex flex-col gap-2 border-t border-border pt-2";

export interface EffectSettingsProps {
  deck: DeckEditor;
  slide: Slide;
  onPick: (use: EffectUse, layerId: string | null, effect: EffectId | null) => void;
}

export function TransitionSettings({ deck, slide, onPick }: EffectSettingsProps) {
  const { t } = useTranslation();
  const label = t("presentations.editor.transition");
  return (
    <section aria-label={label} className={SECTION}>
      <h3 className="text-sm font-medium">{label}</h3>
      <EffectFields
        key={slide.id}
        label={label}
        use="slide"
        text={false}
        settings={slide.transition}
        disabled={false}
        onPick={(effect) => onPick("slide", null, effect)}
        onChange={(settings) => deck.setTransition(slide.id, settings)}
      />
    </section>
  );
}

export function BuildSettings({
  deck,
  slide,
  layer,
  phase,
  onPick,
}: EffectSettingsProps & { layer: DesignLayer; phase: "entrance" | "exit" }) {
  const { t } = useTranslation();
  const label = t(`presentations.editor.${phase}`);
  const build = buildFor(slide, layer.id, phase);
  const patch = (change: Partial<Build>) =>
    deck.setBuilds(
      slide.id,
      slide.builds.map((entry) => (entry === build ? { ...entry, ...change } : entry))
    );
  return (
    <section aria-label={label} className={SECTION}>
      <h3 className="text-sm font-medium">{label}</h3>
      <EffectFields
        key={`${layer.id}-${phase}`}
        label={label}
        use={phase}
        text={layer.kind === "label"}
        settings={build?.settings ?? null}
        disabled={layer.locked}
        onPick={(effect) => onPick(phase, layer.id, effect)}
        onChange={(settings) => patch({ settings })}
      />
      {build && slide.builds[0] !== build && (
        <SwitchRow
          label={t("presentations.editor.withPrevious")}
          checked={build.withPrevious}
          disabled={layer.locked}
          onChange={(withPrevious) => patch({ withPrevious })}
        />
      )}
      {build && phase === "entrance" && layer.kind === "label" && layer.list !== undefined && (
        <SwitchRow
          label={t("presentations.editor.byItem")}
          checked={build.byItem}
          disabled={layer.locked}
          onChange={(byItem) => patch({ byItem })}
        />
      )}
    </section>
  );
}
