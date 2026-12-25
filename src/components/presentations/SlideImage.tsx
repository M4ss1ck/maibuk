import { useMemo } from "react";
import type { DesignScene } from "@/features/design/scene/model";
import { browserDesignMeasure, designSceneSvg } from "@/features/design/scene/svg";

export function SlideImage({ scene, className }: { scene: DesignScene; className?: string }) {
  const src = useMemo(
    () =>
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        designSceneSvg(scene, browserDesignMeasure)
      )}`,
    [scene]
  );
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className={className}
      style={{ aspectRatio: `${scene.doc.width} / ${scene.doc.height}` }}
    />
  );
}
