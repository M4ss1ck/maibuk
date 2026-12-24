export const BACKOFF_FACTOR = 10;

export interface SenderOptions<Snapshot> {
  snapshot(): Snapshot;
  post(snapshot: Snapshot): void;
  onError(error: unknown): void;
  now?: () => number;
}

export interface Sender {
  changed(): void;
  flush(): void;
  stop(): void;
}

export function createSender<Snapshot>(options: SenderOptions<Snapshot>): Sender {
  const now = options.now ?? (() => performance.now());
  let timer: ReturnType<typeof setTimeout> | null = null;
  let nextAt = 0;

  function cancel(): boolean {
    if (timer === null) return false;
    clearTimeout(timer);
    timer = null;
    return true;
  }

  function send(): void {
    timer = null;
    try {
      const startedAt = now();
      const snapshot = options.snapshot();
      const endedAt = now();
      nextAt = endedAt + BACKOFF_FACTOR * (endedAt - startedAt);
      options.post(snapshot);
    } catch (error) {
      options.onError(error);
    }
  }

  return {
    changed() {
      timer ??= setTimeout(send, Math.max(0, nextAt - now()));
    },
    flush() {
      if (cancel()) send();
    },
    stop() {
      cancel();
    },
  };
}
