import type { CoverScene } from "@/features/covers/scene/schema";

export function collectFonts(scene: CoverScene): string[] {
  const seen = new Set<string>();
  for (const layer of scene.layers) {
    if (layer.type === "text") seen.add(layer.font.family);
  }
  return [...seen];
}

export async function ensureFontsLoaded(families: string[]): Promise<void> {
  const fonts = (globalThis as { document?: { fonts?: FontFaceSet } }).document?.fonts;
  if (!fonts) return;
  const specs = ["16px", "bold 16px", "italic 16px"];
  await Promise.all(
    families.flatMap((family) =>
      specs.map((spec) => fonts.load(`${spec} "${family}"`).catch(() => undefined))
    )
  );
  await fonts.ready;
}
