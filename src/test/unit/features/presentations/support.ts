import { effectDefaults, type EffectId } from "@/features/presentations/effects/catalogue";
import type { Build } from "@/features/presentations/types";
import type { LayoutNames } from "@/features/presentations/slides";

export const slideNames: LayoutNames = {
  title: "Title",
  subtitle: "Subtitle",
  body: "Body",
  quote: "Quote",
  attribution: "Attribution",
  caption: "Caption",
  frame: "Picture area",
};

export function build(
  layerId: string,
  effect: EffectId = "appear",
  rest: Partial<Build> = {}
): Build {
  return {
    layerId,
    phase: "entrance",
    settings: effectDefaults(effect),
    byItem: false,
    withPrevious: false,
    ...rest,
  };
}
