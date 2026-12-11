export interface NotificationDeadline {
  tag: string;
  title: string;
  body: string;
  at: number;
}

export interface NotificationDeadlines {
  schedule(notification: NotificationDeadline): void;
  cancel(tag: string): void;
  cancelAll(prefix: string): void;
}

export interface NotificationDeadlineClock {
  now?: () => number;
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const MAX_TIMER_DELAY_MS = 2_147_483_647;

function abortError(): Error {
  const error = new Error("The deadline was cancelled");
  error.name = "AbortError";
  return error;
}

function defaultWait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal === undefined) return;
    const abort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

interface Entry {
  notification: NotificationDeadline;
  controller: AbortController;
}

export function createNotificationDeadlines(
  fire: (notification: NotificationDeadline) => void,
  clock: NotificationDeadlineClock = {}
): NotificationDeadlines {
  const now = clock.now ?? (() => Date.now());
  const wait = clock.wait ?? defaultWait;
  const entries = new Map<string, Entry>();

  async function arm(entry: Entry): Promise<void> {
    const { signal } = entry.controller;
    for (;;) {
      if (signal.aborted) return;
      const remaining = entry.notification.at - now();
      try {
        if (remaining > MAX_TIMER_DELAY_MS) {
          await wait(MAX_TIMER_DELAY_MS, signal);
          continue;
        }
        await wait(Math.max(remaining, 0), signal);
      } catch (error) {
        if (signal.aborted) return;
        throw error;
      }
      if (signal.aborted) return;
      if (now() < entry.notification.at) continue;
      if (entries.get(entry.notification.tag) === entry) {
        entries.delete(entry.notification.tag);
      }
      fire(entry.notification);
      return;
    }
  }

  return {
    schedule(notification) {
      const existing = entries.get(notification.tag);
      if (existing !== undefined) existing.controller.abort();
      const entry: Entry = { notification, controller: new AbortController() };
      entries.set(notification.tag, entry);
      void arm(entry).catch(() => undefined);
    },
    cancel(tag) {
      const entry = entries.get(tag);
      if (entry === undefined) return;
      entries.delete(tag);
      entry.controller.abort();
    },
    cancelAll(prefix) {
      for (const [tag, entry] of entries) {
        if (!tag.startsWith(prefix)) continue;
        entries.delete(tag);
        entry.controller.abort();
      }
    },
  };
}
