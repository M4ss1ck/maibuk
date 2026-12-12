import { errorCode, type FrameZipEntryData } from "./protocol";
import type { FrameZipEntry } from "./types";

export const IMAGE_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".bmp",
  ".webp",
  ".svg",
  ".jxl",
  ".avif",
];

export const FB2_MAX_BYTES = 20 * 1024 * 1024;

export class DocumentError extends Error {
  declare code: "drm" | "corrupt" | "too-large";
  constructor(code: "drm" | "corrupt" | "too-large", message: string) {
    super(message);
    this.name = "DocumentError";
    this.code = code;
  }
}

const UTF8 = new TextDecoder("utf-8");

interface ArchiveSanitizer {
  mediaTypeFor(name: string): string;
}

const sanitizer = (globalThis as { ReaderSanitizer?: ArchiveSanitizer }).ReaderSanitizer;

export interface ArchiveLoader {
  loadText: (name: string) => Promise<string | null>;
  loadBlob: (name: string) => Promise<Blob>;
  getSize: (name: string) => number;
}

export interface FrameArchiveDeps {
  requestZipList(): Promise<{ entries: FrameZipEntry[] }>;
  requestZipEntry(name: string): Promise<FrameZipEntryData>;
}

export interface FrameArchive {
  open(): Promise<void>;
  entries(): FrameZipEntry[];
  bytes(name: string): Promise<Uint8Array>;
  text(name: string): Promise<string | null>;
  size(name: string): number;
  loader(): ArchiveLoader;
  newObjectUrl(blob: Blob): string;
  assetUrl(path: string, type: string): Promise<string | null>;
  revoke(): void;
  reset(): void;
}

async function inflateEntry(bytes: Uint8Array, name: string): Promise<Uint8Array> {
  try {
    const source = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    const inflated = source.pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(inflated).arrayBuffer());
  } catch {
    throw new DocumentError("corrupt", `The archive's entry ${name} will not inflate`);
  }
}

export function rangedFile(
  size: number,
  requestBytes: (offset: number, length: number) => Promise<Uint8Array>
) {
  return {
    name: "document.mobi",
    size,
    slice(start: number, end?: number) {
      const from = Math.max(0, Math.floor(start));
      const to = Math.min(size, end === undefined ? size : Math.floor(end));
      return {
        async arrayBuffer() {
          const bytes = await requestBytes(from, Math.max(0, to - from));
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        },
      };
    },
  };
}

export function createArchive(deps: FrameArchiveDeps): FrameArchive {
  let zipEntries: FrameZipEntry[] = [];
  const zipByName: Map<string, FrameZipEntry> = new Map();
  const objectUrls: Set<string> = new Set();

  async function open(): Promise<void> {
    if (zipEntries.length > 0) return;
    const response = await deps.requestZipList();
    const list = response && Array.isArray(response.entries) ? response.entries : [];
    zipEntries = list;
    zipByName.clear();
    for (const item of zipEntries) zipByName.set(item.name, item);
  }

  function entries(): FrameZipEntry[] {
    return zipEntries;
  }

  async function bytes(name: string): Promise<Uint8Array> {
    const data = await deps.requestZipEntry(name);
    if (!(data && data.buffer)) throw new DocumentError("corrupt", `The archive has no ${name}`);
    const raw = new Uint8Array(data.buffer);
    return data.deflated ? inflateEntry(raw, name) : raw;
  }

  async function text(name: string): Promise<string | null> {
    try {
      return UTF8.decode(await bytes(name));
    } catch (error) {
      if (errorCode(error) === "missing") return null;
      throw error;
    }
  }

  function size(name: string): number {
    const item = zipByName.get(name);
    return item ? item.size : 0;
  }

  function loader(): ArchiveLoader {
    return {
      loadText: text,

      loadBlob: async (name: string) =>
        new Blob([(await bytes(name)) as BlobPart], {
          type: sanitizer!.mediaTypeFor(name),
        }),
      getSize: size,
    };
  }

  function newObjectUrl(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    objectUrls.add(url);
    return url;
  }

  async function assetUrl(path: string, type: string): Promise<string | null> {
    if (!path) return null;
    try {
      const data = await bytes(path);
      return newObjectUrl(new Blob([data as BlobPart], { type }));
    } catch {
      return null;
    }
  }

  function revoke(): void {
    let hasFailure = false;
    let failure: unknown;
    for (const url of objectUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch (error) {
        if (!hasFailure) {
          hasFailure = true;
          failure = error;
        }
      }
    }
    objectUrls.clear();
    if (hasFailure) throw failure;
  }

  function reset(): void {
    zipEntries = [];
    zipByName.clear();
  }

  return {
    open,
    entries,
    bytes,
    text,
    size,
    loader,
    newObjectUrl,
    assetUrl,
    revoke,
    reset,
  };
}
