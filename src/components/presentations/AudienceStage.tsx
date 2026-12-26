import { useEffect, useMemo, useRef, useState } from "react";
import { SlideFrame } from "@/components/presentations/SlideFrame";
import { buildSteps, revealAt } from "@/features/presentations/builds";
import { EFFECTS, type EffectSettings } from "@/features/presentations/effects/catalogue";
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

export function AudienceStage({ doc, position }: { doc: PresentationDoc; position: Position }) {
  const slide = doc.slides[position.index];
  const reveal = useMemo(() => revealAt(slide, position.step), [slide, position.step]);
  const shown = useRef(position);
  const [leaving, setLeaving] = useState<{ from: Position; settings: EffectSettings } | null>(null);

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
  return (
    <div className="relative h-full w-full overflow-hidden">
      <div key={slide.id} className="absolute inset-0">
        <SlideFrame scene={slide.scene} reveal={reveal} />
      </div>
      {departed && leaving && (
        <div
          className="slide-leaving absolute inset-0"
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
