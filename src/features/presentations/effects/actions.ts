import type { DesignReveal } from "@/features/design/scene/svg";
import { buildSteps } from "@/features/presentations/builds";
import { type EffectSettings, EFFECTS } from "@/features/presentations/effects/catalogue";
import type { Position } from "@/features/presentations/playback";
import type { PresentationDoc } from "@/features/presentations/types";

export interface EffectAction {
  layerId: string | null;
  item: number | null;
  use: "slide" | "entrance" | "exit";
  settings: EffectSettings;
}

export function effectsBetween(doc: PresentationDoc, from: Position, to: Position): EffectAction[] {
  const slide = doc.slides[to.index];
  const lasts = ({ settings }: EffectAction) =>
    EFFECTS[settings.effect].duration > 0 && settings.duration > 0;
  if (to.index > from.index) {
    return [
      { layerId: null, item: null, use: "slide" as const, settings: slide.transition },
    ].filter(lasts);
  }
  if (to.index !== from.index || to.step !== from.step + 1) return [];
  return (buildSteps(slide)[from.step] ?? [])
    .flatMap(({ build, item }): EffectAction[] =>
      build.phase === "play"
        ? []
        : [{ layerId: build.layerId, item, use: build.phase, settings: build.settings }]
    )
    .filter(lasts);
}

export function revealWithout(after: DesignReveal, running: readonly EffectAction[]): DesignReveal {
  if (running.every(({ use }) => use !== "entrance")) return after;
  const hidden = new Set(after.hidden);
  const items = new Map(after.items);
  for (const { use, layerId, item } of running) {
    if (use !== "entrance" || layerId === null) continue;
    if (item === null || item === 0) hidden.add(layerId);
    else items.set(layerId, item);
  }
  return { hidden, items };
}
