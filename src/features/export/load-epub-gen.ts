import type { Content, Options } from "epub-gen-memory";

type BrowserEpubGen = (options: Options, content: Content) => Promise<Blob>;

export async function loadEpubGen(): Promise<BrowserEpubGen> {
  const { EPub } = await import("epub-gen-memory");
  return async (options, content) =>
    (await new EPub(options, content).genEpub()) as unknown as Blob;
}
