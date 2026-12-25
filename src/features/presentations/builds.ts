import type { DesignReveal } from "@/features/design/scene/svg";
import type { Build, Slide } from "@/features/presentations/types";

export function listItems(text: string): string[] {
  return text.split("\n");
}

export function liveBuilds(slide: Slide): Build[] {
  const ids = new Set(slide.scene.layers.map((layer) => layer.id));
  return slide.builds.filter((build) => ids.has(build.layerId));
}

interface Step {
  layerId: string;
  effect: Build["effect"];
  item: number | null;
}

export function buildSteps(slide: Slide): Step[] {
  return liveBuilds(slide).flatMap((build): Step[] => {
    const layer = slide.scene.layers.find((candidate) => candidate.id === build.layerId);
    if (!layer || layer.hidden) return [];
    if (build.byItem && layer.kind === "label" && layer.list !== undefined) {
      return listItems(layer.text).map((_, item) => ({ ...build, item }));
    }
    return [{ layerId: build.layerId, effect: build.effect, item: null }];
  });
}

export function revealAt(slide: Slide, step: number): DesignReveal {
  const steps = buildSteps(slide);
  const hidden = new Set<string>();
  const items = new Map<string, number>();
  for (const [index, { layerId, item }] of steps.entries()) {
    const shown = index < step;
    if (item === null) {
      if (!shown) hidden.add(layerId);
    } else {
      items.set(layerId, (items.get(layerId) ?? 0) + (shown ? 1 : 0));
    }
  }
  for (const [layerId, count] of items) if (count === 0) hidden.add(layerId);
  const latest = step > 0 ? steps[step - 1] : undefined;
  return {
    hidden,
    items,
    fade: latest?.effect === "fade" ? { layerId: latest.layerId, item: latest.item } : null,
  };
}
