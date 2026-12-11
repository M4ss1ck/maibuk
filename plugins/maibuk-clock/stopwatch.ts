import type { PluginClient } from "@/plugin-sdk";
import {
  markLap,
  pauseStopwatch,
  resetStopwatch,
  startStopwatch,
  type Lap,
  type StopwatchState,
} from "./time";

const STORAGE_KEY = "stopwatch";

export interface ClockStopwatch {
  load(): Promise<void>;
  snapshot(): StopwatchState;
  subscribe(listener: () => void): () => void;
  start(): void;
  pause(): void;
  toggle(): void;
  lap(): void;
  reset(): void;
}

function isTime(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function parseLap(value: unknown): Lap | null {
  if (typeof value !== "object" || value === null) return null;
  const lap = value as Record<string, unknown>;
  if (!isTime(lap.length) || !isTime(lap.total)) return null;
  return { length: lap.length, total: lap.total };
}

function parseLaps(value: unknown): Lap[] | null {
  if (!Array.isArray(value)) return null;
  const laps: Lap[] = [];
  for (const entry of value) {
    const lap = parseLap(entry);
    if (lap === null) return null;
    laps.push(lap);
  }
  return laps;
}

function parseState(value: unknown): StopwatchState {
  if (typeof value !== "object" || value === null) return { status: "idle" };
  const state = value as Record<string, unknown>;
  if (state.status === "idle") return { status: "idle" };
  const laps = parseLaps(state.laps);
  if (laps === null) return { status: "idle" };
  if (state.status === "paused") {
    return isTime(state.banked)
      ? { status: "paused", banked: state.banked, laps }
      : { status: "idle" };
  }
  if (state.status === "running") {
    if (!isTime(state.startedAt) || !isTime(state.banked)) return { status: "idle" };
    return { status: "running", startedAt: state.startedAt, banked: state.banked, laps };
  }
  return { status: "idle" };
}

export function createStopwatch(client: PluginClient): ClockStopwatch {
  let state: StopwatchState = { status: "idle" };
  let loaded = false;
  let mutated = false;
  const listeners = new Set<() => void>();

  async function persist(): Promise<void> {
    try {
      await client.storage.set({ key: STORAGE_KEY, value: state });
    } catch {}
  }

  function notify(): void {
    for (const listener of [...listeners]) listener();
  }

  function changed(): void {
    void persist();
    notify();
  }

  return {
    async load() {
      if (loaded) return;
      loaded = true;
      let stored: unknown;
      try {
        stored = await client.storage.get({ key: STORAGE_KEY });
      } catch {
        return;
      }
      if (mutated) return;
      state = parseState(stored);
      notify();
    },
    snapshot() {
      return state.status === "idle" ? { status: "idle" } : { ...state, laps: [...state.laps] };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      if (state.status === "running") return;
      mutated = true;
      state = startStopwatch(state, Date.now());
      changed();
    },
    pause() {
      if (state.status !== "running") return;
      mutated = true;
      state = pauseStopwatch(state, Date.now());
      changed();
    },
    toggle() {
      if (state.status === "running") this.pause();
      else this.start();
    },
    lap() {
      if (state.status !== "running") return;
      mutated = true;
      state = markLap(state, Date.now());
      changed();
    },
    reset() {
      mutated = true;
      state = resetStopwatch();
      changed();
    },
  };
}
