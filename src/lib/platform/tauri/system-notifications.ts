import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Schedule,
  cancel,
  isPermissionGranted,
  onAction,
  removeActive,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import type { ActionPerformed } from "@tauri-apps/plugin-notification";
import { IS_ANDROID } from "@/lib/platform";
import { createNotificationDeadlines } from "@/lib/platform/notification-deadlines";
import type { SystemNotificationAdapter, SystemNotificationPermission } from "@/lib/platform/types";

export function notificationId(tag: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < tag.length; index += 1) {
    hash ^= tag.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  const positive = hash & 0x7fffffff;
  return positive || 1;
}

const tagsById = new Map<number, string>();

function idFor(tag: string): number {
  let id = notificationId(tag);
  for (;;) {
    const holder = tagsById.get(id);
    if (holder === undefined || holder === tag) break;
    id = (id % 0x7fffffff) + 1;
  }
  tagsById.set(id, tag);
  return id;
}

const SCHEDULED_KEY = "maibuk.systemNotifications.scheduled";

function readScheduled(): Record<string, number> {
  try {
    const raw = localStorage.getItem(SCHEDULED_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const now = Date.now();
    const kept: Record<string, number> = {};
    for (const [tag, at] of Object.entries(parsed)) {
      if (typeof at === "number" && at > now) kept[tag] = at;
    }
    return kept;
  } catch {
    return {};
  }
}

function writeScheduled(records: Record<string, number>): void {
  try {
    localStorage.setItem(SCHEDULED_KEY, JSON.stringify(records));
  } catch {}
}

function recordScheduled(tag: string, at: number): void {
  writeScheduled({ ...readScheduled(), [tag]: at });
}

function forgetScheduled(tag: string): void {
  const records = readScheduled();
  if (!(tag in records)) return;
  delete records[tag];
  writeScheduled(records);
}

const IDS_KEY = "maibuk.systemNotifications.ids";
const MAX_REMEMBERED_IDS = 200;

function readIds(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(IDS_KEY) ?? "{}");
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function rememberId(id: number, tag: string): void {
  const ids = readIds();
  delete ids[id];
  ids[id] = tag;
  const kept = Object.entries(ids).slice(-MAX_REMEMBERED_IDS);
  try {
    localStorage.setItem(IDS_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {}
}

async function withdraw(tag: string): Promise<void> {
  const id = idFor(tag);
  try {
    await cancel([id]);
  } catch {}
  try {
    await removeActive([{ id }]);
  } catch {}
  forgetScheduled(tag);
}

async function exactAlarmsAllowed(): Promise<boolean> {
  try {
    return await invoke<boolean>("exact_alarms_allowed");
  } catch {
    return false;
  }
}

const clickHandlers = new Set<(tag: string) => void>();
let listeningForClicks = false;

interface NotificationTapBridge {
  take(): number;
}

function takeAndroidTap(): void {
  if (clickHandlers.size === 0) return;
  const bridge = (
    globalThis.window as { MaibukNotificationTaps?: NotificationTapBridge } | undefined
  )?.MaibukNotificationTaps;
  const id = bridge?.take() ?? -1;
  if (id < 0) return;
  const tag = tagsById.get(id) ?? readIds()[id];
  if (tag) for (const handler of clickHandlers) handler(tag);
}

async function handleClick(event: ActionPerformed): Promise<void> {
  if (event.actionId !== "tap") return;
  const reported = event.notification as
    | (ActionPerformed["notification"] & { extra?: { tag?: unknown } })
    | null;
  const sent = reported?.extra?.tag ?? reported?.data?.tag;
  const tag = typeof sent === "string" ? sent : tagsById.get(reported?.id ?? -1);
  if (!tag) return;
  if (!IS_ANDROID) {
    const window = getCurrentWindow();
    try {
      await window.unminimize();
    } catch {}
    try {
      await window.show();
    } catch {}
    try {
      await window.setFocus();
    } catch {}
  }
  for (const handler of clickHandlers) handler(tag);
}

function listenForClicks(): void {
  if (listeningForClicks) return;
  listeningForClicks = true;
  if (IS_ANDROID) {
    globalThis.window?.addEventListener("maibuk:notification-tap", takeAndroidTap);
    globalThis.document?.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") takeAndroidTap();
    });
    queueMicrotask(takeAndroidTap);
    return;
  }
  onAction((event) => {
    void handleClick(event);
  }).catch(() => {
    listeningForClicks = false;
  });
}

const deadlines = createNotificationDeadlines((notification) => {
  void tauriSystemNotifications.show(notification).catch(() => {});
});

export const tauriSystemNotifications: SystemNotificationAdapter = {
  async permission(): Promise<SystemNotificationPermission> {
    const answer = globalThis.window?.Notification?.permission;
    if (answer === "granted" || answer === "denied") return answer;
    return (await isPermissionGranted()) ? "granted" : "default";
  },
  async requestPermission(): Promise<SystemNotificationPermission> {
    const answer = await requestPermission();
    if (IS_ANDROID && answer === "granted" && !(await exactAlarmsAllowed())) {
      try {
        await invoke("request_exact_alarms");
      } catch {}
    }
    return answer;
  },
  async show({ tag, title, body }): Promise<void> {
    const id = idFor(tag);
    if (IS_ANDROID) rememberId(id, tag);
    sendNotification({ id, title, body, extra: { tag } });
  },
  async schedule({ tag, title, body, at }): Promise<void> {
    if (!IS_ANDROID) {
      deadlines.schedule({ tag, title, body, at });
      return;
    }
    const id = idFor(tag);
    rememberId(id, tag);
    sendNotification({
      id,
      title,
      body,
      extra: { tag },
      schedule: Schedule.at(new Date(at), false, true),
    });
    recordScheduled(tag, at);
  },
  async cancel(tag): Promise<void> {
    deadlines.cancel(tag);
    await withdraw(tag);
  },
  async cancelAll(prefix): Promise<void> {
    deadlines.cancelAll(prefix);
    const tags = new Set<string>();
    for (const tag of tagsById.values()) {
      if (tag.startsWith(prefix)) tags.add(tag);
    }
    for (const tag of Object.keys(readScheduled())) {
      if (tag.startsWith(prefix)) tags.add(tag);
    }
    for (const tag of tags) await withdraw(tag);
  },
  async exactTiming(): Promise<boolean> {
    if (!IS_ANDROID) return true;
    return exactAlarmsAllowed();
  },
  onClick(handler): () => void {
    clickHandlers.add(handler);
    listenForClicks();
    return () => {
      clickHandlers.delete(handler);
    };
  },
  canScheduleWhileClosed(): boolean {
    return IS_ANDROID;
  },
};
