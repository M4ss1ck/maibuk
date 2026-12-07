// Migrated v1 Cover text layers land as fixed Labels as wide as 80% of the
// page. When their text would lay out the same way at auto width, fit the box
// to the text so the selection box and hit area stop spanning the page.

import { isStoredV2, loadSceneV2 } from "@/features/covers/scene/migrate-v2";
import type { CoverDoc } from "@/features/covers/scene/schema";
import { type CoverMeasure, coverLabelLayout } from "@/features/covers/scene/svg";
import type { CoverLabel, CoverSceneV2 } from "@/features/covers/scene/v2";

/** The fitted Label, or null when its box must stay as stored. */
function fittedLabel(label: CoverLabel, measure: CoverMeasure): CoverLabel | null {
  // A turned or bent Label keeps its box centre (and, when bent, its arc)
  // tied to the stored width and height, so refitting it would move the text.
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
  // Keep the text's drawn x: the Svg derives it from the align and the box
  // width, so the box shrinks around the text instead of moving it.
  const x =
    label.align === "left"
      ? label.x
      : label.align === "center"
        ? label.x + (label.width - width) / 2
        : label.x + label.width - width;
  return { ...label, sizing: "auto", width, height: auto.height, x };
}

/** Refit every Cover Label whose text never soft-wraps at its stored width. Pure. */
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

/** Load a persisted Cover, fitting Labels only on the v1 migration path. */
export function openCoverScene(
  raw: string | null | undefined,
  fallbackDoc: CoverDoc,
  measure: CoverMeasure
): CoverSceneV2 {
  const scene = loadSceneV2(raw, fallbackDoc);
  // A Cover saved as v2 may carry a fixed Label the author chose on purpose.
  return isStoredV2(raw) ? scene : fitLabelsToText(scene, measure);
}
