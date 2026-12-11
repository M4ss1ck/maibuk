import type { PluginClient } from "@/plugin-sdk";

export const CLOCK_TABS = ["pomodoro", "timer", "stopwatch", "alarms"] as const;

export type ClockTab = (typeof CLOCK_TABS)[number];

export const DEFAULT_CLOCK_TAB: ClockTab = "pomodoro";

const STORAGE_KEY = "tab";

export function isClockTab(value: unknown): value is ClockTab {
  return typeof value === "string" && (CLOCK_TABS as readonly string[]).includes(value);
}

export interface ClockTabState {
  load(): Promise<void>;
  snapshot(): ClockTab;
  subscribe(listener: () => void): () => void;
  select(tab: ClockTab): void;
}

export function createClockTab(client: PluginClient): ClockTabState {
  let tab: ClockTab = DEFAULT_CLOCK_TAB;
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
      if (mutated || !isClockTab(stored) || stored === tab) return;
      tab = stored;
      notify();
    },
    snapshot() {
      return tab;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    select(next) {
      mutated = true;
      void client.storage.set({ key: STORAGE_KEY, value: next }).catch(() => {});
      if (next === tab) return;
      tab = next;
      notify();
    },
  };
}
