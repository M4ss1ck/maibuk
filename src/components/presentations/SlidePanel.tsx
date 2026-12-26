import { COMPACT_SCREEN } from "@/features/design/units";
import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { Tab, TabList, TabPanel, Tabs } from "react-aria-components";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { effectLabel } from "@/components/presentations/effect-label";
import { liveBuilds } from "@/features/presentations/builds";
import {
  effectsFor,
  type EffectId,
  type EffectUse,
} from "@/features/presentations/effects/catalogue";
import type { Build, BuildPhase, Slide } from "@/features/presentations/types";
import { useSettingsStore } from "@/features/settings/store";

export interface SlidePanelProps {
  slide: Slide;
  onNotes: (notes: string) => void;
  onPickEffect: (use: EffectUse, layerId: string | null, effect: EffectId | null) => void;
  onBuilds: (builds: Build[]) => void;
}

const TAB_CLASS =
  "cursor-pointer rounded-lg px-3 py-1.5 text-sm outline-none data-focus-visible:ring-2 data-focus-visible:ring-primary data-selected:bg-muted data-selected:font-medium";

export function SlidePanel({ slide, onNotes, onPickEffect, onBuilds }: SlidePanelProps) {
  const { t } = useTranslation();
  const [compact] = useState(() => window.matchMedia?.(COMPACT_SCREEN).matches === true);
  const open = useSettingsStore((state) => state.slideDetailsOpen) ?? !compact;
  const setOpen = useSettingsStore((state) => state.setSlideDetailsOpen);
  const builds = liveBuilds(slide);
  const layerOf = (id: string) => slide.scene.layers.find((layer) => layer.id === id);
  const layerName = (id: string) => {
    const layer = layerOf(id);
    if (!layer) return id;
    return layer.kind === "label" && layer.text.trim() !== ""
      ? layer.text.split("\n")[0]
      : layer.name;
  };
  const without = (phase: BuildPhase) =>
    slide.scene.layers.filter(
      (layer) =>
        !layer.hidden &&
        !builds.some((build) => build.layerId === layer.id && build.phase === phase)
    );

  const patch = (index: number, change: Partial<Build>) =>
    onBuilds(builds.map((build, at) => (at === index ? { ...build, ...change } : build)));
  const move = (index: number, delta: number) => {
    const next = builds.slice();
    const [moved] = next.splice(index, 1);
    next.splice(index + delta, 0, moved);
    onBuilds(next);
  };

  return (
    <section
      aria-label={t("presentations.editor.slidePanel")}
      className="shrink-0 border-t border-border bg-card"
    >
      <Tabs className="flex flex-col">
        <div className="flex items-center justify-between px-2 py-1">
          <TabList aria-label={t("presentations.editor.slidePanel")} className="flex gap-1">
            <Tab id="notes" className={TAB_CLASS}>
              {t("presentations.editor.notes")}
            </Tab>
            <Tab id="builds" className={TAB_CLASS}>
              {t("presentations.editor.animation")}
            </Tab>
          </TabList>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t(
              open ? "presentations.editor.hidePanel" : "presentations.editor.showPanel"
            )}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? (
              <ChevronDown className="size-4" aria-hidden="true" />
            ) : (
              <ChevronUp className="size-4" aria-hidden="true" />
            )}
          </Button>
        </div>
        <TabPanel id="notes" className={open ? "h-32 px-2 pb-2" : "hidden"}>
          <textarea
            aria-label={t("presentations.editor.notes")}
            placeholder={t("presentations.editor.notesPlaceholder")}
            value={slide.notes}
            onChange={(event) => onNotes(event.target.value)}
            className="h-full w-full resize-none rounded-lg border border-border bg-background p-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </TabPanel>
        <TabPanel id="builds" className={open ? "h-32 overflow-auto px-2 pb-2" : "hidden"}>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              variant="chip-inline"
              ariaLabel={t("presentations.editor.transition")}
              value={slide.transition.effect}
              onChange={(effect) => onPickEffect("slide", null, effect)}
              options={effectsFor("slide").map((value) => ({
                value,
                label: t("presentations.editor.transitionValue", {
                  value: effectLabel(t, value, "slide"),
                }),
              }))}
            />
            {(["entrance", "exit"] as const).map((phase) => {
              const label = t(
                phase === "entrance"
                  ? "presentations.editor.addBuild"
                  : "presentations.editor.addExit"
              );
              const layers = without(phase);
              return (
                <Select
                  key={phase}
                  variant="chip-inline"
                  ariaLabel={label}
                  value=""
                  isDisabled={layers.length === 0}
                  onChange={(layerId) => {
                    if (layerId !== "") onPickEffect(phase, layerId, "appear");
                  }}
                  options={[
                    { value: "", label },
                    ...layers.map((layer) => ({ value: layer.id, label: layerName(layer.id) })),
                  ]}
                />
              );
            })}
          </div>
          <ol aria-label={t("presentations.editor.builds")} className="mt-2 flex flex-col gap-1">
            {builds.map((build, index) => {
              const layer = layerOf(build.layerId);
              const name = layerName(build.layerId);
              const { phase } = build;
              const isList =
                phase === "entrance" && layer?.kind === "label" && layer.list !== undefined;
              return (
                <li
                  key={`${build.phase}-${build.layerId}`}
                  className="flex flex-wrap items-center gap-2 text-sm"
                >
                  <span className="w-5 text-muted-foreground tabular-nums">{index + 1}</span>
                  <span className="min-w-0 max-w-48 truncate">{name}</span>
                  {phase === "play" ? (
                    <span className="text-muted-foreground">
                      {t("presentations.editor.playsMedia")}
                    </span>
                  ) : (
                    <>
                      <span className="text-muted-foreground">
                        {t(`presentations.editor.${phase}`)}
                      </span>
                      <Select
                        variant="chip-inline"
                        ariaLabel={t("presentations.editor.effectFor", { name })}
                        value={build.settings.effect}
                        onChange={(effect) => onPickEffect(phase, build.layerId, effect)}
                        options={effectsFor(phase, { text: layer?.kind === "label" }).map(
                          (value) => ({ value, label: effectLabel(t, value, phase) })
                        )}
                      />
                    </>
                  )}
                  {index > 0 && (
                    <Switch
                      label={t("presentations.editor.withPrevious")}
                      checked={build.withPrevious}
                      onChange={(withPrevious) => patch(index, { withPrevious })}
                    />
                  )}
                  {isList && (
                    <Switch
                      label={t("presentations.editor.byItem")}
                      checked={build.byItem}
                      onChange={(byItem) => patch(index, { byItem })}
                    />
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("presentations.editor.buildEarlier", { name })}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("presentations.editor.buildLater", { name })}
                    disabled={index === builds.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("presentations.editor.removeBuild", { name })}
                    onClick={() => onBuilds(builds.filter((_, at) => at !== index))}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ol>
        </TabPanel>
      </Tabs>
    </section>
  );
}
