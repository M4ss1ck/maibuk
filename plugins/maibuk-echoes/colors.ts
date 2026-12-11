export const ECHO_PALETTE_IDS = ["okabe-ito", "vivid", "soft"] as const;

export type EchoPaletteId = (typeof ECHO_PALETTE_IDS)[number];

export const DEFAULT_ECHO_PALETTE: EchoPaletteId = "okabe-ito";

export const ECHO_PALETTES: Readonly<Record<EchoPaletteId, readonly string[]>> = {
  "okabe-ito": [
    "#aa4b18",
    "#a929ff",
    "#2d764a",
    "#b98546",
    "#0096a2",
    "#ff4f14",
    "#b42dad",
    "#737373",
  ],
  vivid: ["#3d51ff", "#ff470a", "#ea5c63", "#0072a3", "#0aa411", "#c969d3", "#d36993", "#9e552e"],
  soft: ["#6360c3", "#54979c", "#5d6e35", "#759749", "#7a5e8d", "#c37974", "#a37ece", "#8a5c6a"],
};

export function parseEchoPalette(value: unknown): EchoPaletteId {
  return typeof value === "string" && (ECHO_PALETTE_IDS as readonly string[]).includes(value)
    ? (value as EchoPaletteId)
    : DEFAULT_ECHO_PALETTE;
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function fnv1a(text: string): number {
  const bytes = new TextEncoder().encode(text);
  let hash = FNV_OFFSET;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash >>> 0;
}

export function echoColor(matchKey: string, palette: EchoPaletteId = DEFAULT_ECHO_PALETTE): string {
  const colors = ECHO_PALETTES[palette];
  return colors[fnv1a(matchKey) % colors.length];
}
