import type { LineStyleId } from "./maps";

export const MAP_STYLE_IDS = ["atlas", "parchment", "ink", "night"] as const;
export type MapStyleId = (typeof MAP_STYLE_IDS)[number];

export const STYLE_ROLES = [
  "water",
  "land",
  "forest",
  "desert",
  "ink",
  "river",
  "label",
  "halo",
] as const;
export type StyleRole = (typeof STYLE_ROLES)[number];

export const MAP_STYLES: Readonly<Record<MapStyleId, Readonly<Record<StyleRole, string>>>> = {
  atlas: {
    water: "#d7e6ec",
    land: "#c8d5a3",
    forest: "#7fa36b",
    desert: "#e3cf9c",
    ink: "#1f2933",
    river: "#3b6e8f",
    label: "#1f2933",
    halo: "#d7e6ec",
  },
  parchment: {
    water: "#e9ddc4",
    land: "#dcc9a4",
    forest: "#9aa873",
    desert: "#e6ca95",
    ink: "#4a3b2a",
    river: "#7890a3",
    label: "#3d3022",
    halo: "#f4ecdd",
  },
  ink: {
    water: "#ffffff",
    land: "#e6e6e6",
    forest: "#c9c9c9",
    desert: "#f0f0f0",
    ink: "#000000",
    river: "#000000",
    label: "#000000",
    halo: "#ffffff",
  },
  night: {
    water: "#14202b",
    land: "#2d3b2f",
    forest: "#3c5244",
    desert: "#4a4130",
    ink: "#e8edf2",
    river: "#78a8c8",
    label: "#f0f4f8",
    halo: "#14202b",
  },
};

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function isStyleRole(value: unknown): value is StyleRole {
  return typeof value === "string" && (STYLE_ROLES as readonly string[]).includes(value);
}

export function isMapStyleId(value: unknown): value is MapStyleId {
  return typeof value === "string" && (MAP_STYLE_IDS as readonly string[]).includes(value);
}

export function styleOf(styleId: string | undefined): MapStyleId {
  return isMapStyleId(styleId) ? styleId : "atlas";
}

export function isMapColor(value: unknown): value is string {
  return isStyleRole(value) || (typeof value === "string" && HEX_COLOR.test(value));
}

export function resolveColor(
  style: MapStyleId,
  value: string | undefined,
  fallbackRole: StyleRole
): string {
  if (value === undefined) return MAP_STYLES[style][fallbackRole];
  if (isStyleRole(value)) return MAP_STYLES[style][value];
  return value;
}

export function lineRole(style: LineStyleId): StyleRole {
  return style === "river" ? "river" : "ink";
}

export function styleSwatches(style: MapStyleId): string[] {
  return [...new Set(STYLE_ROLES.map((role) => MAP_STYLES[style][role]))];
}

export function roleForColor(
  style: MapStyleId,
  color: string,
  preferred: StyleRole
): StyleRole | null {
  const wanted = color.toLowerCase();
  if (MAP_STYLES[style][preferred].toLowerCase() === wanted) return preferred;
  return STYLE_ROLES.find((role) => MAP_STYLES[style][role].toLowerCase() === wanted) ?? null;
}
