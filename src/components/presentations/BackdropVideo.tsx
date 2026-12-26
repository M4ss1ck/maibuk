import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MediaNotice } from "@/components/presentations/MediaPlayer";
import { useMediaFile } from "@/features/media-files/useMediaFile";
import type { MediaPlayers } from "@/components/presentations/MediaPlayer";
import type { DesignBackground } from "@/features/design/scene/model";
import { designFilterSvg } from "@/features/design/scene/svg";
import type { SlideVideo } from "@/features/presentations/types";
import { prefersReducedMotion } from "@/lib/motion";

export const BACKDROP_ID = "backdrop";

const FIT = {
  cover: "object-cover object-left-top",
  contain: "object-contain object-left-top",
  stretch: "object-fill",
} as const;

export function BackdropVideo({
  video,
  background,
  frozen,
  players,
  id,
}: {
  video: SlideVideo;
  background: DesignBackground;
  frozen: boolean;
  players?: MediaPlayers;
  id?: string;
}) {
  const file = useMediaFile(video.media);
  const element = useRef<HTMLVideoElement>(null);
  const url = file.state === "ready" ? file.url : null;
  const [broken, setBroken] = useState<string | null>(null);
  const { t } = useTranslation();
  const unplayable = url !== null && broken === url;
  const problem = file.state === "missing" ? "missing" : unplayable ? "unplayable" : null;
  const still = prefersReducedMotion();
  useEffect(() => {
    const node = element.current;
    if (!node || url === null) return;
    node.muted = true;
    if (frozen || still) node.pause();
    else void node.play()?.catch(() => {});
  }, [url, frozen, still]);
  useEffect(() => {
    const node = element.current;
    const map = players?.current;
    if (!node || !map || id === undefined || url === null) return;
    map.set(id, node);
    return () => {
      map.delete(id);
    };
  }, [players, url, id]);
  const filterId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const defs = useRef<SVGSVGElement>(null);
  const image = background.type === "image" ? background : null;
  const filter = designFilterSvg(image?.filters, filterId, window.innerWidth);
  useLayoutEffect(() => {
    const parsed = new DOMParser().parseFromString(
      `<svg xmlns="http://www.w3.org/2000/svg">${filter}</svg>`,
      "image/svg+xml"
    ).documentElement;
    defs.current?.replaceChildren(...document.importNode(parsed, true).children);
  }, [filter]);
  return (
    <>
      <svg ref={defs} className="absolute size-0" aria-hidden="true" />
      {problem && (
        <div className="absolute bottom-0 left-0 text-white">
          <MediaNotice name={video.name} reason={t(`presentations.media.${problem}`)} />
        </div>
      )}
      {url !== null && problem === null && (
        <video
          onError={() => setBroken(url)}
          ref={element}
          src={url}
          muted
          loop
          playsInline
          controls={still}
          aria-label={video.name}
          data-testid="backdrop-video"
          className={`absolute inset-0 h-full w-full ${FIT[image?.fit ?? "cover"]}`}
          style={{
            opacity: image?.opacity ?? 1,
            filter: filter === "" ? undefined : `url(#${filterId})`,
          }}
        />
      )}
    </>
  );
}
