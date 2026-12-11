import { MS_PER_MINUTE } from "./time";

const MS_PER_DAY = 86_400_000;

export type Phase = "pomodoro" | "shortBreak" | "longBreak";

export interface PomodoroSettings {
  pomodoroMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakEvery: number;
  autoStartBreaks: boolean;
  autoStartPomodoros: boolean;
}

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  pomodoroMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  autoStartBreaks: false,
  autoStartPomodoros: false,
};

export const POMODORO_LIMITS = {
  minutes: { min: 1, max: 99 },
  longBreakEvery: { min: 1, max: 12 },
};

export function isWholeNumberIn(
  value: unknown,
  range: { min: number; max: number }
): value is number {
  return (
    typeof value === "number" && Number.isInteger(value) && value >= range.min && value <= range.max
  );
}

export function isValidPomodoroSettings(value: unknown): value is PomodoroSettings {
  if (typeof value !== "object" || value === null) return false;
  const settings = value as Record<string, unknown>;
  return (
    isWholeNumberIn(settings.pomodoroMinutes, POMODORO_LIMITS.minutes) &&
    isWholeNumberIn(settings.shortBreakMinutes, POMODORO_LIMITS.minutes) &&
    isWholeNumberIn(settings.longBreakMinutes, POMODORO_LIMITS.minutes) &&
    isWholeNumberIn(settings.longBreakEvery, POMODORO_LIMITS.longBreakEvery) &&
    typeof settings.autoStartBreaks === "boolean" &&
    typeof settings.autoStartPomodoros === "boolean"
  );
}

export type CycleState = { phase: Phase; pomodoro: number } & (
  | { status: "idle" }
  | { status: "running"; endsAt: number }
  | { status: "paused"; remaining: number }
  | { status: "ended"; endedAt: number }
);

export const INITIAL_CYCLE: CycleState = { phase: "pomodoro", pomodoro: 1, status: "idle" };

export function phaseLength(phase: Phase, settings: PomodoroSettings): number {
  switch (phase) {
    case "pomodoro":
      return settings.pomodoroMinutes * MS_PER_MINUTE;
    case "shortBreak":
      return settings.shortBreakMinutes * MS_PER_MINUTE;
    case "longBreak":
      return settings.longBreakMinutes * MS_PER_MINUTE;
  }
}

export function nextPhase(
  state: CycleState,
  settings: PomodoroSettings
): { phase: Phase; pomodoro: number } {
  switch (state.phase) {
    case "pomodoro":
      return state.pomodoro >= settings.longBreakEvery
        ? { phase: "longBreak", pomodoro: state.pomodoro }
        : { phase: "shortBreak", pomodoro: state.pomodoro };
    case "shortBreak":
      return { phase: "pomodoro", pomodoro: state.pomodoro + 1 };
    case "longBreak":
      return { phase: "pomodoro", pomodoro: 1 };
  }
}

export function startCycle(state: CycleState, settings: PomodoroSettings, now: number): CycleState {
  if (state.status === "running") return state;
  if (state.status === "paused") {
    return {
      phase: state.phase,
      pomodoro: state.pomodoro,
      status: "running",
      endsAt: now + state.remaining,
    };
  }
  if (state.status === "ended") {
    const { phase, pomodoro } = nextPhase(state, settings);
    return { phase, pomodoro, status: "running", endsAt: now + phaseLength(phase, settings) };
  }
  return {
    phase: state.phase,
    pomodoro: state.pomodoro,
    status: "running",
    endsAt: now + phaseLength(state.phase, settings),
  };
}

export function pauseCycle(state: CycleState, now: number): CycleState {
  if (state.status !== "running") return state;
  return {
    phase: state.phase,
    pomodoro: state.pomodoro,
    status: "paused",
    remaining: Math.max(0, state.endsAt - now),
  };
}

export function advanceCycle(
  state: CycleState,
  settings: PomodoroSettings,
  now: number
): CycleState {
  const { phase, pomodoro } = nextPhase(state, settings);
  const autoStart = phase === "pomodoro" ? settings.autoStartPomodoros : settings.autoStartBreaks;
  if (!autoStart) return { phase, pomodoro, status: "idle" };
  return { phase, pomodoro, status: "running", endsAt: now + phaseLength(phase, settings) };
}

export function reconcileCycle(
  state: CycleState,
  now: number
): { state: CycleState; ended: { phase: Phase; endedAt: number } | null } {
  if (state.status !== "running" || state.endsAt > now) return { state, ended: null };
  return {
    state: {
      phase: state.phase,
      pomodoro: state.pomodoro,
      status: "ended",
      endedAt: state.endsAt,
    },
    ended: { phase: state.phase, endedAt: state.endsAt },
  };
}

export function resetCycle(): CycleState {
  return INITIAL_CYCLE;
}

export function remainingCycleMs(
  state: CycleState,
  settings: PomodoroSettings,
  now: number
): number {
  switch (state.status) {
    case "idle":
      return phaseLength(state.phase, settings);
    case "running":
      return Math.max(0, state.endsAt - now);
    case "paused":
      return state.remaining;
    case "ended":
      return 0;
  }
}

export interface TodayCount {
  day: number;
  count: number;
}

export function dayNumber(now: number, offsetMinutes: number): number {
  return Math.floor((now - offsetMinutes * MS_PER_MINUTE) / MS_PER_DAY);
}

export function todayCount(today: TodayCount, now: number, offsetMinutes: number): number {
  return today.day === dayNumber(now, offsetMinutes) ? today.count : 0;
}

export function addPomodoro(today: TodayCount, now: number, offsetMinutes: number): TodayCount {
  const day = dayNumber(now, offsetMinutes);
  return { day, count: today.day === day ? today.count + 1 : 1 };
}
