export const OOM_GRACE_POLL_MS = 50;

export async function waitForReasonWithinGrace(options: {
  readReason: () => string | null;
  graceMs: number;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  pollMs?: number;
}): Promise<string | null> {
  const { readReason, graceMs, now, sleep, pollMs = OOM_GRACE_POLL_MS } = options;
  const deadline = now() + graceMs;
  for (;;) {
    const reason = readReason();
    if (reason !== null) return reason;
    if (now() >= deadline) return null;
    await sleep(pollMs);
  }
}
