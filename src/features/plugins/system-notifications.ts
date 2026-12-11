import {
  createNotificationDeadlines,
  type NotificationDeadlineClock,
} from "@/lib/platform/notification-deadlines";
import type { SystemNotificationAdapter, SystemNotificationPermission } from "@/lib/platform/types";

const MIN_GAP_MS = 1000;

export const MAX_PENDING_SCHEDULED = 20;

const LIMIT_MESSAGE = `At most ${MAX_PENDING_SCHEDULED} scheduled System Notifications can be pending for one Plugin.`;

export function systemNotificationTag(pluginId: string, id: string): string {
  return `${pluginId}/${id}`;
}

export interface PluginSystemNotifications {
  send(
    plugin: { id: string; name: string },
    notification: { id: string; title: string; body: string; at?: number }
  ): Promise<null | { error: "limit"; message: string }>;
  cancel(pluginId: string, id: string): Promise<null>;
  cancelPlugin(pluginId: string): Promise<null>;
  status(): Promise<{
    permission: SystemNotificationPermission;
    canScheduleWhileClosed: boolean;
    exactTiming: boolean;
  }>;
  requestPermission(): Promise<{ permission: SystemNotificationPermission }>;
  onClick(handler: (pluginId: string) => void): () => void;
}

interface PluginSystemNotificationsDeps {
  adapter: SystemNotificationAdapter;
  fallback: (text: string) => void;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  clock?: NotificationDeadlineClock;
}

function defaultWait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function createPluginSystemNotifications(
  deps: PluginSystemNotificationsDeps
): PluginSystemNotifications {
  const now = deps.now ?? Date.now;
  const wait = deps.wait ?? defaultWait;
  const chains = new Map<string, Promise<unknown>>();
  const deliveredAt = new Map<string, number>();
  const pending = new Map<string, Map<string, { viaHost: boolean }>>();
  const pluginNames = new Map<string, string>();
  const generations = new Map<string, number>();

  function staleCheck(pluginId: string): () => boolean {
    const generation = generations.get(pluginId) ?? 0;
    return () => (generations.get(pluginId) ?? 0) !== generation;
  }

  const deadlines = createNotificationDeadlines((notification) => {
    const slash = notification.tag.indexOf("/");
    if (slash <= 0) return;
    const pluginId = notification.tag.slice(0, slash);
    const id = notification.tag.slice(slash + 1);
    const entry = dropPending(pluginId, id);
    if (!entry?.viaHost) return;
    const plugin = { id: pluginId, name: pluginNames.get(pluginId) ?? pluginId };
    const stale = staleCheck(pluginId);
    void enqueue(pluginId, () =>
      sendQueued(plugin, { id, title: notification.title, body: notification.body }, stale)
    ).catch(() => undefined);
  }, deps.clock);

  function enqueue<T>(pluginId: string, run: () => Promise<T>): Promise<T> {
    const previous = chains.get(pluginId) ?? Promise.resolve();
    const next = previous.then(run);
    chains.set(
      pluginId,
      next.then(
        () => undefined,
        () => undefined
      )
    );
    return next;
  }

  function dropPending(pluginId: string, id: string): { viaHost: boolean } | undefined {
    const entries = pending.get(pluginId);
    const entry = entries?.get(id);
    if (!entries || !entry) return undefined;
    entries.delete(id);
    if (entries.size === 0) pending.delete(pluginId);
    return entry;
  }

  async function permissionGranted(): Promise<boolean> {
    return deps.adapter.permission().then(
      (permission) => permission === "granted",
      () => false
    );
  }

  async function withdrawPending(pluginId: string, id: string): Promise<void> {
    if (!dropPending(pluginId, id)) return;
    const tag = systemNotificationTag(pluginId, id);
    deadlines.cancel(tag);
    try {
      await deps.adapter.cancel(tag);
    } catch {}
  }

  async function deliver(
    plugin: { id: string; name: string },
    notification: { id: string; title: string; body: string }
  ): Promise<null> {
    const tag = systemNotificationTag(plugin.id, notification.id);
    const title = `${plugin.name}: ${notification.title}`;
    if (await permissionGranted()) {
      try {
        await deps.adapter.show({ tag, title, body: notification.body });
        return null;
      } catch {}
    }
    deps.fallback(`${title}. ${notification.body}`);
    return null;
  }

  async function sendQueued(
    plugin: { id: string; name: string },
    notification: { id: string; title: string; body: string },
    stale: () => boolean
  ): Promise<null> {
    if (stale()) return null;
    await withdrawPending(plugin.id, notification.id);
    const previous = deliveredAt.get(plugin.id);
    if (previous !== undefined) {
      const remaining = MIN_GAP_MS - (now() - previous);
      if (remaining > 0) await wait(remaining);
    }
    if (stale()) return null;
    const sent = await deliver(plugin, notification);
    deliveredAt.set(plugin.id, now());
    return sent;
  }

  async function scheduleSend(
    plugin: { id: string; name: string },
    notification: { id: string; title: string; body: string },
    at: number,
    stale: () => boolean
  ): Promise<null | { error: "limit"; message: string }> {
    if (stale()) return null;
    if (at <= now()) return sendQueued(plugin, notification, stale);
    const entries = pending.get(plugin.id);
    const replacing = entries?.has(notification.id) ?? false;
    if (!replacing && (entries?.size ?? 0) >= MAX_PENDING_SCHEDULED) {
      return { error: "limit", message: LIMIT_MESSAGE };
    }
    const tag = systemNotificationTag(plugin.id, notification.id);
    let viaHost = !(await permissionGranted());
    if (!viaHost) {
      try {
        await deps.adapter.schedule({
          tag,
          title: `${plugin.name}: ${notification.title}`,
          body: notification.body,
          at,
        });
      } catch {
        viaHost = true;
      }
    }
    if (stale()) {
      if (!viaHost) await deps.adapter.cancel(tag).catch(() => undefined);
      return null;
    }
    if (viaHost && entries?.get(notification.id)?.viaHost === false) {
      try {
        await deps.adapter.cancel(tag);
      } catch {}
    }
    const map = entries ?? new Map<string, { viaHost: boolean }>();
    map.set(notification.id, { viaHost });
    pending.set(plugin.id, map);
    pluginNames.set(plugin.id, plugin.name);
    deadlines.schedule({ tag, title: notification.title, body: notification.body, at });
    return null;
  }

  return {
    send(plugin, notification) {
      const at = notification.at;
      const stale = staleCheck(plugin.id);
      if (at !== undefined && at > now()) {
        return enqueue(plugin.id, () => scheduleSend(plugin, notification, at, stale));
      }
      return enqueue(plugin.id, () => sendQueued(plugin, notification, stale));
    },
    cancel(pluginId, id) {
      return enqueue(pluginId, async () => {
        const tag = systemNotificationTag(pluginId, id);
        dropPending(pluginId, id);
        deadlines.cancel(tag);
        try {
          await deps.adapter.cancel(tag);
        } catch {}
        return null;
      });
    },
    async cancelPlugin(pluginId) {
      generations.set(pluginId, (generations.get(pluginId) ?? 0) + 1);
      pending.delete(pluginId);
      pluginNames.delete(pluginId);
      deadlines.cancelAll(`${pluginId}/`);
      try {
        await deps.adapter.cancelAll(`${pluginId}/`);
      } catch {}
      return null;
    },
    async status() {
      let exactTiming = false;
      try {
        exactTiming = await deps.adapter.exactTiming();
      } catch {}
      return {
        permission: await deps.adapter.permission(),
        canScheduleWhileClosed: deps.adapter.canScheduleWhileClosed(),
        exactTiming,
      };
    },
    async requestPermission() {
      return { permission: await deps.adapter.requestPermission() };
    },
    onClick(handler) {
      return deps.adapter.onClick((tag) => {
        const slash = tag.indexOf("/");
        if (slash <= 0) return;
        handler(tag.slice(0, slash));
      });
    },
  };
}

interface MemorySystemNotificationLogEntry {
  kind: "sent" | "replaced" | "scheduled" | "cancelled";
  tag: string;
  title?: string;
  body?: string;
  at?: number;
}

export type MemorySystemNotificationAdapter = SystemNotificationAdapter & {
  readonly log: MemorySystemNotificationLogEntry[];
  readonly active: ReadonlyMap<string, { title: string; body: string }>;
  readonly scheduled: ReadonlyMap<string, { title: string; body: string; at: number }>;
  setPermission(permission: SystemNotificationPermission): void;
  setCanScheduleWhileClosed(value: boolean): void;
  setExactTiming(value: boolean): void;
  click(tag: string): void;
  requestAnswer: SystemNotificationPermission;
};

export function createMemorySystemNotificationAdapter(
  clock: NotificationDeadlineClock = {}
): MemorySystemNotificationAdapter {
  const log: MemorySystemNotificationLogEntry[] = [];
  const active = new Map<string, { title: string; body: string }>();
  const scheduled = new Map<string, { title: string; body: string; at: number }>();
  const clickHandlers = new Set<(tag: string) => void>();
  let permission: SystemNotificationPermission = "granted";
  let canSchedule = false;
  let exactTiming = true;

  function record(kind: "sent" | "replaced", tag: string, title: string, body: string): void {
    log.push({ kind, tag, title, body });
    active.set(tag, { title, body });
  }

  const deadlines = createNotificationDeadlines((notification) => {
    scheduled.delete(notification.tag);
    record(
      active.has(notification.tag) ? "replaced" : "sent",
      notification.tag,
      notification.title,
      notification.body
    );
  }, clock);

  const adapter: MemorySystemNotificationAdapter = {
    log,
    active,
    scheduled,
    requestAnswer: "granted",
    setPermission(next): void {
      permission = next;
    },
    setCanScheduleWhileClosed(value): void {
      canSchedule = value;
    },
    setExactTiming(value): void {
      exactTiming = value;
    },
    async permission() {
      return permission;
    },
    async requestPermission() {
      permission = adapter.requestAnswer;
      return permission;
    },
    async show(notification) {
      record(
        active.has(notification.tag) ? "replaced" : "sent",
        notification.tag,
        notification.title,
        notification.body
      );
    },
    async schedule({ tag, title, body, at }) {
      scheduled.set(tag, { title, body, at });
      log.push({ kind: "scheduled", tag, title, body, at });
      deadlines.schedule({ tag, title, body, at });
    },
    async cancel(tag) {
      deadlines.cancel(tag);
      const wasScheduled = scheduled.delete(tag);
      const wasShowing = active.delete(tag);
      if (wasScheduled || wasShowing) log.push({ kind: "cancelled", tag });
    },
    async cancelAll(prefix) {
      deadlines.cancelAll(prefix);
      const tags = new Set([...scheduled.keys(), ...active.keys()]);
      for (const tag of tags) {
        if (!tag.startsWith(prefix)) continue;
        scheduled.delete(tag);
        active.delete(tag);
        log.push({ kind: "cancelled", tag });
      }
    },
    async exactTiming() {
      return exactTiming;
    },
    onClick(handler) {
      clickHandlers.add(handler);
      return () => {
        clickHandlers.delete(handler);
      };
    },
    click(tag) {
      for (const handler of clickHandlers) handler(tag);
    },
    canScheduleWhileClosed() {
      return canSchedule;
    },
  };

  return adapter;
}
