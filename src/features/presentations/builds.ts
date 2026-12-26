import type { DesignReveal } from "@/features/design/scene/svg";
import type { EffectSettings } from "@/features/presentations/effects/catalogue";
import type { Build, BuildPhase, Slide } from "@/features/presentations/types";

export function listItems(text: string): string[] {
  return text.split("\n");
}

export function liveBuilds(slide: Slide): Build[] {
  const ids = new Set(slide.scene.layers.map((layer) => layer.id));
  return slide.builds.filter((build) => ids.has(build.layerId));
}

export function buildFor(slide: Slide, layerId: string, phase: BuildPhase): Build | undefined {
  return slide.builds.find((build) => build.layerId === layerId && build.phase === phase);
}

export function withEffect(
  slide: Slide,
  layerId: string,
  phase: BuildPhase,
  settings: EffectSettings | null
): Build[] {
  const builds = liveBuilds(slide);
  const current = buildFor(slide, layerId, phase);
  if (settings === null) return builds.filter((build) => build !== current);
  if (current) return builds.map((build) => (build === current ? { ...build, settings } : build));
  return [...builds, { layerId, phase, settings, byItem: false, withPrevious: false }];
}

export interface BuildAction {
  build: Build;
  item: number | null;
}

export type Step = readonly BuildAction[];

function actionsOf(slide: Slide, build: Build): BuildAction[] {
  const layer = slide.scene.layers.find((candidate) => candidate.id === build.layerId);
  if (!layer || layer.hidden) return [];
  const byItem = build.phase === "entrance" && build.byItem;
  if (byItem && layer.kind === "label" && layer.list !== undefined) {
    return listItems(layer.text).map((_, item) => ({ build, item }));
  }
  return [{ build, item: null }];
}

export function buildSteps(slide: Slide): Step[] {
  const steps: BuildAction[][] = [];
  for (const build of liveBuilds(slide)) {
    const [first, ...rest] = actionsOf(slide, build);
    if (!first) continue;
    const previous = steps.at(-1);
    if (build.withPrevious && previous) previous.push(first);
    else steps.push([first]);
    for (const action of rest) steps.push([action]);
  }
  return steps;
}

export function revealAt(slide: Slide, step: number): DesignReveal {
  const steps = buildSteps(slide);
  const hidden = new Set<string>();
  const items = new Map<string, number>();
  const placed = new Set<string>();
  for (const { build, item } of steps.flat()) {
    if (build.phase === "play" || placed.has(build.layerId)) continue;
    placed.add(build.layerId);
    if (build.phase === "entrance") hidden.add(build.layerId);
    if (item !== null) items.set(build.layerId, 0);
  }
  for (const { build, item } of steps.slice(0, step).flat()) {
    if (build.phase === "exit") hidden.add(build.layerId);
    if (build.phase !== "entrance") continue;
    hidden.delete(build.layerId);
    if (item !== null) items.set(build.layerId, item + 1);
  }
  for (const [layerId, count] of items) if (count === 0) items.delete(layerId);
  return { hidden, items };
}
