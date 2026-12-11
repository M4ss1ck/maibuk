import { MAP_STYLES, type MapStyleId } from "./styles";

export const TEXTURE_IDS = ["grass", "sand", "marsh", "hatching", "dots"] as const;
export type TextureId = (typeof TEXTURE_IDS)[number];

interface TextureArt {
  tileMm: number;
  ink: string;
  marks: (ink: string) => string;
}

const TEXTURES: Readonly<Record<TextureId, TextureArt>> = {
  grass: {
    tileMm: 4,
    ink: "#5c7a3f",
    marks: (ink) =>
      `<path d="M 0.6 3.6 L 1.2 1.7 M 1.5 3.6 L 2.2 1.9 M 2.7 3.6 L 3.4 1.5" fill="none" stroke="${ink}" stroke-width="0.22" stroke-linecap="round"/>`,
  },
  sand: {
    tileMm: 3,
    ink: "#b39a63",
    marks: (ink) =>
      `<circle cx="0.6" cy="0.7" r="0.16" fill="${ink}"/><circle cx="2.1" cy="1.3" r="0.13" fill="${ink}"/><circle cx="1.1" cy="2.3" r="0.15" fill="${ink}"/><circle cx="2.5" cy="2.6" r="0.11" fill="${ink}"/>`,
  },
  marsh: {
    tileMm: 5,
    ink: "#4f7a72",
    marks: (ink) =>
      `<path d="M 0.4 1 H 2 M 2.8 1.9 H 4.6 M 1.1 3 H 2.6 M 3.4 3.6 H 4.2" fill="none" stroke="${ink}" stroke-width="0.24" stroke-linecap="round"/>`,
  },
  hatching: {
    tileMm: 3,
    ink: "#1f2933",
    marks: (ink) => `<path d="M 0 3 L 3 0" fill="none" stroke="${ink}" stroke-width="0.2"/>`,
  },
  dots: {
    tileMm: 4,
    ink: "#1f2933",
    marks: (ink) =>
      `<circle cx="1" cy="1" r="0.3" fill="${ink}"/><circle cx="3" cy="3" r="0.3" fill="${ink}"/>`,
  },
};

export function isTextureId(value: unknown): value is TextureId {
  return typeof value === "string" && (TEXTURE_IDS as readonly string[]).includes(value);
}

export function texturePatternId(id: TextureId, style: MapStyleId): string {
  return style === "atlas" ? `texture-${id}` : `texture-${id}-${style}`;
}

export function texturePattern(id: TextureId, style: MapStyleId): string {
  const art = TEXTURES[id];
  const ink = style === "atlas" ? art.ink : MAP_STYLES[style].ink;
  return `<pattern id="${texturePatternId(id, style)}" patternUnits="userSpaceOnUse" width="${String(
    art.tileMm
  )}" height="${String(art.tileMm)}">${art.marks(ink)}</pattern>`;
}
