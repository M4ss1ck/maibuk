import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { NumberField } from "@/components/design/BackgroundFields";
import { PropertyField } from "@/components/design/PropertyField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import type { DesignMedia } from "@/features/design/scene/model";
import { MAX_SYNCED_MEDIA_BYTES, mediaFileSize } from "@/features/media-files/media-files";
import { buildFor, withEffect } from "@/features/presentations/builds";
import type { DeckEditor } from "@/features/presentations/deck-editor";
import { effectDefaults } from "@/features/presentations/effects/catalogue";
import { validTrim } from "@/features/presentations/media";
import type { Slide } from "@/features/presentations/types";

export function MediaNotes({ media, size }: { media: string; size: number }) {
  const { t } = useTranslation();
  const [found, setFound] = useState<{ media: string; here: boolean } | null>(null);
  useEffect(() => {
    let stale = false;
    mediaFileSize(media)
      .then((bytes) => !stale && setFound({ media, here: bytes !== null }))
      .catch((error: unknown) => console.error("Could not look up a Media File:", error));
    return () => {
      stale = true;
    };
  }, [media]);
  return (
    <>
      {found?.media === media && !found.here && (
        <p className="text-xs text-muted-foreground">{t("presentations.media.missing")}</p>
      )}
      {size > MAX_SYNCED_MEDIA_BYTES && (
        <p className="text-xs text-muted-foreground">{t("presentations.media.staysHere")}</p>
      )}
    </>
  );
}

function SwitchRow(props: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm font-medium">{props.label}</span>
      <Switch {...props} />
    </div>
  );
}

export function MediaSettings({
  deck,
  slide,
  layer,
}: {
  deck: DeckEditor;
  slide: Slide;
  layer: DesignMedia;
}) {
  const { t } = useTranslation();
  const { id, locked: disabled, trimStart, trimEnd, duration } = layer;
  const update = (patch: Partial<Omit<DesignMedia, "id" | "kind">>) =>
    deck.design.dispatch({ type: "update", id, patch });
  const onClick = buildFor(slide, id, "play") !== undefined;
  const isTime = (value: number) => Number.isFinite(value) && value >= 0;
  return (
    <section
      aria-label={t("presentations.media.settings")}
      className="flex flex-col gap-2 border-t border-border pt-2"
    >
      <MediaNotes media={layer.media} size={layer.size} />
      <PropertyField label={t("presentations.media.start")}>
        <Select
          ariaLabel={t("presentations.media.start")}
          value={onClick ? "click" : "slide"}
          onChange={(start) =>
            deck.setBuilds(
              slide.id,
              withEffect(slide, id, "play", start === "click" ? effectDefaults("appear") : null)
            )
          }
          options={[
            { value: "slide", label: t("presentations.media.startAppears") },
            { value: "click", label: t("presentations.media.startClick") },
          ]}
          isDisabled={disabled}
          className="w-full"
          minWidth="none"
        />
      </PropertyField>
      <Slider
        label={t("presentations.media.volume")}
        value={Math.round(layer.volume * 100)}
        isDisabled={disabled || layer.muted}
        onChange={(volume) => update({ volume: volume / 100 })}
      />
      <SwitchRow
        label={t("presentations.media.mute")}
        checked={layer.muted}
        disabled={disabled}
        onChange={(muted) => update({ muted })}
      />
      <SwitchRow
        label={t("presentations.media.loop")}
        checked={layer.loop}
        disabled={disabled}
        onChange={(loop) => update({ loop })}
      />
      <SwitchRow
        label={t("presentations.media.controls")}
        checked={layer.controls}
        disabled={disabled}
        onChange={(controls) => update({ controls })}
      />
      {layer.mediaType === "audio" && (
        <SwitchRow
          label={t("presentations.media.acrossSlides")}
          checked={layer.acrossSlides}
          disabled={disabled}
          onChange={(acrossSlides) => update({ acrossSlides })}
        />
      )}
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          key={`${id}-trim-start`}
          label={t("presentations.media.trimStart")}
          value={trimStart}
          min={0}
          step={0.1}
          isValid={isTime}
          disabled={disabled}
          onCommit={(start) => update(validTrim(start, trimEnd, duration))}
        />
        <NumberField
          key={`${id}-trim-end`}
          label={t("presentations.media.trimEnd")}
          value={trimEnd ?? Math.round((duration ?? 0) * 10) / 10}
          min={0}
          step={0.1}
          isValid={isTime}
          disabled={disabled}
          onCommit={(end) => update(validTrim(trimStart, end === 0 ? null : end, duration))}
        />
      </div>
    </section>
  );
}
