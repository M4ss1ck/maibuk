import { type ReaderClient, releaseGrant } from "./library";
import { FONTS_KEY, type ImportedFont, parseImportedFonts } from "./shelf";

export const FONT_EXTENSIONS = ["ttf", "otf", "woff2"] as const;

export const FONT_MAX_BYTES = 16 * 1024 * 1024;

export class FontImportError extends Error {
  readonly code = "font-unreadable" as const;
}

const SFNT_TAGS = new Set([0x00010000, 0x4f54544f, 0x74727565]);
const WOFF2_TAG = 0x774f4632;

export function familyFromFileName(fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/, "").replace(/[-_ ]?(Regular|Roman|Book)$/i, "");
  const spaced = stem
    .replace(/[-_]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .trim();
  return spaced || fileName;
}

export function familyFromFont(bytes: Uint8Array): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 12 || !SFNT_TAGS.has(view.getUint32(0))) return null;
  const tables = view.getUint16(4);
  let nameOffset = -1;
  for (let i = 0; i < tables; i += 1) {
    const at = 12 + i * 16;
    if (at + 16 > bytes.byteLength) return null;
    if (view.getUint32(at) === 0x6e616d65) nameOffset = view.getUint32(at + 8);
  }
  if (nameOffset < 0 || nameOffset + 6 > bytes.byteLength) return null;
  const count = view.getUint16(nameOffset + 2);
  const strings = nameOffset + view.getUint16(nameOffset + 4);
  const found = new Map<number, string>();
  for (let i = 0; i < count; i += 1) {
    const at = nameOffset + 6 + i * 12;
    if (at + 12 > bytes.byteLength) break;
    const platform = view.getUint16(at);
    const nameId = view.getUint16(at + 6);
    const length = view.getUint16(at + 8);
    const start = strings + view.getUint16(at + 10);
    if ((nameId !== 1 && nameId !== 16) || found.has(nameId)) continue;
    if (start + length > bytes.byteLength) continue;
    const raw = bytes.subarray(start, start + length);
    let text = "";
    if (platform === 0 || platform === 3) {
      for (let j = 0; j + 1 < raw.length; j += 2)
        text += String.fromCharCode((raw[j] << 8) | raw[j + 1]);
    } else if (platform === 1) {
      text = String.fromCharCode(...raw);
    }
    text = text.trim();
    if (text) found.set(nameId, text);
  }
  return found.get(16) ?? found.get(1) ?? null;
}

export function isFontFile(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  const tag = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0);
  return SFNT_TAGS.has(tag) || tag === WOFF2_TAG;
}

export interface FontStore {
  list(): Promise<ImportedFont[]>;
  importFont(): Promise<ImportedFont | null>;
  remove(id: string): Promise<ImportedFont[]>;
  read(id: string): Promise<ArrayBuffer>;
}

let fontSequence = 0;

function newFontId(): string {
  fontSequence += 1;
  return `${Date.now().toString(36)}-${fontSequence.toString(36)}`;
}

export function createFontStore(client: ReaderClient): FontStore {
  async function list(): Promise<ImportedFont[]> {
    try {
      return parseImportedFonts(await client.storage.get({ key: FONTS_KEY }));
    } catch {
      return [];
    }
  }

  async function readAll(grant: string, size: number): Promise<Uint8Array> {
    const out = new Uint8Array(size);
    let total = 0;
    while (total < size) {
      const chunk = new Uint8Array(
        await client.files.read({ grant, offset: total, length: Math.min(size - total, 1 << 20) })
      );
      if (chunk.byteLength === 0) break;
      out.set(chunk, total);
      total += chunk.byteLength;
    }
    return total === size ? out : out.subarray(0, total);
  }

  return {
    list,

    async importFont(): Promise<ImportedFont | null> {
      const picked = await client.files.pick({ extensions: [...FONT_EXTENSIONS] });
      if (picked === null) return null;
      let bytes: Uint8Array;
      try {
        if (picked.size > FONT_MAX_BYTES) throw new FontImportError(picked.name);
        bytes = await readAll(picked.grant, picked.size);
        if (!isFontFile(bytes)) throw new FontImportError(picked.name);
      } catch {
        await releaseGrant(client, picked.grant);
        throw new FontImportError(`Reader cannot read ${picked.name}`);
      }
      const font: ImportedFont = {
        id: newFontId(),
        name: familyFromFont(bytes) ?? familyFromFileName(picked.name),
        fileName: picked.name,
        size: picked.size,
        grant: picked.grant,
      };
      await client.storage.set({ key: FONTS_KEY, value: [...(await list()), font] });
      return font;
    },

    async remove(id): Promise<ImportedFont[]> {
      const fonts = await list();
      const gone = fonts.find((font) => font.id === id);
      if (!gone) return fonts;
      const kept = fonts.filter((font) => font.id !== id);
      await client.storage.set({ key: FONTS_KEY, value: kept });
      await releaseGrant(client, gone.grant);
      return kept;
    },

    async read(id): Promise<ArrayBuffer> {
      const font = (await list()).find((item) => item.id === id);
      if (!font) throw new Error(`No imported font ${id}`);
      const bytes = await readAll(font.grant, font.size);
      if (bytes.byteLength !== font.size || !isFontFile(bytes)) throw new Error("font-missing");
      return bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer;
    },
  };
}
