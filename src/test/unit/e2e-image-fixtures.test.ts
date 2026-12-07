// The E2E image fixtures are written from base64 at global setup. Chromium
// decodes a PNG with a bad chunk CRC, WebKit refuses it, so a corrupt fixture
// only showed up as a WebKit-only "Couldn't insert this image" (#1113). Every
// chunk is checked here, where CI runs.

import { crc32, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
// The @/ alias maps to src/, so e2e/ is out of reach; a relative path it is.
import { DOT_PNG_BASE64, WIDE_PNG_BASE64 } from "../../../e2e/support/fixtures/images";

interface Chunk {
  type: string;
  data: Buffer;
  crcOk: boolean;
}

function pngChunks(png: Buffer): Chunk[] {
  const chunks: Chunk[] = [];
  let at = 8;
  while (at < png.length) {
    const length = png.readUInt32BE(at);
    const typeAndData = png.subarray(at + 4, at + 8 + length);
    const stored = png.readUInt32BE(at + 8 + length);
    chunks.push({
      type: typeAndData.subarray(0, 4).toString("latin1"),
      data: typeAndData.subarray(4),
      crcOk: crc32(typeAndData) === stored,
    });
    at += 12 + length;
  }
  return chunks;
}

describe("E2E image fixtures", () => {
  it("dot.png is a well-formed 8x8 PNG every engine decodes", () => {
    const png = Buffer.from(DOT_PNG_BASE64, "base64");
    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    );
    const chunks = pngChunks(png);
    expect(chunks.map((chunk) => chunk.type)).toEqual(["IHDR", "IDAT", "IEND"]);
    expect(chunks.every((chunk) => chunk.crcOk)).toBe(true);
    const [header, data] = chunks;
    expect(header.data.readUInt32BE(0)).toBe(8);
    expect(header.data.readUInt32BE(4)).toBe(8);
    // Colour type 2 (RGB, 3 bytes) at bit depth 8: each row is a filter byte plus 8 pixels.
    expect(header.data[9]).toBe(2);
    expect(inflateSync(data.data)).toHaveLength(8 * (1 + 8 * 3));
  });

  it("wide.png is a well-formed 400x250 PNG every engine decodes", () => {
    const png = Buffer.from(WIDE_PNG_BASE64, "base64");
    const chunks = pngChunks(png);
    expect(chunks.map((chunk) => chunk.type)).toEqual(["IHDR", "IDAT", "IEND"]);
    expect(chunks.every((chunk) => chunk.crcOk)).toBe(true);
    const [header, data] = chunks;
    expect(header.data.readUInt32BE(0)).toBe(400);
    expect(header.data.readUInt32BE(4)).toBe(250);
    expect(header.data[9]).toBe(2);
    expect(inflateSync(data.data)).toHaveLength(250 * (1 + 400 * 3));
  });
});
