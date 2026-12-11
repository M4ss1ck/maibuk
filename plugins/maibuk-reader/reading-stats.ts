import type { ShelfProgress } from "./shelf";

export const READING_STATS_KEY = "reader.readingStats";

export const IDLE_PAUSE_MS = 10 * 60_000;

export const CHECKPOINT_MS = 60_000;

export const SPEED_MIN_MS = 60_000;

export const FINISHED_FRACTION = 0.99;

export const SKIM_WPM = 1000;

export const SESSIONS_KEPT = 500;

export interface ReadingSessionRecord {
  documentId: string;
  start: number;
  end: number;
  ms: number;
}

export interface DocumentReadingStats {
  ms: number;
  sessions: number;
  read: number;
  words?: number;
  wordMs?: number;
  finishedAt?: number;
}

export interface ReadingStats {
  days: Record<string, number>;
  documents: Record<string, DocumentReadingStats>;
  sessions: ReadingSessionRecord[];
}

function finite(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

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

export function documentSpeed(stats: ReadingStats, documentId: string): number | null {
  const doc = stats.documents[documentId];
  if (!doc || doc.ms < SPEED_MIN_MS || doc.read <= 0) return null;
  return doc.read / doc.ms;
}

export function dayKey(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function nextMidnight(ms: number): number {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

export function progressFraction(progress: ShelfProgress | null | undefined): number | null {
  if (!progress) return null;
  if (typeof progress.fraction === "number") return progress.fraction;
  if (typeof progress.page === "number" && progress.pageCount)
    return progress.page / progress.pageCount;
  return null;
}

function maxStep(progress: ShelfProgress | null | undefined): number {
  const pages = progress?.pageCount;
  return Math.max(0.05, pages ? 1.5 / pages : 0);
}

export interface ReadingClockDeps {
  load(): Promise<unknown>;
  save(stats: ReadingStats): Promise<void>;
  onSpeed?(documentId: string, speed: number | null): void;
}

export interface ReadingClock {
  open(documentId: string, progress: ShelfProgress | null): void;
  close(): Promise<void>;
  setActive(active: boolean): void;
  input(): void;
  turn(progress: ShelfProgress, words?: number): void;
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
  let since: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let session: { start: number; end: number; ms: number } | null = null;
  let pending = emptyPending();
  let counted = 0;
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
      } catch {}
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
        if (step !== 0 || fraction === null) {
          const now = counted + (since === null ? 0 : lastInput - since);
          const pageMs = now - pageFrom;
          pageFrom = now;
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
