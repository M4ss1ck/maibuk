import { inflateSync } from "fflate";

export type ZipErrorCode = "corrupt" | "drm" | "missing";

export class ZipError extends Error {
  constructor(
    readonly code: ZipErrorCode,
    message: string
  ) {
    super(message);
    this.name = "ZipError";
  }
}

export interface ZipEntry {
  name: string;
  size: number;
  compressedSize: number;
  method: number;
  offset: number;
  flags: number;
}

export interface StoredEntry {
  bytes: Uint8Array;
  deflated: boolean;
}

export type RangedRead = (offset: number, length: number) => Promise<Uint8Array>;

export interface ZipArchive {
  entries: ZipEntry[];
  stored(name: string): Promise<StoredEntry>;
  read(name: string): Promise<Uint8Array>;
  readText(name: string): Promise<string | null>;
}

const LOCAL_HEADER_SIZE = 30;
const CENTRAL_HEADER_SIZE = 46;
const EOCD_SIZE = 22;
const EOCD_WINDOW = EOCD_SIZE + 0xffff;
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const ZIP64_MARKER = 0xffffffff;

const UTF8 = new TextDecoder("utf-8");

function slice(bytes: Uint8Array, offset: number, length: number): Uint8Array {
  return bytes.subarray(offset, offset + length);
}

function u16(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] as number) | ((bytes[offset + 1] as number) << 8);
}

function u32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] as number) |
      ((bytes[offset + 1] as number) << 8) |
      ((bytes[offset + 2] as number) << 16) |
      ((bytes[offset + 3] as number) << 24)) >>>
    0
  );
}

function findEocd(tail: Uint8Array): number {
  for (let offset = tail.length - EOCD_SIZE; offset >= 0; offset -= 1) {
    if (u32(tail, offset) === EOCD_SIGNATURE) return offset;
  }
  return -1;
}

const FONT_PATTERN = /\.(?:ttf|otf|woff2?|ttc)$/i;

export function protectsContent(encryptionXml: string): boolean {
  if (!/<(?:\w+:)?EncryptedData\b/i.test(encryptionXml)) return false;
  const uris: string[] = [];
  const pattern = /<(?:\w+:)?CipherReference\b[^>]*\bURI\s*=\s*["']([^"']+)["']/gi;
  let match = pattern.exec(encryptionXml);
  while (match !== null) {
    uris.push(match[1]);
    match = pattern.exec(encryptionXml);
  }
  if (uris.length === 0) return true;
  return uris.some((uri) => !FONT_PATTERN.test(decodeURI(uri)));
}

export async function openZip(read: RangedRead, size: number): Promise<ZipArchive> {
  if (size < EOCD_SIZE) throw new ZipError("corrupt", "This archive is too small to be a zip");
  const window = Math.min(size, EOCD_WINDOW);
  const tail = await read(size - window, window);
  const eocd = findEocd(tail);
  if (eocd === -1) throw new ZipError("corrupt", "This archive has no zip directory");

  const count = u16(tail, eocd + 10);
  const directorySize = u32(tail, eocd + 12);
  const directoryOffset = u32(tail, eocd + 16);
  if (
    count === 0xffff ||
    directorySize === ZIP64_MARKER ||
    directoryOffset === ZIP64_MARKER ||
    directoryOffset + directorySize > size
  ) {
    throw new ZipError("corrupt", "This archive uses a zip layout Reader cannot read");
  }

  const directory = await read(directoryOffset, directorySize);
  const entries: ZipEntry[] = [];
  let cursor = 0;
  for (let index = 0; index < count; index += 1) {
    if (cursor + CENTRAL_HEADER_SIZE > directory.length) {
      throw new ZipError("corrupt", "This archive's directory is truncated");
    }
    if (u32(directory, cursor) !== CENTRAL_SIGNATURE) {
      throw new ZipError("corrupt", "This archive's directory is malformed");
    }
    const flags = u16(directory, cursor + 8);
    const method = u16(directory, cursor + 10);
    const compressedSize = u32(directory, cursor + 20);
    const uncompressedSize = u32(directory, cursor + 24);
    const nameLength = u16(directory, cursor + 28);
    const extraLength = u16(directory, cursor + 30);
    const commentLength = u16(directory, cursor + 32);
    const localOffset = u32(directory, cursor + 42);
    const nameStart = cursor + CENTRAL_HEADER_SIZE;
    if (nameStart + nameLength > directory.length) {
      throw new ZipError("corrupt", "This archive's directory names are truncated");
    }
    const name = UTF8.decode(slice(directory, nameStart, nameLength));
    cursor = nameStart + nameLength + extraLength + commentLength;
    if (name.endsWith("/")) continue;
    if (flags & 0x1) throw new ZipError("corrupt", "This archive is password-protected");
    if (method !== 0 && method !== 8) {
      throw new ZipError("corrupt", `This archive uses an unsupported compression method`);
    }
    entries.push({
      name,
      size: uncompressedSize,
      compressedSize,
      method,
      offset: localOffset,
      flags,
    });
  }

  const archive: ZipArchive = {
    entries,
    async stored(name: string): Promise<StoredEntry> {
      const entry = entries.find((candidate) => candidate.name === name);
      if (entry === undefined) throw new ZipError("missing", `This archive has no ${name}`);
      const header = await read(entry.offset, LOCAL_HEADER_SIZE);
      if (header.length < LOCAL_HEADER_SIZE || u32(header, 0) !== LOCAL_SIGNATURE) {
        throw new ZipError("corrupt", `This archive's entry ${name} is malformed`);
      }
      const dataStart = entry.offset + LOCAL_HEADER_SIZE + u16(header, 26) + u16(header, 28);
      const bytes = await read(dataStart, entry.compressedSize);
      if (bytes.length < entry.compressedSize) {
        throw new ZipError("corrupt", `This archive's entry ${name} is truncated`);
      }
      return { bytes, deflated: entry.method === 8 };
    },
    async read(name: string): Promise<Uint8Array> {
      const { bytes, deflated } = await archive.stored(name);
      if (!deflated) return bytes;
      try {
        return inflateSync(bytes);
      } catch {
        throw new ZipError("corrupt", `This archive's entry ${name} will not inflate`);
      }
    },
    async readText(name: string): Promise<string | null> {
      const entry = entries.find((candidate) => candidate.name === name);
      if (entry === undefined) return null;
      return UTF8.decode(await archive.read(name));
    },
  };

  const encryption = entries.find((entry) => entry.name === "META-INF/encryption.xml");
  if (
    encryption !== undefined &&
    protectsContent(UTF8.decode(await archive.read(encryption.name)))
  ) {
    throw new ZipError("drm", "This Document is protected by DRM");
  }
  return archive;
}
