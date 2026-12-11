import type { EchoSettings } from "./find-echoes";
import type { EchoReport, ReportChapter } from "./report";

export interface ReportCacheEntry {
  bookId: string;
  report: EchoReport;
  chapters: readonly ReportChapter[];
  stale: boolean;
}

export interface ReportCache {
  get(key: string): ReportCacheEntry | undefined;
  set(key: string, entry: ReportCacheEntry): void;
  delete(key: string): void;
  markStale(bookId: string): void;
  bookIds(): string[];
}

export function createReportCache(limit = 8): ReportCache {
  const entries = new Map<string, ReportCacheEntry>();
  return {
    get(key) {
      const entry = entries.get(key);
      if (entry === undefined) return undefined;
      entries.delete(key);
      entries.set(key, entry);
      return entry;
    },
    set(key, entry) {
      entries.delete(key);
      entries.set(key, entry);
      while (entries.size > limit) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    },
    delete(key) {
      entries.delete(key);
    },
    markStale(bookId) {
      for (const [key, entry] of entries) {
        if (entry.bookId === bookId && !entry.stale) entries.set(key, { ...entry, stale: true });
      }
    },
    bookIds() {
      return [...new Set([...entries.values()].map((entry) => entry.bookId))];
    },
  };
}

export function reportCacheKey(bookId: string, scopeKey: string, settings: EchoSettings): string {
  return JSON.stringify([bookId, scopeKey, sortKeys(settings)]);
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, sortKeys(record[key])])
    );
  }
  return value;
}
