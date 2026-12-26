import { effectDefaults, type EffectId } from "@/features/presentations/effects/catalogue";
import type { DesignMedia } from "@/features/design/scene/model";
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

export function mediaLayer(id: string, rest: Partial<DesignMedia> = {}): DesignMedia {
  return {
    id,
    name: id,
    kind: "media",
    opacity: 1,
    locked: false,
    hidden: false,
    x: 100,
    y: 100,
    width: 640,
    height: 360,
    rotation: 0,
    media: "aaaaaaaa-1111-4111-8111-111111111111",
    mediaType: "video",
    mime: "video/mp4",
    size: 1000,
    duration: 10,
    poster: null,
    loop: false,
    muted: false,
    volume: 1,
    trimStart: 0,
    trimEnd: null,
    controls: false,
    acrossSlides: false,
    ...rest,
  };
}
