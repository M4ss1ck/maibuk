/**
 * The Shelf's cover jobs (#948), the Worker side of `frame/covers.ts`: the
 * Shelf Frame draws one imported Document's own cover at a time with the
 * engine it opens Documents with, and this end answers that job's reads from
 * the Document's File Grant, files the answer, and skips a job the Frame never
 * answers. The session keeps the wiring: when a job may start, the Frame port,
 * and the redraw after each answer.
 */

import type { ShelfService } from "./library";
import type { FrameCoverJobMessage } from "./frame-protocol";
import { foliateSource, pdfDisplaySource, type PdfCore, startPdfCore } from "./loaders";
import { type ShelfEntry, sizeFromFingerprint, updateEntry } from "./shelf";
import type { ZipArchive } from "./zip";

/** How long the Shelf Frame may take over one Document's cover before it is skipped (#948). */
export const COVER_JOB_TIMEOUT_MS = 30_000;

/**
 * The largest cover data URL the Shelf keeps. It mirrors `COVER_MAX_BYTES` in
 * `frame/meta.ts`, which encodes it: the Frame may not import Worker code.
 */
const COVER_MAX_BYTES = 50 * 1024;

/** Whether the Frame's answer is a small JPEG data URL, the only cover the Shelf stores. */
export function isCoverDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith("data:image/jpeg;base64,") &&
    value.length <= COVER_MAX_BYTES
  );
}

/** One Document's archive, opened once on its first request. */
export interface ArchiveSlot {
  archive: ZipArchive | null;
  opening: Promise<ZipArchive> | null;
}

/** What one Document's reads come from: its File Grant, its size, and its archive. */
export interface DocumentSource {
  grant: string;
  size: number;
  archive: ArchiveSlot;
}

/** The Document whose cover the Shelf Frame is drawing, and what its read holds. */
interface CoverJob extends DocumentSource {
  documentId: string;
  core: PdfCore | null;
  port: MessagePort | null;
  timer: ReturnType<typeof setTimeout>;
}

export interface CoverJobsDeps {
  library: ShelfService;
  /** Posts to the Shelf Frame. */
  post(message: FrameCoverJobMessage, transfer?: Transferable[]): void;
  /** Whether the Shelf is drawn in a live Frame that can take a job now. */
  canStart(): boolean;
  /** Runs after each answer, with the Shelf as stored then, or null when the write failed. */
  onFinished(shelf: readonly ShelfEntry[] | null): void | Promise<void>;
  /** How long one job may run; COVER_JOB_TIMEOUT_MS when absent. */
  timeoutMs?: number;
}

export interface CoverJobs {
  /** Asks the Frame for the next pending cover on `shelf`, unless a job runs. */
  start(shelf: readonly ShelfEntry[]): void;
  /** Files the Frame's answer for `documentId`; an answer for no running job is ignored. */
  finish(documentId: string, coverDataUrl: unknown): Promise<void>;
  /** Drops the running job unfinished, so the Shelf asks for that Document again. */
  cancel(): void;
  /** Stops the running job for good, as on dispose: the Document is not asked for again. */
  end(): void;
  /** What a read naming `documentId` reads, or null when no job holds that Document. */
  sourceFor(documentId: string): DocumentSource | null;
}

export function createCoverJobs(deps: CoverJobsDeps): CoverJobs {
  const { library } = deps;
  const timeoutMs = deps.timeoutMs ?? COVER_JOB_TIMEOUT_MS;
  /** The Document whose cover the Shelf Frame is drawing now, one at a time. */
  let job: CoverJob | null = null;
  /** Documents asked for a cover this session, so a failed one is not asked for again. */
  const asked = new Set<string>();

  /** Stops the job's pdf.js core and its deadline. */
  function end(): CoverJob | null {
    const ended = job;
    if (ended === null) return null;
    job = null;
    clearTimeout(ended.timer);
    ended.core?.dispose();
    try {
      ended.port?.close();
    } catch {
      // Already closed.
    }
    return ended;
  }

  /**
   * Files the Frame's answer to a cover job: the cover when it found one, and
   * no longer pending either way, then hands the Shelf on for a redraw, which
   * asks for the next.
   */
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
    } catch {
      // The row keeps its generated cover; `asked` stops a retry this session.
    }
    await deps.onFinished(shelf);
  }

  /**
   * Asks the Shelf Frame for the next imported Document's own cover. The Frame
   * owns parsing, so it draws the cover with the engine it opens Documents
   * with; this end answers its reads from that Document's File Grant.
   */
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
        // A Frame that never answers must not hold the queue: the row keeps
        // its generated cover, and opening the Document still finds the real one.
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
