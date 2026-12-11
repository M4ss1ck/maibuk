import type { ShelfService } from "./library";
import type { FrameCoverJobMessage } from "./frame-protocol";
import { foliateSource, pdfDisplaySource, type PdfCore, startPdfCore } from "./loaders";
import { type ShelfEntry, sizeFromFingerprint, updateEntry } from "./shelf";
import type { ZipArchive } from "./zip";

export const COVER_JOB_TIMEOUT_MS = 30_000;

const COVER_MAX_BYTES = 50 * 1024;

export function isCoverDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith("data:image/jpeg;base64,") &&
    value.length <= COVER_MAX_BYTES
  );
}

export interface ArchiveSlot {
  archive: ZipArchive | null;
  opening: Promise<ZipArchive> | null;
}

export interface DocumentSource {
  grant: string;
  size: number;
  archive: ArchiveSlot;
}

interface CoverJob extends DocumentSource {
  documentId: string;
  core: PdfCore | null;
  port: MessagePort | null;
  timer: ReturnType<typeof setTimeout>;
}

export interface CoverJobsDeps {
  library: ShelfService;
  post(message: FrameCoverJobMessage, transfer?: Transferable[]): void;
  canStart(): boolean;
  onFinished(shelf: readonly ShelfEntry[] | null): void | Promise<void>;
  timeoutMs?: number;
}

export interface CoverJobs {
  start(shelf: readonly ShelfEntry[]): void;
  finish(documentId: string, coverDataUrl: unknown): Promise<void>;
  cancel(): void;
  end(): void;
  sourceFor(documentId: string): DocumentSource | null;
}

export function createCoverJobs(deps: CoverJobsDeps): CoverJobs {
  const { library } = deps;
  const timeoutMs = deps.timeoutMs ?? COVER_JOB_TIMEOUT_MS;
  let job: CoverJob | null = null;
  const asked = new Set<string>();

  function end(): CoverJob | null {
    const ended = job;
    if (ended === null) return null;
    job = null;
    clearTimeout(ended.timer);
    ended.core?.dispose();
    try {
      ended.port?.close();
    } catch {}
    return ended;
  }

  async function finish(documentId: string, coverDataUrl: unknown): Promise<void> {
    if (job?.documentId !== documentId) return;
    end();
    let shelf: readonly ShelfEntry[] | null = null;
    try {
      shelf = await library.updateShelf((current) =>
        updateEntry(current, documentId, (candidate) => {
          if (candidate.coverPending !== true) return null;
          const updated: ShelfEntry = { ...candidate };
          delete updated.coverPending;
          if (isCoverDataUrl(coverDataUrl) && updated.coverDataUrl === undefined) {
            updated.coverDataUrl = coverDataUrl;
          }
          return updated;
        })
      );
    } catch {}
    await deps.onFinished(shelf);
  }

  function start(shelf: readonly ShelfEntry[]): void {
    if (job !== null || !deps.canStart()) return;
    const next = shelf.find(
      (candidate) =>
        candidate.coverPending === true &&
        candidate.state === "ok" &&
        candidate.coverDataUrl === undefined &&
        !asked.has(candidate.id)
    );
    if (next === undefined) return;
    asked.add(next.id);
    const size = sizeFromFingerprint(next.fingerprint);
    const started: CoverJob = {
      documentId: next.id,
      grant: next.grant,
      size,
      archive: { archive: null, opening: null },
      core: null,
      port: null,
      timer: setTimeout(() => {
        if (job === started) void finish(started.documentId, undefined);
      }, timeoutMs),
    };
    job = started;
    const message: FrameCoverJobMessage = {
      kind: "cover-job",
      documentId: next.id,
      format: next.format,
      size,
    };
    if (next.format === "pdf") {
      started.core = startPdfCore();
      const channel = new MessageChannel();
      started.port = channel.port2;
      started.core.worker.postMessage({ kind: "maibuk:pdf-port", port: channel.port1 }, [
        channel.port1,
      ]);
      message.pdf = { displaySource: pdfDisplaySource(), css: "" };
      message.pdfPort = channel.port2;
      deps.post(message, [channel.port2]);
      return;
    }
    message.foliate = foliateSource();
    deps.post(message);
  }

  return {
    start,
    finish,
    cancel() {
      const ended = end();
      if (ended !== null) asked.delete(ended.documentId);
    },
    end() {
      end();
    },
    sourceFor(documentId) {
      return job?.documentId === documentId ? job : null;
    },
  };
}
