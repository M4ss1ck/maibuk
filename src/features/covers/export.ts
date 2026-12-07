/** Convert a pixel measurement at `dpi` into PDF points (1pt = 1/72 inch). */
export function pxToPoints(px: number, dpi: number): number {
  return dpi > 0 ? (px / dpi) * 72 : px;
}

/** Decode a base64 data URL into raw bytes. */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] ?? "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
