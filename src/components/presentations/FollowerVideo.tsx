import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MediaFallback } from "@/components/presentations/MediaPlayer";
import type { DesignMedia } from "@/features/design/scene/model";
import { useMediaFile } from "@/features/media-files/useMediaFile";
import type { MediaStatus } from "@/features/presentations/media";

const DRIFT_SECONDS = 0.5;

export function FollowerVideo({
  layer,
  poster,
  status,
}: {
  layer: DesignMedia;
  poster: string | undefined;
  status: MediaStatus | undefined;
}) {
  const { t } = useTranslation();
  const file = useMediaFile(layer.media);
  const element = useRef<HTMLVideoElement>(null);
  const [unplayable, setUnplayable] = useState(false);
  const url = file.state === "ready" ? file.url : null;
  const playing = status?.playing === true;
  const at = status?.at ?? layer.trimStart;
  useEffect(() => {
    const node = element.current;
    if (!node || url === null) return;
    node.muted = true;
    if (Math.abs(node.currentTime - at) > DRIFT_SECONDS) node.currentTime = at;
    if (playing) void node.play()?.catch(() => {});
    else node.pause();
  }, [url, playing, at]);
  if (file.state === "missing" || unplayable) {
    return (
      <MediaFallback
        layer={layer}
        poster={poster}
        reason={t(unplayable ? "presentations.media.unplayable" : "presentations.media.missing")}
      />
    );
  }
  return (
    <video
      ref={element}
      src={url ?? undefined}
      poster={poster}
      muted
      playsInline
      aria-label={layer.name}
      className="h-full w-full object-fill"
      onError={() => setUnplayable(true)}
    />
  );
}
