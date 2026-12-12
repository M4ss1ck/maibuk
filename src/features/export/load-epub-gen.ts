import type { Content, Options } from "epub-gen-memory";

type BrowserEpubGen = (options: Options, content: Content) => Promise<Blob>;

export async function loadEpubGen(): Promise<BrowserEpubGen> {
  const mod = await import("epub-gen-memory");
  return mod.default as unknown as BrowserEpubGen;
}
