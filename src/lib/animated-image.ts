function hasChunk(bytes: Uint8Array, name: string, from: number, to: number): boolean {
  const codes = [...name].map((char) => char.charCodeAt(0));
  const end = Math.min(to, bytes.length) - codes.length;
  for (let at = from; at <= end; at += 1) {
    if (codes.every((code, index) => bytes[at + index] === code)) return true;
  }
  return false;
}

function skipBlocks(bytes: Uint8Array, start: number): number {
  let at = start;
  while (at < bytes.length && bytes[at] !== 0) at += bytes[at] + 1;
  return at + 1;
}

function gifHasTwoFrames(bytes: Uint8Array): boolean {
  let at = 13;
  if (bytes[10] & 0x80) at += 3 * 2 ** ((bytes[10] & 7) + 1);
  let frames = 0;
  while (at < bytes.length) {
    if (bytes[at] === 0x21) {
      at = skipBlocks(bytes, at + 2);
    } else if (bytes[at] === 0x2c) {
      frames += 1;
      if (frames === 2) return true;
      const packed = bytes[at + 9];
      const table = packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0;
      at = skipBlocks(bytes, at + 11 + table);
    } else {
      return false;
    }
  }
  return false;
}

const HEADER_BYTES = 4096;

export function isAnimatedImage(bytes: Uint8Array): boolean {
  if (hasChunk(bytes, "GIF8", 0, 4)) return gifHasTwoFrames(bytes);
  if (hasChunk(bytes, "RIFF", 0, 4)) return hasChunk(bytes, "ANIM", 12, HEADER_BYTES);
  if (hasChunk(bytes, "PNG", 1, 4)) return hasChunk(bytes, "acTL", 8, HEADER_BYTES);
  return false;
}
