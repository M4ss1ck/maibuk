/**
 * The fonts a reflowable page can read in (#955), the Frame's side. Bundled
 * fonts are `@font-face` rules in `assets/ui/fonts.css`, whose files the host
 * shim hands the Frame as `blob:` URLs, so they load with no network request.
 * An imported font's bytes come from the Worker, which reads them through the
 * font's File Grant, and register as a `FontFace` under {@link userFontFamily}.
 */

import type { FrameFont } from "./types";

/** The bundled fonts in picker order, with the label key of each one's note. */
export const BUNDLED_FONTS = [
  {
    id: "literata",
    name: "Literata",
    family: '"Literata", Georgia, serif',
    note: "fontLiterataNote",
  },
  {
    id: "atkinson-hyperlegible",
    name: "Atkinson Hyperlegible",
    family: '"Atkinson Hyperlegible", sans-serif',
    note: "fontAtkinsonNote",
  },
  {
    id: "opendyslexic",
    name: "OpenDyslexic",
    family: '"OpenDyslexic", sans-serif',
    note: "fontDyslexicNote",
  },
  {
    id: "jetbrains-mono",
    name: "JetBrains Mono",
    family: '"JetBrains Mono", monospace',
    note: "fontMonoNote",
  },
] as const;

/** The CSS family an imported font registers under. */
export function userFontFamily(id: string): string {
  return `maibuk-user-${id}`;
}

/** The imported font's id a `user:<id>` font names, or null for any other font. */
export function userFontId(font: string): string | null {
  return font.startsWith("user:") ? font.slice(5) : null;
}

/** The `font-family` value `font` draws the page in, or null for the Publisher font. */
export function fontFamilyFor(font: string): string | null {
  const bundled = BUNDLED_FONTS.find((item) => item.id === font);
  if (bundled) return bundled.family;
  if (font === "system-serif") return "serif";
  if (font === "system-sans") return "sans-serif";
  const id = userFontId(font);
  return id === null ? null : `"${userFontFamily(id)}", serif`;
}

/** The name the Font row shows for `font`, or null for the Publisher font. */
export function fontName(
  font: string,
  fonts: readonly FrameFont[],
  labels: { fontSystemSerif: string; fontSystemSans: string }
): string | null {
  const bundled = BUNDLED_FONTS.find((item) => item.id === font);
  if (bundled) return bundled.name;
  if (font === "system-serif") return labels.fontSystemSerif;
  if (font === "system-sans") return labels.fontSystemSans;
  const id = userFontId(font);
  return id === null ? null : (fonts.find((item) => item.id === id)?.name ?? null);
}

/**
 * Registers an imported font's bytes as a `FontFace`. False when the bytes do
 * not load as a font; true where the Frame has no `FontFace` to register with.
 */
export async function registerUserFont(id: string, buffer: ArrayBuffer): Promise<boolean> {
  const FontFaceCtor = (globalThis as { FontFace?: typeof FontFace }).FontFace;
  if (typeof FontFaceCtor !== "function" || !document.fonts) return true;
  try {
    const face = new FontFaceCtor(userFontFamily(id), buffer);
    await face.load();
    document.fonts.add(face);
    return true;
  } catch {
    return false;
  }
}
