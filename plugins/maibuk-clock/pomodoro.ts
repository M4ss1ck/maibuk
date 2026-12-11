import type { PluginClient } from "@/plugin-sdk";
import {
  addPomodoro,
  advanceCycle,
  DEFAULT_POMODORO_SETTINGS,
  INITIAL_CYCLE,
  isWholeNumberIn,
  pauseCycle,
  POMODORO_LIMITS,
  reconcileCycle,
  resetCycle,
  startCycle,
  type CycleState,
  type Phase,
  type PomodoroSettings,
  type TodayCount,
} from "./cycle";
import { translate } from "./i18n";

const STORAGE_KEY = "pomodoro";

const POMODORO_ALERT_ID_PREFIX = "pomodoro-";

export interface PomodoroSnapshot {
  state: CycleState;
  settings: PomodoroSettings;
  today: TodayCount;
}

export interface ClockPomodoro {
  load(): Promise<{ phase: Phase; endedAt: number } | null>;
  snapshot(): PomodoroSnapshot;
  subscribe(listener: () => void): () => void;
  start(): void;
  pause(): void;
  toggle(): void;
  skip(): void;
  reset(): void;
  setSettings(patch: Partial<PomodoroSettings>): void;
  setLanguage(language: string): void;
}

const DEFAULT_TODAY: TodayCount = { day: 0, count: 0 };

const DEFAULT_SNAPSHOT: PomodoroSnapshot = {
  state: INITIAL_CYCLE,
  settings: DEFAULT_POMODORO_SETTINGS,
  today: DEFAULT_TODAY,
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPhase(value: unknown): value is Phase {
  return value === "pomodoro" || value === "shortBreak" || value === "longBreak";
}

function isPomodoroNumber(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value) && value >= 1;
}

function parseState(value: unknown): CycleState | null {
  if (typeof value !== "object" || value === null) return null;
  const state = value as Record<string, unknown>;
  const { phase, pomodoro } = state;
  if (!isPhase(phase) || !isPomodoroNumber(pomodoro)) return null;
  const base = { phase, pomodoro };
  if (state.status === "idle") return { ...base, status: "idle" };
  if (state.status === "running") {
    return isFiniteNumber(state.endsAt) && state.endsAt >= 0
      ? { ...base, status: "running", endsAt: state.endsAt }
      : null;
  }
  if (state.status === "paused") {
    return isFiniteNumber(state.remaining) && state.remaining >= 0
      ? { ...base, status: "paused", remaining: state.remaining }
      : null;
  }
  if (state.status === "ended") {
    return isFiniteNumber(state.endedAt)
      ? { ...base, status: "ended", endedAt: state.endedAt }
      : null;
  }
  return null;
}

function parseSettings(value: unknown): PomodoroSettings {
  const { minutes, longBreakEvery } = POMODORO_LIMITS;
  const stored =
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  return {
    pomodoroMinutes: isWholeNumberIn(stored.pomodoroMinutes, minutes)
      ? stored.pomodoroMinutes
      : DEFAULT_POMODORO_SETTINGS.pomodoroMinutes,
    shortBreakMinutes: isWholeNumberIn(stored.shortBreakMinutes, minutes)
      ? stored.shortBreakMinutes
      : DEFAULT_POMODORO_SETTINGS.shortBreakMinutes,
    longBreakMinutes: isWholeNumberIn(stored.longBreakMinutes, minutes)
      ? stored.longBreakMinutes
      : DEFAULT_POMODORO_SETTINGS.longBreakMinutes,
    longBreakEvery: isWholeNumberIn(stored.longBreakEvery, longBreakEvery)
      ? stored.longBreakEvery
      : DEFAULT_POMODORO_SETTINGS.longBreakEvery,
    autoStartBreaks:
      typeof stored.autoStartBreaks === "boolean"
        ? stored.autoStartBreaks
        : DEFAULT_POMODORO_SETTINGS.autoStartBreaks,
    autoStartPomodoros:
      typeof stored.autoStartPomodoros === "boolean"
        ? stored.autoStartPomodoros
        : DEFAULT_POMODORO_SETTINGS.autoStartPomodoros,
  };
}

function parseToday(value: unknown): TodayCount {
  const stored =
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const day = isFiniteNumber(stored.day) && Number.isInteger(stored.day) ? stored.day : 0;
  const count =
    isFiniteNumber(stored.count) && Number.isInteger(stored.count) && stored.count >= 0
      ? stored.count
      : 0;
  return { day, count };
}

function parseStored(value: unknown): PomodoroSnapshot {
  if (typeof value !== "object" || value === null) {
    return {
      state: INITIAL_CYCLE,
      settings: { ...DEFAULT_POMODORO_SETTINGS },
      today: DEFAULT_TODAY,
    };
  }
  const stored = value as Record<string, unknown>;
  return {
    state: parseState(stored.state) ?? INITIAL_CYCLE,
    settings: parseSettings(stored.settings),
    today: parseToday(stored.today),
  };
}

function endBodyKey(phase: Phase): "pomodoroEnded" | "breakEnded" {
  return phase === "pomodoro" ? "pomodoroEnded" : "breakEnded";
}

export function createPomodoro(client: PluginClient): ClockPomodoro {
  let snapshot: PomodoroSnapshot = DEFAULT_SNAPSHOT;
  let language = "en";
  let loaded = false;
  let mutated = false;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  const liveAlerts = new Map<string, { phase: Phase; endsAt: number }>();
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

  function hasLiveAlert(state: CycleState & { status: "running" }): boolean {
    for (const alert of liveAlerts.values()) {
      if (alert.phase === state.phase && alert.endsAt === state.endsAt) return true;
    }
    return false;
  }

  function takeLiveAlert(phase: Phase, endsAt: number): string | null {
    for (const [id, alert] of liveAlerts) {
      if (alert.phase === phase && alert.endsAt === endsAt) {
        liveAlerts.delete(id);
        return id;
      }
    }
    return null;
  }

  function scheduleAlert(state: CycleState): void {
    if (state.status !== "running") return;
    if (hasLiveAlert(state)) return;
    cancelAlert();
    const id = `${POMODORO_ALERT_ID_PREFIX}${state.phase}-${state.endsAt}`;
    liveAlerts.set(id, { phase: state.phase, endsAt: state.endsAt });
    void client.notifications
      .system({
        id,
        title: translate(language, state.phase),
        body: translate(language, endBodyKey(state.phase)),
        at: state.endsAt,
      })
      .then((result) => {
        if (result !== null) liveAlerts.delete(id);
      })
      .catch(() => {
        liveAlerts.delete(id);
      });
  }

  function cancelAlert(): void {
    const ids = [...liveAlerts.keys()];
    liveAlerts.clear();
    for (const id of ids) void client.notifications.cancel({ id }).catch(() => {});
  }

  function holdEnd(endsAt: number): void {
    clearTimeoutForEnd();
    timeout = setTimeout(
      () => {
        timeout = null;
        const now = Date.now();
        const result = reconcileCycle(snapshot.state, now);
        if (result.ended === null) {
          if (snapshot.state.status === "running") holdEnd(snapshot.state.endsAt);
          return;
        }
        const endedAlertId = takeLiveAlert(result.ended.phase, result.ended.endedAt);
        const today =
          result.ended.phase === "pomodoro"
            ? addPomodoro(snapshot.today, now, new Date(now).getTimezoneOffset())
            : snapshot.today;
        const state = advanceCycle(result.state, snapshot.settings, now);
        snapshot = { ...snapshot, state, today };
        if (state.status === "running") {
          scheduleAlert(state);
          holdEnd(state.endsAt);
        }
        changed();
        if (endedAlertId !== null) {
          void client.notifications
            .systemStatus()
            .then((status) => {
              if (!status.exactTiming) return;
              setTimeout(() => {
                void client.notifications.cancel({ id: endedAlertId }).catch(() => {});
              }, 0);
            })
            .catch(() => {});
        }
      },
      Math.max(0, endsAt - Date.now())
    );
  }

  function followRunningPhase(): void {
    if (snapshot.state.status !== "running") return;
    scheduleAlert(snapshot.state);
    holdEnd(snapshot.state.endsAt);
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
      const result = reconcileCycle(snapshot.state, Date.now());
      if (result.ended !== null) {
        const { phase, endedAt } = result.ended;
        const today =
          phase === "pomodoro"
            ? addPomodoro(snapshot.today, endedAt, new Date(endedAt).getTimezoneOffset())
            : snapshot.today;
        snapshot = { ...snapshot, state: result.state, today };
        await persist();
        notify();
        return { phase, endedAt };
      }
      followRunningPhase();
      notify();
      return null;
    },
    snapshot() {
      return {
        state: { ...snapshot.state },
        settings: { ...snapshot.settings },
        today: { ...snapshot.today },
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      mutated = true;
      snapshot = {
        ...snapshot,
        state: startCycle(snapshot.state, snapshot.settings, Date.now()),
      };
      followRunningPhase();
      changed();
    },
    pause() {
      if (snapshot.state.status !== "running") return;
      mutated = true;
      snapshot = { ...snapshot, state: pauseCycle(snapshot.state, Date.now()) };
      clearTimeoutForEnd();
      cancelAlert();
      changed();
    },
    toggle() {
      if (snapshot.state.status === "running") this.pause();
      else this.start();
    },
    skip() {
      mutated = true;
      clearTimeoutForEnd();
      const now = Date.now();
      const { state } = snapshot;
      const started = state.status === "running" || state.status === "paused";
      const today =
        state.phase === "pomodoro" && started
          ? addPomodoro(snapshot.today, now, new Date(now).getTimezoneOffset())
          : snapshot.today;
      snapshot = {
        ...snapshot,
        state: advanceCycle(state, snapshot.settings, now),
        today,
      };
      if (snapshot.state.status === "running") followRunningPhase();
      else cancelAlert();
      changed();
    },
    reset() {
      mutated = true;
      clearTimeoutForEnd();
      cancelAlert();
      snapshot = { ...snapshot, state: resetCycle() };
      changed();
    },
    setSettings(patch) {
      mutated = true;
      snapshot = { ...snapshot, settings: { ...snapshot.settings, ...patch } };
      changed();
    },
    setLanguage(next) {
      language = next;
    },
  };
}
