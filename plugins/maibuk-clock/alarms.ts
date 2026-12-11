import type { PluginClient } from "@/plugin-sdk";
import { DEFAULT_HOUR_CYCLE, type HourCycle } from "./hour-cycle";
import { translate } from "./i18n";
import { formatClockTime, localOffsetAt, nextAlarmAt, type OffsetAt } from "./time";

export const ALARM_SCHEDULE_CAP = 18;

const STORAGE_KEY = "alarms";

const ZONE_CHECK_MS = 60_000;

const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const DAYS_PER_WEEK = 7;

export interface Alarm {
  id: string;
  hour: number;
  minute: number;
  label: string;
  weekdays: number[];
  enabled: boolean;
  nextAt: number | null;
}

export interface AlarmInput {
  hour: number;
  minute: number;
  label: string;
  weekdays: number[];
}

export function alarmNotificationId(id: string): string {
  return `alarm:${id}`;
}

export interface MissedAlarm {
  alarm: Alarm;
  at: number;
}

export interface ClockAlarms {
  load(): Promise<MissedAlarm[]>;
  snapshot(): Alarm[];
  subscribe(listener: () => void): () => void;
  add(input: AlarmInput): Alarm;
  edit(id: string, input: AlarmInput): void;
  setEnabled(id: string, enabled: boolean): void;
  remove(id: string): void;
  setLanguage(language: string): void;
  setHourCycle(next: HourCycle): void;
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function isClockField(value: unknown, max: number): value is number {
  return isInteger(value) && value >= 0 && value <= max;
}

function parseAlarm(value: unknown): Alarm | null {
  if (typeof value !== "object" || value === null) return null;
  const alarm = value as Record<string, unknown>;
  const { id, hour, minute, label, weekdays, enabled, nextAt } = alarm;
  if (typeof id !== "string" || id === "") return null;
  if (!isClockField(hour, HOURS_PER_DAY - 1) || !isClockField(minute, MINUTES_PER_HOUR - 1))
    return null;
  if (typeof label !== "string") return null;
  if (!Array.isArray(weekdays) || !weekdays.every((day) => isClockField(day, DAYS_PER_WEEK - 1)))
    return null;
  if (typeof enabled !== "boolean") return null;
  if (nextAt !== null && !(typeof nextAt === "number" && Number.isFinite(nextAt))) return null;
  return { id, hour, minute, label, weekdays: [...weekdays], enabled, nextAt };
}

function parseStored(value: unknown): Alarm[] {
  if (!Array.isArray(value)) return [];
  const alarms: Alarm[] = [];
  for (const entry of value) {
    const alarm = parseAlarm(entry);
    if (alarm !== null) alarms.push(alarm);
  }
  return alarms;
}

function copy(alarm: Alarm): Alarm {
  return { ...alarm, weekdays: [...alarm.weekdays] };
}

function wholeInput(input: AlarmInput): AlarmInput {
  const whole = (value: number, max: number) =>
    Math.min(max, Math.max(0, Math.trunc(Number.isFinite(value) ? value : 0)));
  return {
    ...input,
    hour: whole(input.hour, HOURS_PER_DAY - 1),
    minute: whole(input.minute, MINUTES_PER_HOUR - 1),
  };
}

function randomAlarmId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createAlarms(
  client: PluginClient,
  offsetAt: OffsetAt = localOffsetAt
): ClockAlarms {
  let alarms: Alarm[] = [];
  let language = "en";
  let hourCycle: HourCycle = DEFAULT_HOUR_CYCLE;
  let loaded = false;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let zoneWatch: ReturnType<typeof setInterval> | null = null;
  const scheduled = new Map<string, number>();
  const listeners = new Set<() => void>();

  async function persist(): Promise<void> {
    try {
      await client.storage.set({ key: STORAGE_KEY, value: alarms });
    } catch {}
  }

  function notify(): void {
    for (const listener of [...listeners]) listener();
  }

  function changed(): void {
    void persist();
    notify();
  }

  function reschedule(): void {
    const due = alarms.filter(
      (alarm): alarm is Alarm & { nextAt: number } => alarm.enabled && alarm.nextAt !== null
    );
    due.sort((a, b) => a.nextAt - b.nextAt);
    const keep = new Set<string>();
    for (const alarm of due.slice(0, ALARM_SCHEDULE_CAP)) {
      keep.add(alarm.id);
      const at = alarm.nextAt;
      if (scheduled.get(alarm.id) === at) continue;
      scheduled.set(alarm.id, at);
      void client.notifications
        .system({
          id: alarmNotificationId(alarm.id),
          title: alarm.label.trim() !== "" ? alarm.label : translate(language, "alarm"),
          body: formatClockTime(at, offsetAt(at), hourCycle),
          at,
        })
        .catch(() => {});
    }
    for (const id of [...scheduled.keys()]) {
      if (keep.has(id)) continue;
      scheduled.delete(id);
      void client.notifications.cancel({ id: alarmNotificationId(id) }).catch(() => {});
    }
  }

  function clearTimeoutForFiring(): void {
    if (timeout === null) return;
    clearTimeout(timeout);
    timeout = null;
  }

  function fire(): void {
    timeout = null;
    const now = Date.now();
    let fired = false;
    alarms = alarms.map((alarm) => {
      if (!alarm.enabled || alarm.nextAt === null || alarm.nextAt > now) return alarm;
      fired = true;
      if (alarm.weekdays.length === 0) return { ...alarm, enabled: false, nextAt: null };
      return { ...alarm, nextAt: nextAlarmAt(alarm, now, offsetAt) };
    });
    if (!fired) {
      holdFiring();
      return;
    }
    reschedule();
    holdFiring();
    holdZoneWatch();
    changed();
  }

  function holdFiring(): void {
    clearTimeoutForFiring();
    let soonest: number | null = null;
    for (const alarm of alarms) {
      if (!alarm.enabled || alarm.nextAt === null) continue;
      if (soonest === null || alarm.nextAt < soonest) soonest = alarm.nextAt;
    }
    if (soonest === null) return;
    timeout = setTimeout(fire, Math.max(0, soonest - Date.now()));
  }

  function clearZoneWatch(): void {
    if (zoneWatch === null) return;
    clearInterval(zoneWatch);
    zoneWatch = null;
  }

  function holdZoneWatch(): void {
    if (!alarms.some((alarm) => alarm.enabled)) {
      clearZoneWatch();
      return;
    }
    if (zoneWatch !== null) return;
    zoneWatch = setInterval(() => {
      const now = Date.now();
      let moved = false;
      alarms = alarms.map((alarm) => {
        if (!alarm.enabled || alarm.nextAt === null || alarm.nextAt <= now) return alarm;
        const next = nextAlarmAt(alarm, now, offsetAt);
        if (next === alarm.nextAt) return alarm;
        moved = true;
        return { ...alarm, nextAt: next };
      });
      if (!moved) return;
      reschedule();
      holdFiring();
      changed();
    }, ZONE_CHECK_MS);
  }

  return {
    async load() {
      if (loaded) return [];
      loaded = true;
      let stored: unknown;
      try {
        stored = await client.storage.get({ key: STORAGE_KEY });
      } catch {
        return [];
      }
      const now = Date.now();
      const early = new Set(alarms.map((alarm) => alarm.id));
      alarms = [...parseStored(stored).filter((alarm) => !early.has(alarm.id)), ...alarms];
      const missed: MissedAlarm[] = [];
      alarms = alarms.map((alarm) => {
        if (!alarm.enabled || alarm.nextAt === null || alarm.nextAt > now) return alarm;
        missed.push({ alarm: copy(alarm), at: alarm.nextAt });
        if (alarm.weekdays.length === 0) return { ...alarm, enabled: false, nextAt: null };
        return { ...alarm, nextAt: nextAlarmAt(alarm, alarm.nextAt, offsetAt) };
      });
      alarms = alarms.map((alarm) =>
        alarm.enabled ? { ...alarm, nextAt: nextAlarmAt(alarm, now, offsetAt) } : alarm
      );
      reschedule();
      holdFiring();
      holdZoneWatch();
      await persist();
      notify();
      return missed;
    },
    snapshot() {
      return alarms.map(copy);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add(raw) {
      const input = wholeInput(raw);
      const alarm: Alarm = {
        id: randomAlarmId(),
        hour: input.hour,
        minute: input.minute,
        label: input.label,
        weekdays: [...input.weekdays],
        enabled: true,
        nextAt: nextAlarmAt(input, Date.now(), offsetAt),
      };
      alarms = [...alarms, alarm];
      reschedule();
      holdFiring();
      holdZoneWatch();
      changed();
      return copy(alarm);
    },
    edit(id, raw) {
      if (!alarms.some((alarm) => alarm.id === id)) return;
      const input = wholeInput(raw);
      const now = Date.now();
      alarms = alarms.map((alarm) =>
        alarm.id !== id
          ? alarm
          : {
              ...alarm,
              hour: input.hour,
              minute: input.minute,
              label: input.label,
              weekdays: [...input.weekdays],
              nextAt: alarm.enabled ? nextAlarmAt(input, now, offsetAt) : null,
            }
      );
      reschedule();
      holdFiring();
      holdZoneWatch();
      changed();
    },
    setEnabled(id, enabled) {
      const current = alarms.find((alarm) => alarm.id === id);
      if (current === undefined || current.enabled === enabled) return;
      const now = Date.now();
      alarms = alarms.map((alarm) =>
        alarm.id !== id
          ? alarm
          : { ...alarm, enabled, nextAt: enabled ? nextAlarmAt(alarm, now, offsetAt) : null }
      );
      reschedule();
      holdFiring();
      holdZoneWatch();
      changed();
    },
    remove(id) {
      if (!alarms.some((alarm) => alarm.id === id)) return;
      alarms = alarms.filter((alarm) => alarm.id !== id);
      reschedule();
      holdFiring();
      holdZoneWatch();
      changed();
    },
    setLanguage(next) {
      language = next;
    },
    setHourCycle(next) {
      if (next === hourCycle) return;
      hourCycle = next;
      scheduled.clear();
      reschedule();
    },
  };
}
