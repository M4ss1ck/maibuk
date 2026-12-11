import type { FrameFont } from "./types";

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

export function userFontFamily(id: string): string {
  return `maibuk-user-${id}`;
}

export function userFontId(font: string): string | null {
  return font.startsWith("user:") ? font.slice(5) : null;
}

export function fontFamilyFor(font: string): string | null {
  const bundled = BUNDLED_FONTS.find((item) => item.id === font);
  if (bundled) return bundled.family;
  if (font === "system-serif") return "serif";
  if (font === "system-sans") return "sans-serif";
  const id = userFontId(font);
  return id === null ? null : `"${userFontFamily(id)}", serif`;
}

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
