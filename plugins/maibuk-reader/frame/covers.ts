import { createArchive, FB2_MAX_BYTES, rangedFile } from "./archive";
import { comicPages } from "./comic";
import { createMeta, type FoliateDocumentLike, type PdfDocumentLike } from "./meta";
import { PDF_CHUNK_BYTES, RANGE_CHUNK_BYTES, type PdfJsModule } from "./pdf";
import type { FrameCoverJobMessage, FrameZipEntryData } from "./protocol";
import type { FrameZipEntry } from "./types";

export interface FrameCoverDeps {
  post(message: unknown): void;
  requestBytes(offset: number, length: number, documentId: string): Promise<Uint8Array>;
  requestZipList(documentId: string): Promise<{ entries: FrameZipEntry[] }>;
  requestZipEntry(name: string, documentId: string): Promise<FrameZipEntryData>;
  importFoliate(source: string): Promise<unknown>;
  importPdfjs(source: string): Promise<PdfJsModule>;
  mediaTypeFor(name: string): string;
}

export interface FrameCovers {
  run(job: FrameCoverJobMessage): Promise<void>;
  cancel(): void;
}

interface FoliateModule {
  EPUB: new (loader: unknown) => FoliateDocumentLike & { init(): Promise<unknown> };
  MOBI: new (options: {
    unzlib: unknown;
  }) => {
    open(file: unknown): Promise<FoliateDocumentLike>;
  };
  makeFB2(blob: Blob): Promise<FoliateDocumentLike>;
  unzlibSync: unknown;
}

interface Closable {
  destroy?(): unknown;
}

function close(target: Closable | null | undefined): void {
  try {
    void target?.destroy?.();
  } catch {}
}

export function createCovers(deps: FrameCoverDeps): FrameCovers {
  let generation = 0;
  let pdfjsModule: Promise<PdfJsModule> | null = null;
  let foliateModule: Promise<FoliateModule> | null = null;
  let release: (() => void) | null = null;

  function releaseJob(): void {
    const releasing = release;
    release = null;
    releasing?.();
  }

  function cancel(): void {
    generation += 1;
    releaseJob();
  }

  function metaFor(options: {
    format: string;
    pdf?: PdfDocumentLike;
    document?: FoliateDocumentLike;
    comicFiles?: string[];
    archive?: { bytes(name: string): Promise<Uint8Array> };
  }) {
    return createMeta({
      post: () => {},
      pdf: () => options.pdf ?? null,
      document: () => options.document ?? null,
      format: () => options.format,
      comicFiles: () => options.comicFiles ?? [],
      archive: options.archive ?? { bytes: () => Promise.reject(new Error("No archive")) },
      isPageMode: () => false,
      mediaTypeFor: deps.mediaTypeFor,
    });
  }

  async function pdfCover(job: FrameCoverJobMessage, isCurrent: () => boolean) {
    const { documentId, size } = job;
    if (!job.pdf || !job.pdfPort || size <= 0) return null;
    const port = job.pdfPort;
    pdfjsModule ??= deps.importPdfjs(job.pdf.displaySource);
    const pdfjs = await pdfjsModule.catch((error: unknown) => {
      pdfjsModule = null;
      throw error;
    });
    if (!isCurrent()) return null;
    port.start();
    const worker = new pdfjs.PDFWorker({ port });
    release = () => close(worker);
    const initial = await deps.requestBytes(0, Math.min(size, RANGE_CHUNK_BYTES), documentId);
    if (!isCurrent()) return null;
    const transport = new pdfjs.PDFDataRangeTransport(size, initial);
    transport.requestDataRange = (begin: number, end: number) => {
      void deps
        .requestBytes(begin, Math.min(end - begin, RANGE_CHUNK_BYTES), documentId)
        .then((bytes) => transport.onDataRange(begin, bytes))
        .catch(() => {});
    };
    const task = pdfjs.getDocument({
      range: transport,
      worker,
      isEvalSupported: false,
      disableAutoFetch: true,
      disableStream: true,
      rangeChunkSize: PDF_CHUNK_BYTES,
    });
    task.onPassword = () => close(task);
    release = () => {
      close(task);
      close(worker);
    };
    const pdf = await task.promise;
    if (!isCurrent()) return null;
    return metaFor({ format: "pdf", pdf }).cover();
  }

  async function documentCover(job: FrameCoverJobMessage, isCurrent: () => boolean) {
    const { documentId, format, size } = job;
    if (typeof job.foliate !== "string") return null;
    foliateModule ??= deps.importFoliate(job.foliate) as Promise<FoliateModule>;
    const foliate = await foliateModule.catch((error: unknown) => {
      foliateModule = null;
      throw error;
    });
    if (!isCurrent()) return null;
    const archive = createArchive({
      requestZipList: () => deps.requestZipList(documentId),
      requestZipEntry: (name) => deps.requestZipEntry(name, documentId),
    });
    let opened: (FoliateDocumentLike & Closable) | null = null;
    release = () => {
      close(opened);
      archive.revoke();
    };
    let comicFiles: string[] = [];
    if (format === "epub") {
      await archive.open();
      const book = new foliate.EPUB(archive.loader());
      opened = book;
      await book.init();
    } else if (format === "cbz") {
      await archive.open();
      comicFiles = comicPages(archive.entries());
      if (comicFiles.length === 0) return null;
      opened = { sections: comicFiles };
    } else if (format === "fb2") {
      if (size <= 0 || size > FB2_MAX_BYTES) return null;
      const bytes = await deps.requestBytes(0, size, documentId);
      opened = await foliate.makeFB2(new Blob([bytes as BlobPart], { type: "application/xml" }));
    } else if (format === "mobi" || format === "azw3") {
      const mobi = new foliate.MOBI({ unzlib: foliate.unzlibSync });
      opened = await mobi.open(
        rangedFile(size, (offset, length) => deps.requestBytes(offset, length, documentId))
      );
    } else {
      return null;
    }
    if (!isCurrent()) {
      close(opened);
      return null;
    }
    return metaFor({ format, document: opened, comicFiles, archive }).documentCover();
  }

  async function run(job: FrameCoverJobMessage): Promise<void> {
    cancel();
    const current = generation;
    const isCurrent = () => current === generation;
    let coverDataUrl: string | null = null;
    try {
      coverDataUrl =
        job.format === "pdf" ? await pdfCover(job, isCurrent) : await documentCover(job, isCurrent);
    } catch {
      coverDataUrl = null;
    }
    if (!isCurrent()) return;
    releaseJob();
    deps.post(
      coverDataUrl === null
        ? { kind: "cover", documentId: job.documentId }
        : { kind: "cover", documentId: job.documentId, coverDataUrl }
    );
  }

  return { run, cancel };
}
