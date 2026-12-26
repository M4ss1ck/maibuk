import type { DesignMedia } from "@/features/design/scene/model";
import type { DesignDoc } from "@/features/design/scene/paint-types";
import { addMediaFile } from "@/features/media-files/media-files";

export const MEDIA_ACCEPT = "video/mp4,video/webm,audio/*";

const PROBE_MS = 8000;
const POSTER_EDGE = 1280;
const POSTER_AT = 0.1;

const TYPES: Readonly<Record<string, string>> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  flac: "audio/flac",
};

export function mediaMime(file: File): string | null {
  const known = file.type.split(";")[0];
  if (known === "video/mp4" || known === "video/webm" || known.startsWith("audio/")) return known;
  return TYPES[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

interface Probe {
  duration: number | null;
  width: number;
  height: number;
  poster: string | null;
}

function once(element: HTMLMediaElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("timeout")), PROBE_MS);
    const settle = (run: () => void) => () => {
      window.clearTimeout(timer);
      run();
    };
    element.addEventListener(event, settle(resolve), { once: true });
    element.addEventListener(
      "error",
      settle(() => reject(new Error("unplayable"))),
      {
        once: true,
      }
    );
  });
}

function drawPoster(video: HTMLVideoElement): string | null {
  const scale = Math.min(1, POSTER_EDGE / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

async function probe(file: Blob, mediaType: DesignMedia["mediaType"]): Promise<Probe | null> {
  const element = document.createElement(mediaType);
  const url = URL.createObjectURL(file);
  try {
    element.muted = true;
    element.preload = "auto";
    const ready = once(element, mediaType === "video" ? "loadeddata" : "loadedmetadata");
    element.src = url;
    await ready;
    const duration = Number.isFinite(element.duration) ? element.duration : null;
    if (!(element instanceof HTMLVideoElement))
      return { duration, width: 0, height: 0, poster: null };
    if (element.videoWidth === 0) return null;
    const seeked = once(element, "seeked");
    element.currentTime = Math.min(POSTER_AT, (duration ?? 1) / 2);
    await seeked;
    return {
      duration,
      width: element.videoWidth,
      height: element.videoHeight,
      poster: drawPoster(element),
    };
  } catch {
    return null;
  } finally {
    element.removeAttribute("src");
    element.load();
    URL.revokeObjectURL(url);
  }
}

export interface ImportedMedia {
  layer: DesignMedia;
  poster: string | null;
  playable: boolean;
}

export async function importMedia(file: File, doc: DesignDoc): Promise<ImportedMedia | null> {
  const mime = mediaMime(file);
  if (mime === null) return null;
  const mediaType = mime.startsWith("video/") ? "video" : "audio";
  const stored = file.type === mime ? file : new Blob([file], { type: mime });
  const found = await probe(stored, mediaType);
  const media = await addMediaFile(stored);
  const audio = mediaType === "audio";
  const natural = {
    width: found?.width || (audio ? doc.width * 0.3 : doc.width / 2),
    height: found?.height || (audio ? doc.height * 0.1 : doc.height / 2),
  };
  const scale = Math.min(1, doc.width / natural.width, doc.height / natural.height);
  const width = natural.width * scale;
  const height = natural.height * scale;
  return {
    poster: found?.poster ?? null,
    playable: found !== null,
    layer: {
      id: crypto.randomUUID(),
      name: file.name.replace(/\.[^.]+$/, ""),
      kind: "media",
      opacity: 1,
      locked: false,
      hidden: false,
      x: (doc.width - width) / 2,
      y: (doc.height - height) / 2,
      width,
      height,
      rotation: 0,
      media,
      mediaType,
      mime,
      size: file.size,
      duration: found?.duration ?? null,
      poster: null,
      loop: false,
      muted: false,
      volume: 1,
      trimStart: 0,
      trimEnd: null,
      controls: false,
      acrossSlides: false,
    },
  };
}
