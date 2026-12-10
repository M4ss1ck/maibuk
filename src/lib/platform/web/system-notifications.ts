import { createNotificationDeadlines } from "@/lib/platform/notification-deadlines";
import type { SystemNotificationAdapter, SystemNotificationPermission } from "@/lib/platform/types";

const showing = new Map<string, Notification>();
const clickHandlers = new Set<(tag: string) => void>();

function hasNotifications(): boolean {
  return typeof Notification !== "undefined";
}

function showNow({ tag, title, body }: { tag: string; title: string; body: string }): void {
  if (!hasNotifications()) throw new Error("This browser has no System Notifications.");
  showing.get(tag)?.close();
  showing.delete(tag);
  const notification = new Notification(title, { body, tag });
  notification.onclick = () => {
    window.focus();
    for (const handler of clickHandlers) handler(tag);
  };
  showing.set(tag, notification);
}

const deadlines = createNotificationDeadlines((notification) => {
  try {
    showNow(notification);
  } catch {}
});

export const webSystemNotifications: SystemNotificationAdapter = {
  async permission(): Promise<SystemNotificationPermission> {
    if (!hasNotifications()) return "denied";
    return Notification.permission;
  },
  async requestPermission(): Promise<SystemNotificationPermission> {
    if (!hasNotifications()) return "denied";
    return Notification.requestPermission();
  },
  async show(notification): Promise<void> {
    showNow(notification);
  },
  async schedule(notification): Promise<void> {
    deadlines.schedule(notification);
  },
  async cancel(tag): Promise<void> {
    deadlines.cancel(tag);
    showing.get(tag)?.close();
    showing.delete(tag);
  },
  async cancelAll(prefix): Promise<void> {
    deadlines.cancelAll(prefix);
    for (const [tag, notification] of showing) {
      if (!tag.startsWith(prefix)) continue;
      notification.close();
      showing.delete(tag);
    }
  },
  async exactTiming(): Promise<boolean> {
    return true;
  },
  onClick(handler): () => void {
    clickHandlers.add(handler);
    return () => {
      clickHandlers.delete(handler);
    };
  },
  canScheduleWhileClosed(): boolean {
    return false;
  },
};
