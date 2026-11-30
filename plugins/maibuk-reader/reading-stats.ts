/**
 * Reading Sessions and Reading Stats (#963), the Worker half.
 *
 * The Frame reports whether Reader is the part of Maibuk in use (its window
 * holds focus and shows), input, and page turns. The clock counts while a
 * Document is open, Reader is in use, and the author gave input in the last
 * ten minutes; a page turn resumes it after that pause. Counted time lands in
 * Reading Stats under one Plugin storage key: device-local, backed up, never
 * synced, and kept when a Document leaves the Shelf.
 */

import type { ShelfProgress } from "./shelf";

/** The Plugin storage key Reading Stats live under. */
export const READING_STATS_KEY = "reader.readingStats";

/** Ten minutes without input pauses a Reading Session. */
export const IDLE_PAUSE_MS = 10 * 60_000;

/** Counted time is written at least this often while a Session runs. */
export const CHECKPOINT_MS = 60_000;

/** A Document needs this much counted time before its speed feeds estimates. */
export const SPEED_MIN_MS = 60_000;

/** Progress at or past this fraction finishes a Document (the #945 rule). */
export const FINISHED_FRACTION = 0.99;

/**
 * A page read faster than this many words per minute was skimmed, not read,
 * so it stays out of words per minute (its time still counts as reading time).
 */
export const SKIM_WPM = 1000;

/** Only the latest Reading Sessions are kept; the per-Document counts stay exact. */
export const SESSIONS_KEPT = 500;

/** One Reading Session: a stretch of reading time in one Document. */
export interface ReadingSessionRecord {
  documentId: string;
  start: number;
  end: number;
  /** Counted time, which leaves out focus elsewhere and the paused stretch. */
  ms: number;
}

/** What Reading Stats know about one Document. */
export interface DocumentReadingStats {
  /** Counted reading time. */
  ms: number;
  sessions: number;
  /** The fraction of the Document read forward while counting; with `ms` it is the speed. */
  read: number;
  /**
   * Words on the pages read forward one page at a time, absent until the
   * Frame counted one; with `wordMs` it is words per minute.
   */
  words?: number;
  /** Counted time spent on the pages `words` counts. */
  wordMs?: number;
  /** When the Document was first finished, or absent. */
  finishedAt?: number;
}

export interface ReadingStats {
  /** Counted time per local day, keyed `YYYY-MM-DD`. */
  days: Record<string, number>;
  documents: Record<string, DocumentReadingStats>;
  sessions: ReadingSessionRecord[];
}

function finite(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

/** Reads stored Reading Stats, dropping anything malformed. */
export function readReadingStats(value: unknown): ReadingStats {
  const stats: ReadingStats = { days: {}, documents: {}, sessions: [] };
  if (typeof value !== "object" || value === null) return stats;
  const raw = value as Record<string, unknown>;
  if (typeof raw.days === "object" && raw.days !== null) {
    for (const [day, ms] of Object.entries(raw.days)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && finite(ms) > 0) stats.days[day] = finite(ms);
    }
  }
  if (typeof raw.documents === "object" && raw.documents !== null) {
    for (const [id, doc] of Object.entries(raw.documents)) {
      if (typeof doc !== "object" || doc === null) continue;
      const d = doc as Record<string, unknown>;
      const entry: DocumentReadingStats = {
        ms: finite(d.ms),
        sessions: finite(d.sessions),
        read: finite(d.read),
      };
      if (finite(d.finishedAt) > 0) entry.finishedAt = finite(d.finishedAt);
      if (finite(d.wordMs) > 0) {
        entry.words = finite(d.words);
        entry.wordMs = finite(d.wordMs);
      }
      stats.documents[id] = entry;
    }
  }
  if (Array.isArray(raw.sessions)) {
    for (const s of raw.sessions) {
      if (typeof s !== "object" || s === null) continue;
      const r = s as Record<string, unknown>;
      if (typeof r.documentId !== "string") continue;
      stats.sessions.push({
        documentId: r.documentId,
        start: finite(r.start),
        end: finite(r.end),
        ms: finite(r.ms),
      });
    }
  }
  return stats;
}

/** The fraction of a Document read per millisecond, or null until enough is counted. */
export function documentSpeed(stats: ReadingStats, documentId: string): number | null {
  const doc = stats.documents[documentId];
  if (!doc || doc.ms < SPEED_MIN_MS || doc.read <= 0) return null;
  return doc.read / doc.ms;
}

/** The local day a moment falls in, as `YYYY-MM-DD`. */
export function dayKey(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The next local midnight after `ms`. */
function nextMidnight(ms: number): number {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

/** A position's progress as a fraction of the Document, or null when it has none. */
export function progressFraction(progress: ShelfProgress | null | undefined): number | null {
  if (!progress) return null;
  if (typeof progress.fraction === "number") return progress.fraction;
  if (typeof progress.page === "number" && progress.pageCount)
    return progress.page / progress.pageCount;
  return null;
}

/** The largest forward step one page turn may count, so a jump is not read as reading. */
function maxStep(progress: ShelfProgress | null | undefined): number {
  const pages = progress?.pageCount;
  return Math.max(0.05, pages ? 1.5 / pages : 0);
}

/** What the clock stores through. */
export interface ReadingClockDeps {
  load(): Promise<unknown>;
  save(stats: ReadingStats): Promise<void>;
  /** Told a Document's speed after each write, null until it has one. */
  onSpeed?(documentId: string, speed: number | null): void;
}

export interface ReadingClock {
  /** A Document opened at `progress`; it starts a Reading Session. */
  open(documentId: string, progress: ShelfProgress | null): void;
  /** The open Document closed; its Reading Session ends. */
  close(): Promise<void>;
  /** Whether Reader is the part of Maibuk in use. */
  setActive(active: boolean): void;
  /** Any input; it keeps the Session from pausing but never resumes a paused one. */
  input(): void;
  /**
   * A page turn; it resumes a paused Session. `words` is what the Frame
   * counted on the page the turn leaves, when it could.
   */
  turn(progress: ShelfProgress, words?: number): void;
  /** Resolves once every write so far has landed. */
  settled(): Promise<void>;
}

interface Pending {
  days: Record<string, number>;
  ms: number;
  read: number;
  words: number;
  wordMs: number;
  sessions: ReadingSessionRecord[];
  finishedAt: number | null;
}

function emptyPending(): Pending {
  return { days: {}, ms: 0, read: 0, words: 0, wordMs: 0, sessions: [], finishedAt: null };
}

export function createReadingClock(deps: ReadingClockDeps): ReadingClock {
  let documentId: string | null = null;
  let fraction: number | null = null;
  let active = false;
  let paused = false;
  let finished = false;
  let lastInput = 0;
  /** When the current counted stretch began, or null while not counting. */
  let since: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let session: { start: number; end: number; ms: number } | null = null;
  let pending = emptyPending();
  /** Every millisecond this clock counted, never reset, so a page's time is a difference. */
  let counted = 0;
  /** `counted` when the page now shown was reached. */
  let pageFrom = 0;
  let writes: Promise<void> = Promise.resolve();

  function clearTimer() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function schedulePause() {
    clearTimer();
    if (since === null) return;
    timer = setTimeout(onIdle, Math.max(0, lastInput + IDLE_PAUSE_MS - Date.now()));
  }

  function count(from: number, to: number) {
    if (to <= from) return;
    let at = from;
    while (at < to) {
      const end = Math.min(to, nextMidnight(at));
      const day = dayKey(at);
      pending.days[day] = (pending.days[day] ?? 0) + (end - at);
      at = end;
    }
    pending.ms += to - from;
    counted += to - from;
    session ??= { start: from, end: to, ms: 0 };
    session.ms += to - from;
    session.end = to;
  }

  function start() {
    if (documentId === null || !active || paused || since !== null) return;
    since = Date.now();
    schedulePause();
  }

  function stop(at = Date.now()) {
    clearTimer();
    if (since === null) return;
    count(since, Math.max(since, at));
    since = null;
  }

  /** Counts up to now without stopping, so a long Session writes as it goes. */
  function checkpoint() {
    if (since === null) return;
    const now = Date.now();
    count(since, now);
    since = now;
  }

  function endSession() {
    if (session !== null && documentId !== null && session.ms > 0) {
      pending.sessions.push({ documentId, ...session });
    }
    session = null;
  }

  function flush(): Promise<void> {
    const id = documentId;
    const batch = pending;
    pending = emptyPending();
    if (id === null) return writes;
    if (batch.ms === 0 && batch.sessions.length === 0 && batch.finishedAt === null) return writes;
    writes = writes.then(async () => {
      try {
        const stats = readReadingStats(await deps.load());
        for (const [day, ms] of Object.entries(batch.days)) {
          stats.days[day] = (stats.days[day] ?? 0) + ms;
        }
        const doc = stats.documents[id] ?? { ms: 0, sessions: 0, read: 0 };
        stats.documents[id] = doc;
        doc.ms += batch.ms;
        doc.read += batch.read;
        if (batch.wordMs > 0) {
          doc.words = (doc.words ?? 0) + batch.words;
          doc.wordMs = (doc.wordMs ?? 0) + batch.wordMs;
        }
        doc.sessions += batch.sessions.length;
        if (batch.finishedAt !== null && doc.finishedAt === undefined) {
          doc.finishedAt = batch.finishedAt;
        }
        stats.sessions = [...stats.sessions, ...batch.sessions].slice(-SESSIONS_KEPT);
        await deps.save(stats);
        deps.onSpeed?.(id, documentSpeed(stats, id));
      } catch {
        // A storage refusal must not stop the author reading.
      }
    });
    return writes;
  }

  function onIdle() {
    timer = null;
    stop(lastInput + IDLE_PAUSE_MS);
    paused = true;
    endSession();
    void flush();
  }

  return {
    open(id, progress) {
      if (documentId !== null) void this.close();
      documentId = id;
      fraction = progressFraction(progress);
      finished = fraction !== null && fraction >= FINISHED_FRACTION;
      paused = false;
      lastInput = Date.now();
      pageFrom = counted;
      start();
    },
    async close() {
      stop();
      endSession();
      const done = flush();
      documentId = null;
      fraction = null;
      await done;
    },
    setActive(next) {
      if (next === active) return;
      active = next;
      if (next) {
        lastInput = Date.now();
        start();
      } else {
        stop();
        void flush();
      }
    },
    input() {
      if (paused || since === null) return;
      lastInput = Date.now();
      schedulePause();
    },
    turn(progress, words) {
      if (documentId === null) return;
      const counting = since !== null;
      lastInput = Date.now();
      const next = progressFraction(progress);
      if (next !== null) {
        const step = fraction === null ? 0 : next - fraction;
        const forward = counting && step > 0 && step <= maxStep(progress);
        if (forward) pending.read += step;
        // A second report of the same page keeps that page's clock running; a
        // first report with no progress before it starts the page's clock.
        if (step !== 0 || fraction === null) {
          const now = counted + (since === null ? 0 : lastInput - since);
          const pageMs = now - pageFrom;
          pageFrom = now;
          // A page with no words (an illustration) says nothing about reading speed.
          const read = typeof words === "number" && Number.isFinite(words) && words > 0;
          if (forward && read && pageMs > 0 && (words / pageMs) * 60_000 <= SKIM_WPM) {
            pending.words += words;
            pending.wordMs += pageMs;
          }
        }
        if (next >= FINISHED_FRACTION && !finished) {
          finished = true;
          pending.finishedAt = lastInput;
        }
        fraction = next;
      }
      if (paused) {
        paused = false;
        // The idle stretch before the pause is no page's reading time.
        pageFrom = counted;
        start();
        return;
      }
      schedulePause();
      checkpoint();
      if (pending.ms >= CHECKPOINT_MS || pending.finishedAt !== null) void flush();
    },
    settled() {
      return writes;
    },
  };
}
