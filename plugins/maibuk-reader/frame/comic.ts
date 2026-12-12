import { DocumentError, IMAGE_EXTENSIONS } from "./archive";
import type { FrameZoom, FrameZipEntry } from "./types";

export interface ComicDocument {
  metadata: { title: string };
  sections: Array<{ id: string }>;
  toc: Array<{ label: string; href: string }>;
  resolveHref(href: string): { index: number };
  rendition: { layout: "pre-paginated" };
  destroy(): void;
}

interface ComicContainer {
  textContent: string | null;
  hidden: boolean;
  readonly clientWidth: number;
  readonly clientHeight: number;
  style: { width: string; height: string };
  append(node: Node): void;
}

export interface FrameComicDeps {
  archive: {
    entries(): FrameZipEntry[];
    bytes(name: string): Promise<Uint8Array>;
  };
  mediaTypeFor(name: string): string;
  title(): string;
  documentOpen(): boolean;
  destroyed(): boolean;
  generation(): number;
  beginGeneration(): number;
  pageIndex(): number;
  zoom(): FrameZoom;
  stage(): ComicContainer;
  viewer(): ComicContainer;
  setScale(scale: number): void;
  updateIndicator(): void;
  schedulePosition(): void;
  showZoom(scale: number): void;
  fail(error: unknown): void;
  reportPrefetchFailure?(error: unknown, index: number): void;
  maxCachedPages: number;
}

export const MAX_PREFETCH_FAILURE_REPORTS = 3;

export interface FrameComic {
  load(): ComicDocument;
  files(): string[];
  render(): Promise<void>;
  clearCache(): void;
  reset(): void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function comicPages(entries: readonly FrameZipEntry[]): string[] {
  const collator = new Intl.Collator(undefined, { numeric: true });
  return entries
    .map((item) => item.name)
    .filter((name) => IMAGE_EXTENSIONS.some((extension) => name.toLowerCase().endsWith(extension)))
    .sort(collator.compare);
}

export function createComic(deps: FrameComicDeps): FrameComic {
  const comicCache: Map<number, string> = new Map();
  let comicFiles: string[] = [];
  let prefetchFailureReports = 0;

  function load(): ComicDocument {
    comicFiles = comicPages(deps.archive.entries());
    if (comicFiles.length === 0) throw new DocumentError("corrupt", "This archive has no images");
    return {
      metadata: { title: deps.title() },
      sections: comicFiles.map((name) => ({ id: name })),
      toc: comicFiles.map((name) => ({ label: name, href: name })),

      resolveHref: (href: string) => ({ index: comicFiles.indexOf(href) }),
      rendition: { layout: "pre-paginated" },
      destroy() {},
    };
  }

  function files(): string[] {
    return comicFiles;
  }

  async function comicUrl(index: number): Promise<string | null> {
    const cached = comicCache.get(index);
    if (cached) return cached;
    const name = comicFiles[index];
    if (!name) return null;
    const bytes = await deps.archive.bytes(name);
    const url = URL.createObjectURL(
      new Blob([bytes as BlobPart], { type: deps.mediaTypeFor(name) })
    );
    comicCache.set(index, url);
    return url;
  }

  async function render(): Promise<void> {
    if (!deps.documentOpen()) return;
    const generation = deps.beginGeneration();
    const index = deps.pageIndex();
    let url = null;
    try {
      url = await comicUrl(index);
    } catch (error) {
      if (!deps.destroyed() && generation === deps.generation()) deps.fail(error);
      return;
    }
    if (
      deps.destroyed() ||
      generation !== deps.generation() ||
      index !== deps.pageIndex() ||
      url === null
    )
      return;

    const viewer = deps.viewer();
    const stage = deps.stage();
    const zoomSetting = deps.zoom();
    const image = document.createElement("img");
    image.className = "reader-comic-page";
    image.src = url;
    image.alt = comicFiles[index] || "";
    const width = viewer.clientWidth > 32 ? viewer.clientWidth - 32 : 800;
    let scale = 1;
    if (typeof zoomSetting === "number") {
      image.style.width = `${Math.round(width * clamp(zoomSetting, 0.5, 4))}px`;
      image.style.height = "auto";
      scale = clamp(zoomSetting, 0.5, 4);
    } else if (zoomSetting === "page") {
      image.style.maxWidth = "100%";
      image.style.maxHeight = `${viewer.clientHeight > 32 ? viewer.clientHeight - 32 : 600}px`;
      image.style.width = "auto";
    } else {
      image.style.width = `${width}px`;
      image.style.height = "auto";
    }
    deps.setScale(scale);

    stage.textContent = "";
    stage.style.width = typeof zoomSetting === "number" ? image.style.width : "auto";
    stage.style.height = "auto";
    stage.hidden = false;
    stage.append(image);
    deps.updateIndicator();
    deps.schedulePosition();
    deps.showZoom(scale);
    prefetch();
    trim();
  }

  function prefetch() {
    const pageIndex = deps.pageIndex();
    const generation = deps.generation();
    for (const offset of [1, -1]) {
      const index = pageIndex + offset;
      if (index < 0 || index >= comicFiles.length || comicCache.has(index)) continue;
      void comicUrl(index).catch((error: unknown) => {
        if (deps.destroyed() || generation !== deps.generation()) return;
        if (!deps.reportPrefetchFailure) return;
        if (prefetchFailureReports >= MAX_PREFETCH_FAILURE_REPORTS) return;
        prefetchFailureReports += 1;
        deps.reportPrefetchFailure(error, index);
      });
    }
  }

  function trim() {
    const pageIndex = deps.pageIndex();
    for (const [index, url] of comicCache) {
      if (comicCache.size <= deps.maxCachedPages) break;
      if (Math.abs(index - pageIndex) <= 1) continue;
      comicCache.delete(index);
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
  }

  function clearCache() {
    for (const url of comicCache.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
    comicCache.clear();
  }

  function reset() {
    comicFiles = [];
    prefetchFailureReports = 0;
  }

  return { load, files, render, clearCache, reset };
}
