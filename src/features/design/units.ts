export function pxToPoints(px: number, dpi: number): number {
  return dpi > 0 ? (px / dpi) * 72 : px;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] ?? "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const type = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? "application/octet-stream";
  return new Blob([dataUrlToBytes(dataUrl) as Uint8Array<ArrayBuffer>], { type });
}

export const COMPACT_SCREEN = "(max-width: 767px), (max-height: 500px)";
