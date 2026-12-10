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

const MAX_TIMER_DELAY_MS = 2_147_483_647;

interface Entry {
  notification: NotificationDeadline;
  timer: ReturnType<typeof setTimeout> | undefined;
}

export function createNotificationDeadlines(
  fire: (notification: NotificationDeadline) => void
): NotificationDeadlines {
  const entries = new Map<string, Entry>();

  function arm(entry: Entry): void {
    const remaining = entry.notification.at - Date.now();
    if (remaining > MAX_TIMER_DELAY_MS) {
      entry.timer = setTimeout(() => {
        arm(entry);
      }, MAX_TIMER_DELAY_MS);
      return;
    }
    entry.timer = setTimeout(
      () => {
        if (entries.get(entry.notification.tag) === entry) entries.delete(entry.notification.tag);
        fire(entry.notification);
      },
      Math.max(remaining, 0)
    );
  }

  return {
    schedule(notification) {
      const existing = entries.get(notification.tag);
      if (existing) clearTimeout(existing.timer);
      const entry: Entry = { notification, timer: undefined };
      entries.set(notification.tag, entry);
      arm(entry);
    },
    cancel(tag) {
      const entry = entries.get(tag);
      if (!entry) return;
      clearTimeout(entry.timer);
      entries.delete(tag);
    },
    cancelAll(prefix) {
      for (const [tag, entry] of entries) {
        if (!tag.startsWith(prefix)) continue;
        clearTimeout(entry.timer);
        entries.delete(tag);
      }
    },
  };
}
