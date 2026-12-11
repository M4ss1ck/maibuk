import type { PluginClient } from "@/plugin-sdk";

export type HourCycle = 12 | 24;

export const DEFAULT_HOUR_CYCLE: HourCycle = 24;

const STORAGE_KEY = "hourCycle";

export function isHourCycle(value: unknown): value is HourCycle {
  return value === 12 || value === 24;
}

export interface ClockHourCycle {
  load(): Promise<void>;
  snapshot(): HourCycle;
  subscribe(listener: () => void): () => void;
  set(next: HourCycle): void;
}

export function createHourCycle(client: PluginClient): ClockHourCycle {
  let hourCycle: HourCycle = DEFAULT_HOUR_CYCLE;
  let loaded = false;
  let mutated = false;
  const listeners = new Set<() => void>();

  function notify(): void {
    for (const listener of [...listeners]) listener();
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
      if (mutated || !isHourCycle(stored) || stored === hourCycle) return;
      hourCycle = stored;
      notify();
    },
    snapshot() {
      return hourCycle;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(next) {
      mutated = true;
      void client.storage.set({ key: STORAGE_KEY, value: next }).catch(() => {});
      if (next === hourCycle) return;
      hourCycle = next;
      notify();
    },
  };
}
