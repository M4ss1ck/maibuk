import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AudienceStage } from "@/components/presentations/AudienceStage";
import { buildSteps } from "@/features/presentations/builds";
import type { EffectUse } from "@/features/presentations/effects/catalogue";
import type { Position } from "@/features/presentations/playback";
import type { PresentationDoc, Slide } from "@/features/presentations/types";

export type PreviewTarget = "slide" | { use: EffectUse; layerId: string | null };

const PAUSE_MS = 500;

function previewOf(slide: Slide, before: Slide | undefined, target: PreviewTarget) {
  const blank: Slide = {
    ...slide,
    id: "before",
    builds: [],
    video: undefined,
    scene: { ...slide.scene, layers: [], background: { type: "solid", color: "#000000" } },
  };
  const slides = [before ?? blank, slide];
  const steps = buildSteps(slide);
  const start = { index: 0, step: buildSteps(slides[0]).length };
  const entered: Position = { index: 1, step: 0 };
  if (target === "slide") {
    return {
      slides,
      path: [start, entered, ...steps.map((_, at) => ({ index: 1, step: at + 1 }))],
    };
  }
  if (target.use === "slide") return { slides, path: [start, entered] };
  const at = steps.findIndex((step) =>
    step.some(({ build }) => build.layerId === target.layerId && build.phase === target.use)
  );
  return { slides, path: at < 0 ? [] : [at, at + 1].map((step) => ({ index: 1, step })) };
}

export function SlidePreview({
  doc,
  index,
  target,
  onClose,
}: {
  doc: PresentationDoc;
  index: number;
  target: PreviewTarget;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [preview] = useState(() => previewOf(doc.slides[index], doc.slides[index - 1], target));
  const shown = useMemo(() => ({ ...doc, slides: preview.slides }), [doc, preview]);
  const [at, setAt] = useState(0);
  const players = useRef(new Map<string, HTMLMediaElement>());
  const timer = useRef(0);
  const { path } = preview;

  useEffect(() => {
    const stop = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
      }
      onClose();
    };
    const events = ["keydown", "pointerdown"] as const;
    for (const name of events) window.addEventListener(name, stop, true);
    return () => {
      for (const name of events) window.removeEventListener(name, stop, true);
      window.clearTimeout(timer.current);
    };
  }, [onClose]);

  useEffect(() => {
    if (path.length === 0) onClose();
  }, [path, onClose]);

  const settled = useCallback(() => {
    window.clearTimeout(timer.current);
    const next = () => (at + 1 < path.length ? setAt(at + 1) : onClose());
    if (at === 0 && path.length > 0) next();
    else timer.current = window.setTimeout(next, PAUSE_MS);
  }, [at, path.length, onClose]);

  const position = path[at];
  return (
    <div data-testid="slide-preview" className="absolute inset-0 z-40 bg-black">
      <p role="status" className="sr-only">
        {t("presentations.editor.previewing")}
      </p>
      {position && (
        <AudienceStage doc={shown} position={position} players={players} onSettled={settled} />
      )}
    </div>
  );
}
