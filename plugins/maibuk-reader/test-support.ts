import { readFileSync } from "node:fs";
import { join } from "node:path";
import type userEvent from "@testing-library/user-event";
import { unzipSync, zipSync } from "fflate";
import { act } from "preact/test-utils";
import type { PluginManifest } from "@/features/plugins/types";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";
import type { ReaderClient } from "./library";
import type { DocumentFormat, ShelfEntry } from "./shelf";

export type User = ReturnType<typeof userEvent.setup>;

export async function tabTo(user: User, element: HTMLElement, max = 40): Promise<void> {
  for (let i = 0; i < max && document.activeElement !== element; i++) await user.tab();
}

export function readerManifest(): PluginManifest {
  const result = parsePluginManifest(
    readFileSync(join(import.meta.dirname, "manifest.json"), "utf8"),
    {
      builtIn: true,
    }
  );
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.manifest;
}

export function readerStorage(): Map<string, unknown> {
  return new Map();
}

export function clientReleasing(
  release: (input: { grant: string }) => Promise<null>
): Pick<ReaderClient, "files"> {
  return { files: { release } } as unknown as Pick<ReaderClient, "files">;
}

const encoder = new TextEncoder();

export type PreactOptions = typeof import("preact").options;

export function actOnFrame(options: PreactOptions | null, callback: () => void): void {
  if (!options) throw new Error("actOnFrame needs the Frame's Preact options");
  const requestAnimationFrame = options.requestAnimationFrame;
  const debounceRendering = options.debounceRendering;
  const flushes: (() => void)[] = [];
  let drain: (() => void) | null = null;
  const rerender = () => {
    const pending = drain;
    drain = null;
    pending?.();
  };
  options.requestAnimationFrame = (flush) => flushes.push(flush);
  options.debounceRendering = (render) => {
    drain = render;
  };
  try {
    act(callback);
    rerender();
    while (flushes.length > 0) {
      for (const flush of flushes.splice(0)) flush();
      rerender();
    }
  } finally {
    options.requestAnimationFrame = requestAnimationFrame;
    options.debounceRendering = debounceRendering;
  }
}

export async function inflateRaw(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  const inflated = source.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(inflated).arrayBuffer());
}

export function deflatedArchive(bytes: Uint8Array): Uint8Array {
  const entries = unzipSync(bytes);
  const out: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  for (const [name, data] of Object.entries(entries)) {
    out[name] = [data, { level: name === "mimetype" ? 0 : 6 }];
  }
  return zipSync(out);
}

export function pdfBytes(text = "Reader test"): Uint8Array {
  return encoder.encode(`%PDF-1.7\n${text}\n%%EOF\n`);
}

export function epubBytes(text = "Reader test"): Uint8Array {
  return encoder.encode(`PK\x03\x04${text}`);
}

export function shelfEntry(
  overrides: Partial<ShelfEntry> & Pick<ShelfEntry, "id" | "grant">
): ShelfEntry {
  return {
    fingerprint: `${overrides.id}:fingerprint`,
    title: "Dune",
    author: "",
    format: "pdf" as DocumentFormat,
    lastReadAt: 1_000,
    addedAt: overrides.lastReadAt ?? 1_000,
    progress: null,
    state: "ok",
    ...overrides,
  };
}

export function metaEpub(title: string, author: string, text = "Reader test"): Uint8Array {
  const xml = (value: string) => encoder.encode(value);
  return zipSync({
    mimetype: [xml("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": xml(
      '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
    ),
    "OEBPS/content.opf": xml(
      `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator></metadata><manifest><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>`
    ),
    "OEBPS/c.xhtml": xml(
      `<html xmlns="http://www.w3.org/1999/xhtml"><body><p>${text}</p></body></html>`
    ),
  });
}

export function fontBytes(family: string): Uint8Array {
  const text = new Uint8Array(family.length * 2);
  for (let i = 0; i < family.length; i += 1) {
    text[i * 2] = family.charCodeAt(i) >> 8;
    text[i * 2 + 1] = family.charCodeAt(i) & 0xff;
  }
  const nameOffset = 12 + 16;
  const nameTable = 6 + 12;
  const out = new Uint8Array(nameOffset + nameTable + text.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 1);
  view.setUint32(12, 0x6e616d65);
  view.setUint32(20, nameOffset);
  view.setUint32(24, nameTable + text.length);
  view.setUint16(nameOffset + 2, 1);
  view.setUint16(nameOffset + 4, nameTable);
  view.setUint16(nameOffset + 6, 3);
  view.setUint16(nameOffset + 8, 1);
  view.setUint16(nameOffset + 10, 0x409);
  view.setUint16(nameOffset + 12, 1);
  view.setUint16(nameOffset + 14, text.length);
  out.set(text, nameOffset + nameTable);
  return out;
}
