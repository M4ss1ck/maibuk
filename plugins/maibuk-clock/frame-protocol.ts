import type { PluginClient } from "@/plugin-sdk";
import type { Alarm, AlarmInput, ClockAlarms } from "./alarms";
import { isValidPomodoroSettings, type PomodoroSettings } from "./cycle";
import { type ClockHourCycle, type HourCycle, isHourCycle } from "./hour-cycle";
import { catalogFor, type ClockKey } from "./i18n";
import type { ClockPomodoro, PomodoroSnapshot } from "./pomodoro";
import type { ClockStopwatch } from "./stopwatch";
import { type ClockTab, type ClockTabState, isClockTab } from "./tab";
import type { ClockTimer, TimerSnapshot } from "./timer";
import { MAX_TIMER_LENGTH_MS, type StopwatchState } from "./time";

export interface FrameLabelsMessage {
  kind: "labels";
  language: string;
  labels: Record<ClockKey, string>;
}

export interface FrameNotificationStatus {
  permission: string;
  canScheduleWhileClosed: boolean;
  exactTiming: boolean;
}

export interface FrameStateMessage {
  kind: "state";
  timer: TimerSnapshot;
  pomodoro: PomodoroSnapshot;
  stopwatch: StopwatchState;
  alarms: Alarm[];
  notifications: FrameNotificationStatus | null;
  tab: ClockTab;
  hourCycle: HourCycle;
}

export type WorkerToFrameMessage =
  | FrameLabelsMessage
  | FrameStateMessage
  | { kind: "pomodoro.openSettings" };

export type FrameToWorkerMessage =
  | { kind: "timer.start" }
  | { kind: "timer.pause" }
  | { kind: "timer.reset" }
  | { kind: "timer.setLength"; length: number }
  | { kind: "pomodoro.start" }
  | { kind: "pomodoro.pause" }
  | { kind: "pomodoro.skip" }
  | { kind: "pomodoro.reset" }
  | { kind: "pomodoro.setSettings"; settings: PomodoroSettings }
  | { kind: "stopwatch.start" }
  | { kind: "stopwatch.pause" }
  | { kind: "stopwatch.lap" }
  | { kind: "stopwatch.reset" }
  | { kind: "alarm.add"; input: AlarmInput }
  | { kind: "alarm.edit"; id: string; input: AlarmInput }
  | { kind: "alarm.setEnabled"; id: string; enabled: boolean }
  | { kind: "alarm.remove"; id: string }
  | { kind: "notifications.allow" }
  | { kind: "tab.select"; tab: ClockTab }
  | { kind: "hourCycle.set"; hourCycle: HourCycle }
  | { kind: "closed" };

function isClockField(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
}

function alarmInput(value: unknown): AlarmInput | null {
  if (typeof value !== "object" || value === null) return null;
  const input = value as Record<string, unknown>;
  const { hour, minute, label, weekdays } = input;
  if (!isClockField(hour, 23) || !isClockField(minute, 59)) return null;
  if (typeof label !== "string") return null;
  if (!Array.isArray(weekdays) || !weekdays.every((day) => isClockField(day, 6))) return null;
  return { hour, minute, label, weekdays: [...new Set(weekdays)].sort((a, b) => a - b) };
}

export interface SettingsRequest {
  request(): void;
  take(): boolean;
  subscribe(listener: () => void): () => void;
}

export function createSettingsRequest(): SettingsRequest {
  let pending = false;
  const listeners = new Set<() => void>();
  return {
    request() {
      pending = true;
      for (const listener of listeners) listener();
    },
    take() {
      const value = pending;
      pending = false;
      return value;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function connectClockFrame(
  port: MessagePort,
  deps: {
    client: PluginClient;
    timer: ClockTimer;
    pomodoro: ClockPomodoro;
    stopwatch: ClockStopwatch;
    alarms: ClockAlarms;
    tab: ClockTabState;
    hourCycle: ClockHourCycle;
    settingsRequest: SettingsRequest;
  }
): () => void {
  const { client, timer, pomodoro, stopwatch, alarms, tab, hourCycle, settingsRequest } = deps;
  let disposed = false;
  let labelsSent = false;
  let language = "en";
  let notifications: FrameNotificationStatus | null = null;
  const unsubscribes: (() => void | Promise<void>)[] = [];

  function post(message: WorkerToFrameMessage): void {
    if (disposed) return;
    port.postMessage(message);
  }

  function sendLabels(): void {
    post({
      kind: "labels",
      language,
      labels: { ...catalogFor(language) },
    });
    labelsSent = true;
    sendSettingsRequest();
  }

  function sendSettingsRequest(): void {
    if (disposed || !labelsSent) return;
    if (!settingsRequest.take()) return;
    post({ kind: "pomodoro.openSettings" });
  }

  function sendState(): void {
    post({
      kind: "state",
      timer: timer.snapshot(),
      pomodoro: pomodoro.snapshot(),
      stopwatch: stopwatch.snapshot(),
      alarms: alarms.snapshot(),
      notifications,
      tab: tab.snapshot(),
      hourCycle: hourCycle.snapshot(),
    });
  }

  function applyLanguage(next: string): void {
    language = next;
    sendLabels();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    port.onmessage = null;
    for (const unsubscribe of unsubscribes.splice(0)) void unsubscribe();
    try {
      port.close();
    } catch {}
  }

  function handle(value: unknown): void {
    if (disposed || typeof value !== "object" || value === null) return;
    const kind = (value as { kind?: unknown }).kind;
    switch (kind) {
      case "timer.start":
        timer.start();
        return;
      case "timer.pause":
        timer.pause();
        return;
      case "timer.reset":
        timer.reset();
        return;
      case "timer.setLength": {
        const { length } = value as { length: unknown };
        if (typeof length !== "number" || !Number.isFinite(length) || length < 0) return;
        if (length > MAX_TIMER_LENGTH_MS) return;
        timer.setLength(length);
        return;
      }
      case "pomodoro.start":
        pomodoro.start();
        return;
      case "pomodoro.pause":
        pomodoro.pause();
        return;
      case "pomodoro.skip":
        pomodoro.skip();
        return;
      case "pomodoro.reset":
        pomodoro.reset();
        return;
      case "pomodoro.setSettings": {
        const { settings } = value as { settings: unknown };
        if (!isValidPomodoroSettings(settings)) return;
        pomodoro.setSettings({
          pomodoroMinutes: settings.pomodoroMinutes,
          shortBreakMinutes: settings.shortBreakMinutes,
          longBreakMinutes: settings.longBreakMinutes,
          longBreakEvery: settings.longBreakEvery,
          autoStartBreaks: settings.autoStartBreaks,
          autoStartPomodoros: settings.autoStartPomodoros,
        });
        return;
      }
      case "stopwatch.start":
        stopwatch.start();
        return;
      case "stopwatch.pause":
        stopwatch.pause();
        return;
      case "stopwatch.lap":
        stopwatch.lap();
        return;
      case "stopwatch.reset":
        stopwatch.reset();
        return;
      case "alarm.add": {
        const { input } = value as { input: unknown };
        const checked = alarmInput(input);
        if (checked !== null) alarms.add(checked);
        return;
      }
      case "alarm.edit": {
        const { id, input } = value as { id: unknown; input: unknown };
        const checked = alarmInput(input);
        if (typeof id === "string" && checked !== null) alarms.edit(id, checked);
        return;
      }
      case "alarm.setEnabled": {
        const { id, enabled } = value as { id: unknown; enabled: unknown };
        if (typeof id === "string" && typeof enabled === "boolean") {
          alarms.setEnabled(id, enabled);
        }
        return;
      }
      case "alarm.remove": {
        const { id } = value as { id: unknown };
        if (typeof id === "string") alarms.remove(id);
        return;
      }
      case "notifications.allow":
        void client.notifications
          .requestSystemPermission()
          .then(() => client.notifications.systemStatus())
          .then((status) => {
            notifications = status;
            sendState();
          })
          .catch(() => {});
        return;
      case "tab.select": {
        const { tab: next } = value as { tab: unknown };
        if (isClockTab(next)) tab.select(next);
        return;
      }
      case "hourCycle.set": {
        const { hourCycle: next } = value as { hourCycle: unknown };
        if (isHourCycle(next)) hourCycle.set(next);
        return;
      }
      case "closed":
        dispose();
        return;
      default:
        return;
    }
  }

  port.onmessage = (event: MessageEvent) => handle(event.data);
  port.start();

  unsubscribes.push(
    timer.subscribe(sendState),
    pomodoro.subscribe(sendState),
    stopwatch.subscribe(sendState),
    alarms.subscribe(sendState),
    tab.subscribe(sendState),
    hourCycle.subscribe(sendState),
    settingsRequest.subscribe(sendSettingsRequest)
  );
  sendState();

  void client.language
    .get()
    .then((value) => applyLanguage(value.language))
    .catch(() => {});

  void client
    .on("language.changed", (payload) => applyLanguage(payload.language))
    .then((unsubscribe) => {
      if (disposed) void unsubscribe();
      else unsubscribes.push(unsubscribe);
    })
    .catch(() => {});

  void client.notifications
    .systemStatus()
    .then((status) => {
      notifications = status;
      sendState();
    })
    .catch(() => {});

  return dispose;
}
