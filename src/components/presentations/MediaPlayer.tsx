import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DesignMedia } from "@/features/design/scene/model";
import { useMediaFile } from "@/features/media-files/useMediaFile";
import { type MediaStatus, mediaEnd, mediaTimeLeft } from "@/features/presentations/media";
import { prefersReducedMotion } from "@/lib/motion";

export type MediaPlayers = RefObject<Map<string, HTMLMediaElement>>;

export interface MediaPlayerProps {
  id: string;
  layer: DesignMedia;
  poster: string | undefined;
  started: boolean;
  frozen: boolean;
  shown: boolean;
  players: MediaPlayers;
  onStatus: (id: string, status: MediaStatus | null) => void;
}

const FULL = "h-full w-full object-fill";

export function MediaNotice({ name, reason }: { name: string; reason?: string }) {
  return (
    <p className="relative m-[1cqw] rounded bg-black/75 px-[1cqw] py-[0.4cqw] text-[1.4cqw]">
      {reason ? `${name}: ${reason}` : name}
    </p>
  );
}

export function MediaFallback({
  layer,
  poster,
  reason,
}: {
  layer: DesignMedia;
  poster: string | undefined;
  reason?: string;
}) {
  return (
    <div className="relative flex h-full w-full items-end bg-neutral-800 text-white">
      {poster && <img src={poster} alt="" className={`absolute inset-0 ${FULL}`} />}
      <MediaNotice name={layer.name} reason={reason} />
    </div>
  );
}

export function MediaPlayer({
  id,
  layer,
  poster,
  started,
  frozen,
  shown,
  players,
  onStatus,
}: MediaPlayerProps) {
  const { t } = useTranslation();
  const file = useMediaFile(layer.media);
  const url = file.state === "ready" ? file.url : null;
  const [unplayable, setUnplayable] = useState(false);
  const [refused, setRefused] = useState(false);
  const element = useRef<HTMLMediaElement | null>(null);
  const resume = useRef(false);
  const isFrozen = useRef(frozen);
  isFrozen.current = frozen;
  const { trimStart, trimEnd, loop, muted, volume } = layer;

  const attach = useCallback(
    (node: HTMLMediaElement | null) => {
      element.current = node;
      if (node) players.current.set(id, node);
      else players.current.delete(id);
    },
    [id, players]
  );

  const play = useCallback(() => {
    const media = element.current;
    if (!media) return;
    if (isFrozen.current) {
      resume.current = true;
      return;
    }
    void media.play()?.catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "NotAllowedError") setRefused(true);
    });
  }, []);

  useEffect(() => {
    const media = element.current;
    if (!media || url === null) return;
    media.muted = muted;
    media.volume = volume;
  }, [url, muted, volume]);

  useEffect(() => {
    const media = element.current;
    if (!media || url === null) return;
    media.currentTime = trimStart;
    if (started && !prefersReducedMotion()) play();
    else media.pause();
    return () => {
      resume.current = false;
    };
  }, [url, started, trimStart, play]);

  useEffect(() => {
    const media = element.current;
    if (!media || url === null) return;
    if (frozen) {
      if (media.paused) return;
      resume.current = true;
      media.pause();
    } else if (resume.current) {
      resume.current = false;
      play();
    }
  }, [url, frozen, play]);

  const report = useCallback(() => {
    const media = element.current;
    if (!media) return;
    onStatus(
      id,
      started
        ? {
            id,
            name: layer.name,
            playing: !media.paused && !media.ended,
            at: media.currentTime,
            left: mediaTimeLeft({ trimStart, trimEnd }, media.currentTime, media.duration),
          }
        : null
    );
  }, [id, layer.name, started, trimStart, trimEnd, onStatus]);

  useEffect(() => {
    report();
    return () => onStatus(id, null);
  }, [report, id, onStatus]);

  const finish = () => {
    const media = element.current;
    if (!media) return;
    if (loop) {
      media.currentTime = trimStart;
      play();
    } else media.pause();
  };

  const events = {
    onLoadedMetadata: () => {
      const media = element.current;
      if (media && media.currentTime < trimStart) media.currentTime = trimStart;
      report();
    },
    onTimeUpdate: () => {
      const media = element.current;
      if (!media) return;
      const end = mediaEnd({ trimStart, trimEnd }, media.duration);
      if (trimEnd !== null && end !== null && media.currentTime >= end && !media.paused) finish();
      report();
    },
    onPlay: () => {
      const media = element.current;
      if (!media) return;
      const end = mediaEnd({ trimStart, trimEnd }, media.duration);
      if (end !== null && media.currentTime >= end) media.currentTime = trimStart;
      report();
    },
    onPause: report,
    onEnded: () => {
      finish();
      report();
    },
    onError: () => {
      setUnplayable(true);
      onStatus(id, null);
    },
  };

  if (file.state === "missing" || unplayable) {
    if (layer.mediaType === "audio" && !(shown && layer.controls)) return null;
    return (
      <MediaFallback
        layer={layer}
        poster={poster}
        reason={t(unplayable ? "presentations.media.unplayable" : "presentations.media.missing")}
      />
    );
  }
  const controls = layer.controls || refused || prefersReducedMotion();
  if (layer.mediaType === "audio") {
    return (
      <audio
        ref={attach}
        src={url ?? undefined}
        controls={controls}
        aria-label={layer.name}
        className={shown && controls ? "pointer-events-auto h-full w-full" : "hidden"}
        {...events}
      >
        <track kind="captions" />
      </audio>
    );
  }
  return (
    <video
      ref={attach}
      src={url ?? undefined}
      poster={poster}
      controls={controls}
      playsInline
      aria-label={layer.name}
      className={FULL}
      {...events}
    >
      <track kind="captions" />
    </video>
  );
}
