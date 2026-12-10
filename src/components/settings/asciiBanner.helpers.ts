export const CHARSET = "0123456789@#$%&*<>/\\|=+-MAIBUK".split("");

export interface Grid {
  rows: number;
  cols: number;
  cells: string[][];
}

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export const FALLBACK_RGB: Rgb = { r: 244, g: 172, b: 28 };

export function hexToRgb(hex: string): Rgb {
  const value = hex.trim().replace(/^#/, "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return FALLBACK_RGB;
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  };
}

export function parseArt(art: string): Grid {
  const lines = art.replace(/\r\n/g, "\n").split("\n");
  while (lines.length && lines[0].trim() === "") lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  const cols = lines.reduce((max, line) => Math.max(max, line.length), 0);
  const cells = lines.map((line) => line.padEnd(cols, " ").split(""));
  return { rows: cells.length, cols, cells };
}

export function cellIntensity(distance: number, radius: number): number {
  if (distance >= radius) return 0;
  const t = 1 - distance / radius;
  return t * t;
}

export function randomGlyph(): string {
  return CHARSET[(Math.random() * CHARSET.length) | 0];
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function quietness(
  rects: readonly Rect[],
  x: number,
  y: number,
  pad: number,
  feather: number
): number {
  let quiet = 0;
  for (const rect of rects) {
    const dx = Math.max(rect.left - x, 0, x - rect.right);
    const dy = Math.max(rect.top - y, 0, y - rect.bottom);
    const distance = Math.max(0, Math.hypot(dx, dy) - pad);
    quiet = Math.max(quiet, 1 - Math.min(1, distance / feather));
  }
  return quiet;
}
