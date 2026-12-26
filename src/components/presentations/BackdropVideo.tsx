import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { useMediaFile } from "@/features/media-files/useMediaFile";
import type { MediaPlayers } from "@/components/presentations/MediaPlayer";
import type { DesignBackground } from "@/features/design/scene/model";
import { designFilterSvg } from "@/features/design/scene/svg";
import type { SlideVideo } from "@/features/presentations/types";
import { prefersReducedMotion } from "@/lib/motion";

export const BACKDROP_ID = "backdrop";

const FIT = { cover: "object-cover", contain: "object-contain", stretch: "object-fill" } as const;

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
      {url !== null && (
        <video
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
