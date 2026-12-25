import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { SlideFrame } from "@/components/presentations/SlideFrame";
import { revealAt } from "@/features/presentations/builds";
import type { Position } from "@/features/presentations/playback";
import type { PresentationDoc } from "@/features/presentations/types";

const TRANSITION_MS = 400;

export function AudienceStage({ doc, position }: { doc: PresentationDoc; position: Position }) {
  const slide = doc.slides[position.index];
  const reveal = useMemo(() => revealAt(slide, position.step), [slide, position.step]);
  const shown = useRef(position);
  const [leaving, setLeaving] = useState<Position | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);

  useEffect(() => {
    const previous = shown.current;
    shown.current = position;
    if (previous.index === position.index) return;
    setDirection(position.index > previous.index ? 1 : -1);
    setLeaving(previous);
  }, [position]);

  useEffect(() => {
    if (leaving === null) return;
    const timer = window.setTimeout(() => setLeaving(null), TRANSITION_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  const departed = leaving ? doc.slides[leaving.index] : undefined;
  const departedReveal = useMemo(
    () => (leaving ? revealAt(doc.slides[leaving.index], leaving.step) : undefined),
    [doc, leaving]
  );
  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{ "--slide-direction": direction } as CSSProperties}
    >
      {departed && slide.transition !== "none" && (
        <div
          key={`leaving-${departed.id}`}
          className="slide-layer absolute inset-0"
          data-leaving={slide.transition}
          aria-hidden="true"
        >
          <SlideFrame scene={departed.scene} reveal={departedReveal} />
        </div>
      )}
      <div
        key={slide.id}
        className="slide-layer absolute inset-0"
        data-transition={slide.transition}
      >
        <SlideFrame scene={slide.scene} reveal={reveal} />
      </div>
    </div>
  );
}
