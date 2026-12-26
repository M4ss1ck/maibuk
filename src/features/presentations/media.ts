import type { DesignMedia } from "@/features/design/scene/model";
import { buildFor, buildSteps, revealAt } from "@/features/presentations/builds";
import type { Position } from "@/features/presentations/playback";
import type { PresentationDoc, Slide, SlideVideo } from "@/features/presentations/types";

export interface MediaStatus {
  id: string;
  name: string;
  playing: boolean;
  at: number;
  left: number | null;
}

const isMedia = (layer: { kind: string }): layer is DesignMedia => layer.kind === "media";

export function mediaLayers(slide: Slide): DesignMedia[] {
  return slide.scene.layers.filter(isMedia).filter((layer) => !layer.hidden);
}

export function startedMedia(slide: Slide, step: number): Set<string> {
  const { hidden } = revealAt(slide, step);
  const played = new Set(
    buildSteps(slide)
      .slice(0, step)
      .flat()
      .filter(({ build }) => build.phase === "play")
      .map(({ build }) => build.layerId)
  );
  return new Set(
    mediaLayers(slide)
      .filter(({ id }) => !hidden.has(id) && (!buildFor(slide, id, "play") || played.has(id)))
      .map(({ id }) => id)
  );
}

export interface PlacedAudio {
  key: string;
  layer: DesignMedia;
  here: boolean;
  started: boolean;
}

export function audioAt(doc: PresentationDoc, { index, step }: Position): PlacedAudio[] {
  const audio = (slide: Slide, at: number, here: boolean): PlacedAudio[] => {
    const started = startedMedia(slide, at);
    return mediaLayers(slide)
      .filter((layer) => layer.mediaType === "audio")
      .filter((layer) => here || (layer.acrossSlides && started.has(layer.id)))
      .map((layer) => ({
        key: `${slide.id}:${layer.id}`,
        layer,
        here,
        started: started.has(layer.id),
      }));
  };
  return [
    ...doc.slides.slice(0, index).flatMap((slide) => audio(slide, Number.MAX_SAFE_INTEGER, false)),
    ...audio(doc.slides[index], step, true),
  ];
}

export function slideVideo(slide: Slide): SlideVideo | null {
  const { video, scene } = slide;
  if (!video) return null;
  if (video.poster === null) return video;
  const { background } = scene;
  return background.type === "image" && background.image === video.poster ? video : null;
}

type Trim = Pick<DesignMedia, "trimStart" | "trimEnd">;

export function mediaEnd({ trimEnd }: Trim, duration: number): number | null {
  const length = Number.isFinite(duration) && duration > 0 ? duration : null;
  if (trimEnd === null) return length;
  return length === null ? trimEnd : Math.min(trimEnd, length);
}

export function mediaTimeLeft(trim: Trim, at: number, duration: number): number | null {
  const end = mediaEnd(trim, duration);
  return end === null ? null : Math.max(0, end - at);
}

export function validTrim(
  start: number,
  end: number | null,
  duration: number | null
): { trimStart: number; trimEnd: number | null } {
  const limit = duration ?? Number.POSITIVE_INFINITY;
  const trimStart = Math.min(Math.max(0, start), Math.max(0, limit - 0.1));
  if (end === null || end >= limit) return { trimStart, trimEnd: null };
  return { trimStart, trimEnd: Math.max(trimStart + 0.1, end) };
}
