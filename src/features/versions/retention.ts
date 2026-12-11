import type { VersionTrigger } from "@/features/versions/types";

export interface RetentionCandidate {
  id: string;
  triggerType: VersionTrigger | string;
  createdAt: number;
}

export const RETENTION_RECENT_SECONDS = 24 * 60 * 60;
export const RETENTION_RECENT_MAX = 10;
export const RETENTION_DAY_SECONDS = 24 * 60 * 60;
export const RETENTION_DAILY_BINS = 14;
export const RETENTION_WEEK_SECONDS = 7 * 24 * 60 * 60;
export const RETENTION_WEEKLY_BINS = 8;

export const RETAINED_AUTOMATIC_TRIGGERS: readonly string[] = ["auto-idle", "close", "pre-sync"];

function isAutomatic(triggerType: string): boolean {
  return RETAINED_AUTOMATIC_TRIGGERS.includes(triggerType);
}

function keepNewestPerBin(
  automatic: readonly RetentionCandidate[],
  binSeconds: number,
  binCount: number,
  nowSeconds: number,
  keep: Set<string>
): void {
  const current = Math.floor(nowSeconds / binSeconds);
  const newestInBin = new Map<number, string>();
  for (const candidate of automatic) {
    const bin = Math.floor(candidate.createdAt / binSeconds);
    if (!newestInBin.has(bin)) newestInBin.set(bin, candidate.id);
  }
  for (const [bin, id] of newestInBin) {
    if (bin > current - binCount) keep.add(id);
  }
}

export function retainVersions(
  candidates: readonly RetentionCandidate[],
  nowSeconds: number
): Set<string> {
  const keep = new Set<string>();
  const seen = new Set<string>();
  const automatic: RetentionCandidate[] = [];

  for (const candidate of candidates) {
    if (seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    if (isAutomatic(candidate.triggerType)) {
      automatic.push(candidate);
    } else {
      keep.add(candidate.id);
    }
  }

  const future = (c: RetentionCandidate): boolean => c.createdAt > nowSeconds;
  automatic.sort((a, b) => {
    if (future(a) !== future(b)) return future(a) ? 1 : -1;
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
    if (a.id > b.id) return -1;
    if (a.id < b.id) return 1;
    return 0;
  });
  for (let i = 0; i < automatic.length; i += 1) {
    if (future(automatic[i])) automatic[i] = { ...automatic[i], createdAt: nowSeconds };
  }

  const recentCutoff = nowSeconds - RETENTION_RECENT_SECONDS;
  let recentCount = 0;
  for (const candidate of automatic) {
    if (recentCount >= RETENTION_RECENT_MAX) break;
    if (candidate.createdAt <= recentCutoff) break;
    keep.add(candidate.id);
    recentCount += 1;
  }

  keepNewestPerBin(automatic, RETENTION_DAY_SECONDS, RETENTION_DAILY_BINS, nowSeconds, keep);
  keepNewestPerBin(automatic, RETENTION_WEEK_SECONDS, RETENTION_WEEKLY_BINS, nowSeconds, keep);

  return keep;
}
