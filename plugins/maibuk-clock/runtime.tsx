// biome-ignore-all lint/correctness/noComponentHookFactories: the factory builds each component once, never during a render.
import { useEffect, useState, type ComponentType } from "react";
import {
  PLUGIN_COMMAND_RUN_REQUEST,
  ui,
  type HostRequestHandler,
  type PluginClient,
} from "@/plugin-sdk";
import { translate, type ClockKey } from "./i18n";
import { createAlarms } from "./alarms";
import { POMODORO_LIMITS } from "./cycle";
import { createHourCycle, type HourCycle } from "./hour-cycle";
import { createPomodoro, type ClockPomodoro } from "./pomodoro";
import { createStopwatch, type ClockStopwatch } from "./stopwatch";
import { createClockTab } from "./tab";
import { formatClockTime } from "./time";
import { createTimer, type ClockTimer } from "./timer";
import { connectClockFrame, createSettingsRequest, type SettingsRequest } from "./frame-protocol";

export const CLOCK_PAGE_ID = "clock";

export const POMODORO_SETTINGS_ROW_ID = "pomodoro";

export const OPEN_CLOCK = "openClock";
export const TOGGLE_TIMER = "toggleTimer";
export const TOGGLE_POMODORO = "togglePomodoro";
export const SKIP_POMODORO = "skipPomodoro";
export const OPEN_POMODORO_SETTINGS = "openPomodoroSettings";
export const TOGGLE_STOPWATCH = "toggleStopwatch";
export const LAP_STOPWATCH = "lapStopwatch";

export type ClockServe = (
  client: Pick<PluginClient, "onHostRequest">,
  options: {
    pages: Record<string, ComponentType>;
    settingsRows?: Record<string, ComponentType>;
    onHostRequest?: HostRequestHandler;
  }
) => void;

function missedSentence(
  language: string,
  key: ClockKey,
  endedAt: number,
  hourCycle: HourCycle
): string {
  const time = formatClockTime(endedAt, new Date(endedAt).getTimezoneOffset(), hourCycle);
  return translate(language, key).replace("{time}", time);
}

async function reportMissed(client: PluginClient, sentences: readonly string[]): Promise<void> {
  const status = await client.notifications.systemStatus();
  if (status.permission === "granted" && status.canScheduleWhileClosed) return;
  await client.notifications.show({ variant: "info", message: sentences.join(" ") });
}

export function startClock(client: PluginClient, serve: ClockServe): Promise<void> {
  const timer = createTimer(client);
  const pomodoro = createPomodoro(client);
  const stopwatch = createStopwatch(client);
  const alarms = createAlarms(client);
  const tab = createClockTab(client);
  const hourCycle = createHourCycle(client);
  const settingsRequest = createSettingsRequest();
  let buttonPressed: boolean | null = null;
  const showPressed = (): void => {
    const pressed = pomodoro.snapshot().state.status === "running";
    if (pressed === buttonPressed) return;
    buttonPressed = pressed;
    void client.toolbar.setPressed({ button: TOGGLE_POMODORO, pressed }).catch(() => {});
  };
  pomodoro.subscribe(showPressed);
  const started = (async () => {
    await tab.load();
    await hourCycle.load();
    let language = "en";
    try {
      language = (await client.language.get()).language;
    } catch {}
    timer.setLanguage(language);
    pomodoro.setLanguage(language);
    alarms.setLanguage(language);
    alarms.setHourCycle(hourCycle.snapshot());
    const missed: string[] = [];
    const timerEndedAt = await timer.load();
    if (timerEndedAt !== null) {
      missed.push(
        missedSentence(language, "timerEndedWhileClosed", timerEndedAt, hourCycle.snapshot())
      );
    }
    const pomodoroEnd = await pomodoro.load();
    showPressed();
    if (pomodoroEnd !== null) {
      const key: ClockKey =
        pomodoroEnd.phase === "pomodoro" ? "pomodoroEndedWhileClosed" : "breakEndedWhileClosed";
      missed.push(missedSentence(language, key, pomodoroEnd.endedAt, hourCycle.snapshot()));
    }
    await stopwatch.load();
    const missedAlarms = await alarms.load();
    for (const missedAlarm of missedAlarms) {
      missed.push(missedSentence(language, "alarmMissed", missedAlarm.at, hourCycle.snapshot()));
    }
    if (missed.length === 0) return;
    try {
      await reportMissed(client, missed);
    } catch {}
  })();
  void client
    .on("language.changed", (payload) => {
      timer.setLanguage(payload.language);
      pomodoro.setLanguage(payload.language);
      alarms.setLanguage(payload.language);
    })
    .catch(() => {});
  hourCycle.subscribe(() => alarms.setHourCycle(hourCycle.snapshot()));
  let disposeFrame: (() => void) | null = null;
  client.onFrame((frame) => {
    disposeFrame?.();
    disposeFrame = connectClockFrame(frame.port, {
      client,
      timer,
      pomodoro,
      stopwatch,
      alarms,
      tab,
      hourCycle,
      settingsRequest,
    });
  });
  serve(client, {
    pages: {},
    settingsRows: { [POMODORO_SETTINGS_ROW_ID]: createPomodoroSettings(client, pomodoro) },
    onHostRequest: (method, params) =>
      handleHostRequest(client, timer, pomodoro, stopwatch, settingsRequest, method, params),
  });
  return started;
}

function handleHostRequest(
  client: PluginClient,
  timer: ClockTimer,
  pomodoro: ClockPomodoro,
  stopwatch: ClockStopwatch,
  settingsRequest: SettingsRequest,
  method: string,
  params: unknown
): unknown {
  if (method === "health.check") return "pong";
  if (method === PLUGIN_COMMAND_RUN_REQUEST)
    return runClockCommand(client, timer, pomodoro, stopwatch, settingsRequest, params);
  throw new Error(`No handler for ${method}`);
}

async function runClockCommand(
  client: PluginClient,
  timer: ClockTimer,
  pomodoro: ClockPomodoro,
  stopwatch: ClockStopwatch,
  settingsRequest: SettingsRequest,
  params: unknown
): Promise<null> {
  const { id } = (params ?? {}) as { id?: unknown };
  if (id === OPEN_CLOCK) await client.navigation.openPage({ pageId: CLOCK_PAGE_ID });
  if (id === OPEN_POMODORO_SETTINGS) {
    settingsRequest.request();
    await client.navigation.openPage({ pageId: CLOCK_PAGE_ID });
  }
  if (id === TOGGLE_TIMER) timer.toggle();
  if (id === TOGGLE_POMODORO) pomodoro.toggle();
  if (id === SKIP_POMODORO) pomodoro.skip();
  if (id === TOGGLE_STOPWATCH) stopwatch.toggle();
  if (id === LAP_STOPWATCH) stopwatch.lap();
  return null;
}

function useLanguage(client: PluginClient): string {
  const [language, setLanguage] = useState("en");
  useEffect(() => {
    let active = true;
    const apply = (next: string) => {
      if (active) setLanguage(next);
    };
    void client.language
      .get()
      .then((value) => apply(value.language))
      .catch(() => {});
    let unsubscribe: (() => Promise<void>) | null = null;
    void client
      .on("language.changed", (payload) => apply(payload.language))
      .then((off) => {
        unsubscribe = off;
      })
      .catch(() => {});
    return () => {
      active = false;
      if (unsubscribe !== null) void unsubscribe();
    };
  }, [client]);
  return language;
}

function wholeMinutes(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.round(value)) : 1;
}

function createPomodoroSettings(client: PluginClient, pomodoro: ClockPomodoro): ComponentType {
  const { minutes, longBreakEvery } = POMODORO_LIMITS;

  function PomodoroSettings() {
    const language = useLanguage(client);
    const [settings, setSettings] = useState(() => pomodoro.snapshot().settings);

    useEffect(() => {
      const sync = () => setSettings(pomodoro.snapshot().settings);
      sync();
      return pomodoro.subscribe(sync);
    }, [pomodoro]);

    return (
      <ui.View direction="column" gap="md">
        <ui.NumberField
          label={translate(language, "pomodoroMinutes")}
          value={settings.pomodoroMinutes}
          minValue={minutes.min}
          maxValue={minutes.max}
          step={1}
          onChange={(event) =>
            pomodoro.setSettings({ pomodoroMinutes: wholeMinutes(event.detail) })
          }
        />
        <ui.NumberField
          label={translate(language, "shortBreakMinutes")}
          value={settings.shortBreakMinutes}
          minValue={minutes.min}
          maxValue={minutes.max}
          step={1}
          onChange={(event) =>
            pomodoro.setSettings({ shortBreakMinutes: wholeMinutes(event.detail) })
          }
        />
        <ui.NumberField
          label={translate(language, "longBreakMinutes")}
          value={settings.longBreakMinutes}
          minValue={minutes.min}
          maxValue={minutes.max}
          step={1}
          onChange={(event) =>
            pomodoro.setSettings({ longBreakMinutes: wholeMinutes(event.detail) })
          }
        />
        <ui.NumberField
          label={translate(language, "longBreakEvery")}
          value={settings.longBreakEvery}
          minValue={longBreakEvery.min}
          maxValue={longBreakEvery.max}
          step={1}
          onChange={(event) => pomodoro.setSettings({ longBreakEvery: wholeMinutes(event.detail) })}
        />
        <ui.Switch
          label={translate(language, "autoStartBreaks")}
          isSelected={settings.autoStartBreaks}
          onChange={(event) => pomodoro.setSettings({ autoStartBreaks: event.detail })}
        />
        <ui.Switch
          label={translate(language, "autoStartPomodoros")}
          isSelected={settings.autoStartPomodoros}
          onChange={(event) => pomodoro.setSettings({ autoStartPomodoros: event.detail })}
        />
      </ui.View>
    );
  }
  return PomodoroSettings;
}
