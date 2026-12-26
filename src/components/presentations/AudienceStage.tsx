import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackdropVideo } from "@/components/presentations/BackdropVideo";
import { MediaPlayer, type MediaPlayers } from "@/components/presentations/MediaPlayer";
import { boxStyle, SlideFit, SlideFrame } from "@/components/presentations/SlideFrame";
import { buildSteps, revealAt } from "@/features/presentations/builds";
import { EFFECTS, type EffectSettings } from "@/features/presentations/effects/catalogue";
import {
  audioAt,
  type MediaStatus,
  slideVideo,
  startedMedia,
} from "@/features/presentations/media";
import type { Position } from "@/features/presentations/playback";
import type { PresentationDoc } from "@/features/presentations/types";

function playedBetween(doc: PresentationDoc, from: Position, to: Position): EffectSettings | null {
  const slide = doc.slides[to.index];
  if (to.index > from.index) return slide.transition;
  if (to.index !== from.index || to.step !== from.step + 1) return null;
  const actions = buildSteps(slide)[from.step] ?? [];
  return (
    actions.find(({ build }) => EFFECTS[build.settings.effect].duration > 0)?.build.settings ?? null
  );
}

export interface AudienceStageProps {
  doc: PresentationDoc;
  position: Position;
  players: MediaPlayers;
  onMedia?: (media: MediaStatus[]) => void;
}

export function AudienceStage({ doc, position, players, onMedia }: AudienceStageProps) {
  const slide = doc.slides[position.index];
  const reveal = useMemo(() => revealAt(slide, position.step), [slide, position.step]);
  const started = useMemo(() => startedMedia(slide, position.step), [slide, position.step]);
  const audio = useMemo(() => audioAt(doc, position), [doc, position]);
  const shown = useRef(position);
  const [leaving, setLeaving] = useState<{ from: Position; settings: EffectSettings } | null>(null);
  const statuses = useRef(new Map<string, MediaStatus>());

  const report = useCallback(
    (id: string, status: MediaStatus | null) => {
      if (status === null && !statuses.current.has(id)) return;
      if (status) statuses.current.set(id, status);
      else statuses.current.delete(id);
      onMedia?.([...statuses.current.values()]);
    },
    [onMedia]
  );

  useEffect(() => {
    const from = shown.current;
    shown.current = position;
    if (from.index === position.index && from.step === position.step) return;
    const settings = playedBetween(doc, from, position);
    setLeaving(settings && settings.duration > 0 ? { from, settings } : null);
  }, [doc, position]);

  useEffect(() => {
    if (leaving === null) return;
    const timer = window.setTimeout(() => setLeaving(null), leaving.settings.duration);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  const departed = leaving ? doc.slides[leaving.from.index] : undefined;
  const departedReveal = useMemo(
    () => (leaving ? revealAt(doc.slides[leaving.from.index], leaving.from.step) : undefined),
    [doc, leaving]
  );
  const frozen = leaving !== null;
  const video = slideVideo(slide);
  const { scene } = slide;
  return (
    <div className="relative h-full w-full overflow-hidden">
      <div key={slide.id} className="absolute inset-0">
        <SlideFrame
          scene={scene}
          reveal={reveal}
          interactive
          backdrop={
            video && (
              <BackdropVideo
                key={video.media}
                video={video}
                background={scene.background}
                frozen={frozen}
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
              frozen={frozen}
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
      {departed && leaving && (
        <div
          className="slide-leaving pointer-events-none absolute inset-0"
          data-testid="effect"
          style={{ animationDuration: `${leaving.settings.duration}ms` }}
          aria-hidden="true"
        >
          <SlideFrame scene={departed.scene} reveal={departedReveal} />
        </div>
      )}
    </div>
  );
}
