import { useId, useLayoutEffect, useMemo, useRef } from "react";
import {
  browserDesignMeasure,
  designSceneSvg,
  type DesignReveal,
} from "@/features/design/scene/svg";
import type { DesignScene } from "@/features/design/scene/model";

export interface SlideFrameProps {
  scene: DesignScene;
  reveal?: DesignReveal;
}

export function SlideFrame({ scene, reveal }: SlideFrameProps) {
  const prefix = `s${useId().replace(/[^a-zA-Z0-9]/g, "")}-`;
  const svg = useMemo(
    () => designSceneSvg(scene, browserDesignMeasure, { reveal, idPrefix: prefix }),
    [scene, reveal, prefix]
  );
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const parsed = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
    host.current?.replaceChildren(document.importNode(parsed, true));
  }, [svg]);
  return <div ref={host} className="slide-frame h-full w-full" data-testid="slide-frame" />;
}
