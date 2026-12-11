import { isStoredV2, loadSceneV2 } from "@/features/covers/scene/migrate-v2";
import type { CoverDoc } from "@/features/covers/scene/schema";
import { type CoverMeasure, coverLabelLayout } from "@/features/covers/scene/svg";
import type { CoverLabel, CoverSceneV2 } from "@/features/covers/scene/v2";

function fittedLabel(label: CoverLabel, measure: CoverMeasure): CoverLabel | null {
  if (
    label.sizing !== "fixed" ||
    label.rotation !== 0 ||
    label.bend !== 0 ||
    label.text.trim() === ""
  ) {
    return null;
  }
  const fixed = coverLabelLayout(label, measure(label));
  const autoLabel = { ...label, sizing: "auto" as const };
  const auto = coverLabelLayout(autoLabel, measure(autoLabel));
  if (
    fixed.lines.length !== auto.lines.length ||
    fixed.lines.some((line, index) => line !== auto.lines[index])
  ) {
    return null;
  }
  const width = auto.width;
  const x =
    label.align === "left"
      ? label.x
      : label.align === "center"
        ? label.x + (label.width - width) / 2
        : label.x + label.width - width;
  return { ...label, sizing: "auto", width, height: auto.height, x };
}

export function fitLabelsToText(scene: CoverSceneV2, measure: CoverMeasure): CoverSceneV2 {
  let changed = false;
  const layers = scene.layers.map((layer) => {
    if (layer.kind !== "label") return layer;
    const fitted = fittedLabel(layer, measure);
    if (fitted === null) return layer;
    changed = true;
    return fitted;
  });
  return changed ? { ...scene, layers } : scene;
}

export function openCoverScene(
  raw: string | null | undefined,
  fallbackDoc: CoverDoc,
  measure: CoverMeasure
): CoverSceneV2 {
  const scene = loadSceneV2(raw, fallbackDoc);
  return isStoredV2(raw) ? scene : fitLabelsToText(scene, measure);
}
