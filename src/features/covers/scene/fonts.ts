import type { CoverScene } from "@/features/covers/scene/schema";

export function collectFonts(scene: CoverScene): string[] {
  const seen = new Set<string>();
  for (const layer of scene.layers) {
    if (layer.type === "text") seen.add(layer.font.family);
  }
  return [...seen];
}
