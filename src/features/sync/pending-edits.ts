import type { ChangeFeedMeta, ChangeOrigin } from "@/features/sync/change-feed";

type Flush = () => unknown;

const flushes = new Set<Flush>();

export class PendingEditsFlushError extends Error {
  readonly causes: unknown[];

  constructor(causes: unknown[]) {
    super("Unsaved edits could not be saved; sync stopped");
    this.name = "PendingEditsFlushError";
    this.causes = causes;
  }
}

export function registerPendingEditsFlush(flush: Flush): () => void {
  flushes.add(flush);
  return () => {
    flushes.delete(flush);
  };
}

export async function flushPendingEdits(): Promise<void> {
  const results = await Promise.allSettled([...flushes].map(async (flush) => flush()));
  const causes = results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
  if (causes.length > 0) throw new PendingEditsFlushError(causes);
}

export async function flushForOutsideWrite(
  origin: ChangeOrigin,
  viewMeta?: ChangeFeedMeta
): Promise<void> {
  if (origin !== "local" || viewMeta?.viewUpdated) return;
  await flushPendingEdits();
}

export function resetPendingEditsForTests(): void {
  flushes.clear();
}
