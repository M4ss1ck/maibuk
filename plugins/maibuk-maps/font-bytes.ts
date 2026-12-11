import cinzel from "./assets/ui/fonts/Cinzel-wght.ttf?inline";
import imFellEnglish from "./assets/ui/fonts/IMFeENrm28P.ttf?inline";
import medievalSharp from "./assets/ui/fonts/MedievalSharp.ttf?inline";
import uncialAntiqua from "./assets/ui/fonts/UncialAntiqua-Regular.ttf?inline";
import type { ExportFont } from "./export";
import { MAP_LABEL_FONT_FAMILIES } from "./maps";

function inlinedFontFiles(): Readonly<Record<string, string>> {
  return {
    [MAP_LABEL_FONT_FAMILIES["im-fell-english"]]: imFellEnglish,
    [MAP_LABEL_FONT_FAMILIES.cinzel]: cinzel,
    [MAP_LABEL_FONT_FAMILIES["uncial-antiqua"]]: uncialAntiqua,
    [MAP_LABEL_FONT_FAMILIES["medieval-sharp"]]: medievalSharp,
  };
}

let decodedFonts: readonly ExportFont[] | null = null;

export function bundledFonts(): readonly ExportFont[] {
  decodedFonts ??= Object.entries(inlinedFontFiles()).map(([family, data]) => ({
    family,
    ...decodeDataUri(data),
  }));
  return decodedFonts;
}

export function bundledFontBytes(family: string): Uint8Array | null {
  const data = inlinedFontFiles()[family];
  return data === undefined ? null : decodeDataUri(data).bytes;
}

function binaryToBytes(binary: string): Uint8Array {
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeDataUri(data: string): { bytes: Uint8Array; mime: string } {
  const comma = data.indexOf(",");
  if (!data.startsWith("data:") || comma === -1) {
    throw new Error("a bundled font is not an inlined data URI");
  }
  const mime = data.slice("data:".length, data.indexOf(";")) || "font/ttf";
  return { bytes: binaryToBytes(atob(data.slice(comma + 1))), mime };
}
