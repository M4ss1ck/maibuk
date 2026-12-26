import { type RefObject, useCallback, useImperativeHandle, useMemo, useRef } from "react";
import { BACKDROP_ID, BackdropVideo } from "@/components/presentations/BackdropVideo";
import { MediaPlayer, type MediaPlayers } from "@/components/presentations/MediaPlayer";
import { boxStyle, SlideFit, SlideFrame } from "@/components/presentations/SlideFrame";
import { useEffectRun } from "@/components/presentations/useEffectRun";
import {
  audioAt,
  type MediaStatus,
  slideVideo,
  startedMedia,
} from "@/features/presentations/media";
import type { Position } from "@/features/presentations/playback";
import type { PresentationDoc } from "@/features/presentations/types";

export interface AudienceStageHandle {
  finish(): boolean;
}

export interface AudienceStageProps {
  doc: PresentationDoc;
  position: Position;
  players: MediaPlayers;
  onMedia?: (media: MediaStatus[]) => void;
  onSettled?: () => void;
  handle?: RefObject<AudienceStageHandle | null>;
}

export function AudienceStage({
  doc,
  position,
  players,
  onMedia,
  onSettled,
  handle,
}: AudienceStageProps) {
  const run = useEffectRun(doc, position, players, onSettled);
  const { shown, reveal, busy } = run;
  const slide = doc.slides[shown.index];
  const started = useMemo(() => startedMedia(slide, shown.step), [slide, shown.step]);
  const audio = useMemo(() => audioAt(doc, shown), [doc, shown]);
  const ownParts = useMemo(
    () => new Set(slide.builds.map((build) => build.layerId)),
    [slide.builds]
  );
  const statuses = useRef(new Map<string, MediaStatus>());
  useImperativeHandle(handle, () => ({ finish: run.finish }), [run.finish]);

  const report = useCallback(
    (id: string, status: MediaStatus | null) => {
      if (status === null && !statuses.current.has(id)) return;
      if (status) statuses.current.set(id, status);
      else statuses.current.delete(id);
      onMedia?.([...statuses.current.values()]);
    },
    [onMedia]
  );

  const video = slideVideo(slide);
  const { scene } = slide;
  return (
    <div className="relative h-full w-full overflow-hidden" data-effect-running={busy.size > 0}>
      <div key={slide.id} className="absolute inset-0">
        <SlideFrame
          scene={scene}
          reveal={reveal}
          interactive
          ownParts={ownParts}
          overLayer={(id) => run.canvasOver(id)}
          overlay={run.canvasOver(null)}
          backdrop={
            video && (
              <BackdropVideo
                key={video.media}
                id={`${slide.id}:${BACKDROP_ID}`}
                video={video}
                background={scene.background}
                frozen={busy.has(null)}
                players={players}
              />
            )
          }
          media={(layer, visible) => (
            <MediaPlayer
              key={layer.media}
              id={`${slide.id}:${layer.id}`}
              layer={layer}
              poster={layer.poster === null ? undefined : scene.images[layer.poster]}
              started={started.has(layer.id)}
              frozen={busy.has(null) || busy.has(layer.id)}
              shown={visible}
              players={players}
              onStatus={report}
            />
          )}
        />
      </div>
      <SlideFit scene={scene} className="pointer-events-none absolute inset-0">
        {audio.map(({ key, layer, here, started: playing }) => (
          <div key={key} className="absolute" style={boxStyle(scene, layer)}>
            <MediaPlayer
              id={key}
              layer={layer}
              poster={undefined}
              started={playing}
              frozen={false}
              shown={here && !reveal.hidden.has(layer.id)}
              players={players}
              onStatus={report}
            />
          </div>
        ))}
      </SlideFit>
    </div>
  );
}
