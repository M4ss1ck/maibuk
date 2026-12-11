import type { PluginClient } from "@/plugin-sdk";
import { translate } from "./i18n";
import {
  addRecentLength,
  formatDuration,
  pauseTimer,
  reconcileTimer,
  resetTimer,
  setTimerLength,
  startTimer,
  type TimerState,
} from "./time";

export const TIMER_NOTIFICATION_ID = "timer";

const STORAGE_KEY = "timer";

const DEFAULT_LENGTH = 1_500_000;

export interface TimerSnapshot {
  state: TimerState;
  recent: number[];
}

export interface ClockTimer {
  load(): Promise<number | null>;
  snapshot(): TimerSnapshot;
  subscribe(listener: () => void): () => void;
  start(): void;
  pause(): void;
  toggle(): void;
  reset(): void;
  setLength(ms: number): void;
  setLanguage(language: string): void;
}

const DEFAULT_SNAPSHOT: TimerSnapshot = {
  state: { status: "idle", length: DEFAULT_LENGTH },
  recent: [],
};

function isLength(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function parseState(value: unknown): TimerState | null {
  if (typeof value !== "object" || value === null) return null;
  const state = value as Record<string, unknown>;
  const { status, length } = state;
  if (!isLength(length)) return null;
  if (status === "idle") return { status, length };
  if (status === "running") {
    return isLength(state.endsAt) ? { status, length, endsAt: state.endsAt } : null;
  }
  if (status === "paused") {
    return isLength(state.remaining) ? { status, length, remaining: state.remaining } : null;
  }
  if (status === "ended") {
    return isLength(state.endedAt) ? { status, length, endedAt: state.endedAt } : null;
  }
  return null;
}

function parseStored(value: unknown): TimerSnapshot {
  if (typeof value !== "object" || value === null) return DEFAULT_SNAPSHOT;
  const stored = value as Record<string, unknown>;
  const state = parseState(stored.state);
  if (state === null) return DEFAULT_SNAPSHOT;
  const recent =
    Array.isArray(stored.recent) && stored.recent.every(isLength) ? [...stored.recent] : [];
  return { state, recent };
}

export function createTimer(client: PluginClient): ClockTimer {
  let snapshot: TimerSnapshot = DEFAULT_SNAPSHOT;
  let language = "en";
  let loaded = false;
  let mutated = false;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  async function persist(): Promise<void> {
    try {
      await client.storage.set({ key: STORAGE_KEY, value: snapshot });
    } catch {}
  }

  function notify(): void {
    for (const listener of [...listeners]) listener();
  }

  function changed(): void {
    void persist();
    notify();
  }

  function clearTimeoutForEnd(): void {
    if (timeout === null) return;
    clearTimeout(timeout);
    timeout = null;
  }

  function holdEnd(endsAt: number): void {
    clearTimeoutForEnd();
    timeout = setTimeout(
      () => {
        timeout = null;
        const result = reconcileTimer(snapshot.state, Date.now());
        if (result.endedAt === null) {
          if (snapshot.state.status === "running") holdEnd(snapshot.state.endsAt);
          return;
        }
        snapshot = { ...snapshot, state: result.state };
        changed();
      },
      Math.max(0, endsAt - Date.now())
    );
  }

  function scheduleAlert(endsAt: number): void {
    void client.notifications
      .system({
        id: TIMER_NOTIFICATION_ID,
        title: translate(language, "timer"),
        body: translate(language, "timerEnded").replace(
          "{length}",
          formatDuration(snapshot.state.length)
        ),
        at: endsAt,
      })
      .catch(() => {});
  }

  function cancelAlert(): void {
    void client.notifications.cancel({ id: TIMER_NOTIFICATION_ID }).catch(() => {});
  }

  return {
    async load() {
      if (loaded) return null;
      loaded = true;
      let stored: unknown;
      try {
        stored = await client.storage.get({ key: STORAGE_KEY });
      } catch {
        return null;
      }
      if (mutated) return null;
      snapshot = parseStored(stored);
      const result = reconcileTimer(snapshot.state, Date.now());
      if (result.endedAt !== null) {
        snapshot = { ...snapshot, state: result.state };
        await persist();
        notify();
        return result.endedAt;
      }
      if (snapshot.state.status === "running") {
        scheduleAlert(snapshot.state.endsAt);
        holdEnd(snapshot.state.endsAt);
      }
      notify();
      return null;
    },
    snapshot() {
      return { state: snapshot.state, recent: [...snapshot.recent] };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      if (snapshot.state.length === 0) return;
      mutated = true;
      const now = Date.now();
      if (snapshot.state.status === "idle" || snapshot.state.status === "ended") {
        snapshot = {
          ...snapshot,
          recent: addRecentLength(snapshot.recent, snapshot.state.length),
        };
      }
      snapshot = { ...snapshot, state: startTimer(snapshot.state, now) };
      if (snapshot.state.status !== "running") return;
      scheduleAlert(snapshot.state.endsAt);
      holdEnd(snapshot.state.endsAt);
      changed();
    },
    pause() {
      if (snapshot.state.status !== "running") return;
      mutated = true;
      snapshot = { ...snapshot, state: pauseTimer(snapshot.state, Date.now()) };
      clearTimeoutForEnd();
      cancelAlert();
      changed();
    },
    toggle() {
      if (snapshot.state.status === "running") this.pause();
      else this.start();
    },
    reset() {
      mutated = true;
      snapshot = { ...snapshot, state: resetTimer(snapshot.state) };
      clearTimeoutForEnd();
      cancelAlert();
      changed();
    },
    setLength(ms) {
      mutated = true;
      snapshot = { ...snapshot, state: setTimerLength(snapshot.state, ms) };
      clearTimeoutForEnd();
      cancelAlert();
      changed();
    },
    setLanguage(next) {
      language = next;
    },
  };
}
