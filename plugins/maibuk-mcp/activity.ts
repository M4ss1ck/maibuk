import type { PluginClient } from "@/plugin-sdk";
import { isLibraryUnavailable } from "./library";

export const ACTIVITY_LIMIT = 500;

const ACTIVITY_STORAGE_KEY = "activity";

export interface Activity {
  at: number;
  agent: string | null;
  tool: string;
  item: string | null;
  result: "ok" | "error";
}

export type ActivityCall = Omit<Activity, "at" | "agent">;

export type ActivityRecorder = (call: ActivityCall) => void;

let entries: Activity[] = [];

const listeners = new Set<() => void>();

let client: PluginClient | null = null;

let writeEveryMs = 0;

let writtenAt = 0;

let trailing: ReturnType<typeof setTimeout> | null = null;

let writes: Promise<unknown> = Promise.resolve();

export function activityEntries(): readonly Activity[] {
  return entries;
}

export function subscribeActivity(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(): void {
  for (const listener of listeners) listener();
}

export function recordActivity(activity: Activity): void {
  entries = [...entries, activity].slice(-ACTIVITY_LIMIT);
  publish();
  persist();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isActivity(value: unknown): value is Activity {
  if (!isRecord(value)) return false;
  const { at, agent, tool, item, result } = value;
  return (
    typeof at === "number" &&
    Number.isFinite(at) &&
    (agent === null || typeof agent === "string") &&
    typeof tool === "string" &&
    (item === null || typeof item === "string") &&
    (result === "ok" || result === "error")
  );
}

function storedActivities(value: unknown): Activity[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isActivity).slice(-ACTIVITY_LIMIT);
}

export async function startActivityLog(target: PluginClient, windowMs: number): Promise<void> {
  client = target;
  writeEveryMs = windowMs;
  writtenAt = 0;
  writes = Promise.resolve();
  if (trailing !== null) {
    clearTimeout(trailing);
    trailing = null;
  }
  let stored: unknown;
  try {
    stored = await target.storage.get({ key: ACTIVITY_STORAGE_KEY });
  } catch (error) {
    if (!isLibraryUnavailable(error)) throw error;
    stored = undefined;
  }
  entries = storedActivities(stored);
  publish();
}

function persist(): void {
  if (client === null) return;
  const wait = writeEveryMs - (Date.now() - writtenAt);
  if (wait <= 0) {
    write();
    return;
  }
  if (trailing !== null) return;
  trailing = setTimeout(() => {
    trailing = null;
    write();
  }, wait);
}

function write(): void {
  const target = client;
  if (target === null) return;
  if (trailing !== null) {
    clearTimeout(trailing);
    trailing = null;
  }
  writtenAt = Date.now();
  const value = entries;
  writes = writes
    .then(() => target.storage.set({ key: ACTIVITY_STORAGE_KEY, value }))
    .catch(() => {});
}
