export type TimerState =
  | { status: "idle"; length: number }
  | { status: "running"; length: number; endsAt: number }
  | { status: "paused"; length: number; remaining: number }
  | { status: "ended"; length: number; endedAt: number };

const MS_PER_SECOND = 1_000;
export const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const SECONDS_PER_HOUR = SECONDS_PER_MINUTE * MINUTES_PER_HOUR;
const HOURS_PER_DAY = 24;
const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR;
const MAX_HOURS = 99;
const MAX_MINUTES = 59;
const MAX_SECONDS = 59;
const RECENT_LIMIT = 3;

export function startTimer(state: TimerState, now: number): TimerState {
  if (state.status === "running") return state;
  const remaining = state.status === "paused" ? state.remaining : state.length;
  return { status: "running", length: state.length, endsAt: now + remaining };
}

export function pauseTimer(state: TimerState, now: number): TimerState {
  if (state.status !== "running") return state;
  return { status: "paused", length: state.length, remaining: Math.max(0, state.endsAt - now) };
}

export function resetTimer(state: TimerState): TimerState {
  return { status: "idle", length: state.length };
}

export function setTimerLength(_state: TimerState, length: number): TimerState {
  return { status: "idle", length };
}

export function remainingMs(state: TimerState, now: number): number {
  switch (state.status) {
    case "running":
      return Math.max(0, state.endsAt - now);
    case "paused":
      return state.remaining;
    case "idle":
      return state.length;
    case "ended":
      return 0;
  }
}

export interface ReconcileResult {
  state: TimerState;
  endedAt: number | null;
}

export function reconcileTimer(state: TimerState, now: number): ReconcileResult {
  if (state.status !== "running" || state.endsAt > now) return { state, endedAt: null };
  return {
    state: { status: "ended", length: state.length, endedAt: state.endsAt },
    endedAt: state.endsAt,
  };
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : `${value}`;
}

export interface Lap {
  length: number;
  total: number;
}

export type StopwatchState =
  | { status: "idle" }
  | { status: "running"; startedAt: number; banked: number; laps: Lap[] }
  | { status: "paused"; banked: number; laps: Lap[] };

export function startStopwatch(state: StopwatchState, now: number): StopwatchState {
  if (state.status === "running") return state;
  const banked = state.status === "paused" ? state.banked : 0;
  const laps = state.status === "paused" ? state.laps : [];
  return { status: "running", startedAt: now, banked, laps };
}

export function pauseStopwatch(state: StopwatchState, now: number): StopwatchState {
  if (state.status !== "running") return state;
  return {
    status: "paused",
    banked: state.banked + Math.max(0, now - state.startedAt),
    laps: state.laps,
  };
}

export function resetStopwatch(): StopwatchState {
  return { status: "idle" };
}

export function elapsedMs(state: StopwatchState, now: number): number {
  switch (state.status) {
    case "running":
      return state.banked + Math.max(0, now - state.startedAt);
    case "paused":
      return state.banked;
    case "idle":
      return 0;
  }
}

export function markLap(state: StopwatchState, now: number): StopwatchState {
  if (state.status !== "running") return state;
  const previous = state.laps[state.laps.length - 1]?.total ?? 0;
  const total = Math.max(previous, elapsedMs(state, now));
  return { ...state, laps: [...state.laps, { length: total - previous, total }] };
}

export function formatElapsed(ms: number): string {
  return formatWholeSeconds(Math.floor(ms / MS_PER_SECOND));
}

function ceilSeconds(ms: number): number {
  return Math.ceil(ms / MS_PER_SECOND);
}

function formatWholeSeconds(total: number): string {
  const seconds = total % SECONDS_PER_MINUTE;
  const minutes = Math.floor(total / SECONDS_PER_MINUTE) % MINUTES_PER_HOUR;
  const hours = Math.floor(total / SECONDS_PER_HOUR);
  if (hours === 0) return `${minutes}:${pad2(seconds)}`;
  return `${hours}:${pad2(minutes)}:${pad2(seconds)}`;
}

export function formatDuration(ms: number): string {
  return formatWholeSeconds(ceilSeconds(ms));
}

export interface DurationParts {
  hours: number;
  minutes: number;
  seconds: number;
}

function clamp(value: number, max: number): number {
  return Math.min(Math.max(value, 0), max);
}

export function splitDuration(ms: number): DurationParts {
  const total = Math.max(0, ceilSeconds(ms));
  return {
    hours: clamp(Math.floor(total / SECONDS_PER_HOUR), MAX_HOURS),
    minutes: Math.floor(total / SECONDS_PER_MINUTE) % MINUTES_PER_HOUR,
    seconds: total % SECONDS_PER_MINUTE,
  };
}

export function joinDuration(parts: DurationParts): number {
  const hours = clamp(parts.hours, MAX_HOURS);
  const minutes = clamp(parts.minutes, MAX_MINUTES);
  const seconds = clamp(parts.seconds, MAX_SECONDS);
  return Math.round(hours * MS_PER_HOUR + minutes * MS_PER_MINUTE + seconds * MS_PER_SECOND);
}

export const MAX_TIMER_LENGTH_MS = joinDuration({
  hours: MAX_HOURS,
  minutes: MAX_MINUTES,
  seconds: MAX_SECONDS,
});

export function formatClockTime(
  epochMs: number,
  offsetMinutes: number,
  hourCycle: 12 | 24
): string {
  const localMs = epochMs - offsetMinutes * MS_PER_MINUTE;
  const minutesOfDay =
    ((Math.floor(localMs / MS_PER_MINUTE) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hours = Math.floor(minutesOfDay / MINUTES_PER_HOUR);
  const minutes = minutesOfDay % MINUTES_PER_HOUR;
  if (hourCycle === 24) return `${pad2(hours)}:${pad2(minutes)}`;
  const hours12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hours12}:${pad2(minutes)} ${hours < 12 ? "AM" : "PM"}`;
}

export function addRecentLength(recent: readonly number[], length: number): number[] {
  const next: number[] = [];
  for (const value of [length, ...recent]) {
    if (next.length < RECENT_LIMIT && !next.includes(value)) next.push(value);
  }
  return next;
}

export type OffsetAt = (epochMs: number) => number;

export interface AlarmTime {
  hour: number;
  minute: number;
  weekdays: readonly number[];
}

const MS_PER_DAY = 86_400_000;
const ALARM_SEARCH_DAYS = 9;
const PROBE_STEP_MS = 6 * MS_PER_HOUR;
const PROBE_STEPS = 4;
const EPOCH_WEEKDAY = 4;
const DAYS_PER_WEEK = 7;

interface OffsetProbe {
  at: number;
  offset: number;
}

function localMsAt(epochMs: number, offsetAt: OffsetAt): number {
  return epochMs - offsetAt(epochMs) * MS_PER_MINUTE;
}

function weekdayOf(localMs: number): number {
  const day = Math.floor(localMs / MS_PER_DAY) % DAYS_PER_WEEK;
  return (day + DAYS_PER_WEEK + EPOCH_WEEKDAY) % DAYS_PER_WEEK;
}

function probeOffsets(wallMs: number, offsetAt: OffsetAt): OffsetProbe[] {
  const probes: OffsetProbe[] = [];
  for (let step = -PROBE_STEPS; step <= PROBE_STEPS; step++) {
    const at = wallMs + step * PROBE_STEP_MS;
    probes.push({ at, offset: offsetAt(at) });
  }
  return probes;
}

function jumpAt(before: number, after: number, offsetAt: OffsetAt): number {
  const offset = offsetAt(after);
  let low = before;
  let high = after;
  while (high - low > 1) {
    const middle = low + Math.floor((high - low) / 2);
    if (offsetAt(middle) === offset) high = middle;
    else low = middle;
  }
  return high;
}

function occurrenceOn(wallMs: number, offsetAt: OffsetAt): number | null {
  const probes = probeOffsets(wallMs, offsetAt);
  let earliest: number | null = null;
  for (const { offset } of probes) {
    const instant = wallMs + offset * MS_PER_MINUTE;
    if (offsetAt(instant) !== offset) continue;
    if (earliest === null || instant < earliest) earliest = instant;
  }
  if (earliest !== null) return earliest;
  let previous: OffsetProbe | null = null;
  for (const probe of probes) {
    if (previous !== null && probe.offset < previous.offset) {
      const jump = jumpAt(previous.at, probe.at, offsetAt);
      if (localMsAt(jump - 1, offsetAt) < wallMs && localMsAt(jump, offsetAt) >= wallMs)
        return jump;
    }
    previous = probe;
  }
  return null;
}

export function nextAlarmAt(alarm: AlarmTime, now: number, offsetAt: OffsetAt): number {
  const todayStartMs = Math.floor(localMsAt(now, offsetAt) / MS_PER_DAY) * MS_PER_DAY;
  const minuteOfDay = alarm.hour * MINUTES_PER_HOUR + alarm.minute;
  for (let day = 0; day < ALARM_SEARCH_DAYS; day++) {
    const wallMs = todayStartMs + day * MS_PER_DAY + minuteOfDay * MS_PER_MINUTE;
    if (alarm.weekdays.length > 0 && !alarm.weekdays.includes(weekdayOf(wallMs))) continue;
    const occurrence = occurrenceOn(wallMs, offsetAt);
    if (occurrence !== null && occurrence > now) return occurrence;
  }
  throw new Error("nextAlarmAt: no occurrence within the search window");
}

export const localOffsetAt: OffsetAt = (t) => new Date(t).getTimezoneOffset();
