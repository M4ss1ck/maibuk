import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { createTestHost } from "@/features/plugins/test-kit";
import { createPluginClient, type PluginFrame } from "@/plugin-sdk";
import { PLUGIN_COMMAND_RUN_REQUEST } from "@/plugin-sdk/protocol";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";
import {
  CLOCK_PAGE_ID,
  LAP_STOPWATCH,
  OPEN_CLOCK,
  OPEN_POMODORO_SETTINGS,
  POMODORO_SETTINGS_ROW_ID,
  SKIP_POMODORO,
  TOGGLE_POMODORO,
  TOGGLE_STOPWATCH,
  TOGGLE_TIMER,
  startClock,
} from "./runtime";
import { alarmNotificationId, type Alarm } from "./alarms";
import type { FrameStateMessage, WorkerToFrameMessage } from "./frame-protocol";
import { clockManifest, tabTo } from "./test-support";
import { formatClockTime, localOffsetAt, nextAlarmAt } from "./time";

const START = Date.now() + 3_600_000;

const TIMER_TAG = "maibuk-clock/timer";

const POMODORO_TAG_PREFIX = "maibuk-clock/pomodoro-";

interface StoredTimer {
  state: { status: string; length: number; endsAt?: number; remaining?: number; endedAt?: number };
  recent: number[];
}

interface StoredCycle {
  state: { phase: string; pomodoro: number; status: string; endsAt?: number; remaining?: number };
}

function stored(storage: Map<string, unknown>): StoredTimer | undefined {
  const value = storage.get("timer");
  return typeof value === "object" && value !== null ? (value as StoredTimer) : undefined;
}

function storedCycle(storage: Map<string, unknown>): StoredCycle | undefined {
  const value = storage.get("pomodoro");
  return typeof value === "object" && value !== null ? (value as StoredCycle) : undefined;
}

function storedToday(storage: Map<string, unknown>): { count?: number } | undefined {
  const value = storage.get("pomodoro");
  if (typeof value !== "object" || value === null) return undefined;
  const today = (value as { today?: unknown }).today;
  return typeof today === "object" && today !== null ? (today as { count?: number }) : undefined;
}

interface StoredStopwatch {
  status: string;
  startedAt?: number;
  banked?: number;
  laps?: { length: number; total: number }[];
}

function storedStopwatch(storage: Map<string, unknown>): StoredStopwatch | undefined {
  const value = storage.get("stopwatch");
  return typeof value === "object" && value !== null ? (value as StoredStopwatch) : undefined;
}

function storedAlarms(storage: Map<string, unknown>): Alarm[] {
  const value = storage.get("alarms");
  return Array.isArray(value) ? (value as Alarm[]) : [];
}

function alarmTag(alarm: Alarm): string {
  return `maibuk-clock/${alarmNotificationId(alarm.id)}`;
}

function pomodoroTags(host: ReturnType<typeof createTestHost>): string[] {
  return [...host.systemNotifications.scheduled.keys()].filter((tag) =>
    tag.startsWith(POMODORO_TAG_PREFIX)
  );
}

function onlyPomodoroTag(host: ReturnType<typeof createTestHost>): string {
  const tags = pomodoroTags(host);
  expect(tags).toHaveLength(1);
  return tags[0];
}

function shownTime(hour: number, minute: number): string {
  const at = new Date(2000, 0, 1, hour, minute).getTime();
  return formatClockTime(at, localOffsetAt(at), 24);
}

function storedSettings(storage: Map<string, unknown>): Record<string, unknown> | undefined {
  const value = storage.get("pomodoro");
  if (typeof value !== "object" || value === null) return undefined;
  const settings = (value as { settings?: unknown }).settings;
  return typeof settings === "object" && settings !== null
    ? (settings as Record<string, unknown>)
    : undefined;
}

function freezeClock(): void {
  vi.useFakeTimers({
    now: START,
    shouldAdvanceTime: true,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
}

const openHosts: ReturnType<typeof createTestHost>[] = [];

const openFrames: ClockFrame[] = [];

interface ClockFrame {
  messages: WorkerToFrameMessage[];
  send(message: unknown): void;
  close(): void;
}

function states(frame: ClockFrame): FrameStateMessage[] {
  return frame.messages.filter((message): message is FrameStateMessage => message.kind === "state");
}

function lastState(frame: ClockFrame): FrameStateMessage | undefined {
  return states(frame).at(-1);
}

interface ClockHost {
  host: ReturnType<typeof createTestHost>;
  storage: Map<string, unknown>;
  ready: Promise<void>;
  mountFrame(): ClockFrame;
}

function startHost(options: { language?: string; storage?: Map<string, unknown> } = {}): ClockHost {
  const storage = options.storage ?? new Map<string, unknown>();
  const host = createTestHost({
    manifest: clockManifest(),
    storage,
    ...(options.language === undefined ? {} : { language: options.language }),
  });
  openHosts.push(host);

  const client = createPluginClient(host.port);
  const handoff: { deliver: ((frame: PluginFrame) => void) | null } = { deliver: null };
  const realOnFrame = client.onFrame;
  client.onFrame = (handler) => {
    handoff.deliver = handler;
    return realOnFrame(handler);
  };
  const ready = startClock(client, servePluginUi);

  let mounted = 0;
  function mountFrame(): ClockFrame {
    const channel = new MessageChannel();
    const messages: WorkerToFrameMessage[] = [];
    channel.port2.onmessage = (event: MessageEvent) => {
      messages.push(event.data as WorkerToFrameMessage);
    };
    const frame: ClockFrame = {
      messages,
      send(message) {
        channel.port2.postMessage(message);
      },
      close() {
        channel.port2.postMessage({ kind: "closed" });
      },
    };
    const deliver = handoff.deliver;
    if (deliver === null) throw new Error("startClock registered no Frame handler");
    mounted += 1;
    deliver({ id: `frame-${mounted}`, src: "assets/ui/clock.html", port: channel.port1 });
    openFrames.push(frame);
    return frame;
  }

  return { host, storage, ready, mountFrame };
}

async function eventually(check: () => void): Promise<void> {
  await vi.waitFor(check);
}

describe("Clock runtime", () => {
  afterEach(async () => {
    vi.useRealTimers();
    for (const frame of openFrames.splice(0)) frame.close();
    const pending = openHosts.splice(0);
    for (const host of pending) await host.stop();
  });

  it("opens the Clock page from the openClock Command", async () => {
    const host = createTestHost({ manifest: clockManifest() });
    try {
      startClock(createPluginClient(host.port), servePluginUi);

      await expect(
        host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: OPEN_CLOCK })
      ).resolves.toBeNull();
      expect(host.pageNavigations).toEqual([{ pluginId: "maibuk-clock", pageId: CLOCK_PAGE_ID }]);
    } finally {
      await host.stop();
    }
  });

  it("opens the Clock page and asks the Frame to show Pomodoro settings from the Command", async () => {
    const { host, mountFrame, ready } = startHost();
    freezeClock();
    await ready;

    await expect(
      host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: OPEN_POMODORO_SETTINGS })
    ).resolves.toBeNull();
    expect(host.pageNavigations).toEqual([{ pluginId: "maibuk-clock", pageId: CLOCK_PAGE_ID }]);

    const frame = mountFrame();
    await eventually(() =>
      expect(
        frame.messages.filter((message) => message.kind === "pomodoro.openSettings")
      ).toHaveLength(1)
    );
  });

  it("opens a first Frame on Pomodoro and the next on the tab this device last picked", async () => {
    const storage = new Map<string, unknown>();
    const first = startHost({ storage });
    await first.ready;
    const frame = first.mountFrame();
    await eventually(() => expect(lastState(frame)?.tab).toBe("pomodoro"));

    frame.send({ kind: "tab.select", tab: "stopwatch" });
    await eventually(() => expect(storage.get("tab")).toBe("stopwatch"));
    expect(lastState(frame)?.tab).toBe("stopwatch");

    const second = startHost({ storage });
    await second.ready;
    const next = second.mountFrame();
    await eventually(() => expect(lastState(next)?.tab).toBe("stopwatch"));
  });

  it("marks Laps while running, with each stretch and total, and keeps them for the next Frame", async () => {
    const { storage, mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const frame = mountFrame();

    frame.send({ kind: "stopwatch.start" });
    await eventually(() => expect(storedStopwatch(storage)?.status).toBe("running"));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    frame.send({ kind: "stopwatch.lap" });
    await eventually(() => expect(storedStopwatch(storage)?.laps).toHaveLength(1));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    frame.send({ kind: "stopwatch.lap" });
    await eventually(() => expect(storedStopwatch(storage)?.laps).toHaveLength(2));

    const laps = storedStopwatch(storage)?.laps ?? [];
    expect(laps[0]?.length).toBeGreaterThanOrEqual(10_000);
    expect(laps[0]?.total).toBeGreaterThanOrEqual(10_000);
    expect(laps[1]?.length).toBeGreaterThanOrEqual(5_000);
    expect(laps[1]?.total).toBeGreaterThanOrEqual(15_000);

    frame.close();
    const again = mountFrame();
    await eventually(() => expect(lastState(again)?.stopwatch.status).toBe("running"));
    const running = lastState(again)?.stopwatch;
    if (running === undefined || running.status !== "running") {
      throw new Error("the Frame should have been told the running Stopwatch");
    }
    expect(running.laps).toHaveLength(2);
    expect(running.laps[0]?.length).toBeGreaterThanOrEqual(10_000);
    expect(running.laps[1]?.total).toBeGreaterThanOrEqual(15_000);
  });

  it("pauses to hold the time and resumes from where it stopped", async () => {
    const { storage, mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const frame = mountFrame();

    frame.send({ kind: "stopwatch.start" });
    await eventually(() => expect(storedStopwatch(storage)?.status).toBe("running"));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    frame.send({ kind: "stopwatch.pause" });
    await eventually(() => expect(storedStopwatch(storage)?.status).toBe("paused"));
    const banked = storedStopwatch(storage)?.banked ?? -1;
    expect(banked).toBeGreaterThanOrEqual(10_000);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(storedStopwatch(storage)?.banked).toBe(banked);

    frame.send({ kind: "stopwatch.start" });
    await eventually(() => expect(storedStopwatch(storage)?.status).toBe("running"));
    expect(storedStopwatch(storage)?.banked).toBe(banked);
  });

  it("resets to zero, drops the Laps, and stores an idle Stopwatch", async () => {
    const { storage, mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const frame = mountFrame();

    frame.send({ kind: "stopwatch.start" });
    await eventually(() => expect(storedStopwatch(storage)?.status).toBe("running"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    frame.send({ kind: "stopwatch.lap" });
    await eventually(() => expect(storedStopwatch(storage)?.laps).toHaveLength(1));

    frame.send({ kind: "stopwatch.reset" });
    await eventually(() => expect(storedStopwatch(storage)).toEqual({ status: "idle" }));
  });

  it("stops sending to a Frame once the next one is handed over", async () => {
    const { mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const first = mountFrame();
    await eventually(() => expect(lastState(first)).toBeDefined());

    const second = mountFrame();
    await eventually(() => expect(lastState(second)).toBeDefined());

    const before = states(first).length;
    second.send({ kind: "stopwatch.start" });
    await eventually(() => expect(lastState(second)?.stopwatch.status).toBe("running"));
    expect(states(first).length).toBe(before);
  });

  it("finds a running Stopwatch and its Laps after a restart", async () => {
    const laps = [
      { length: 30_000, total: 30_000 },
      { length: 30_000, total: 60_000 },
    ];
    const storage = new Map<string, unknown>([
      ["stopwatch", { status: "running", startedAt: START - 90_000, banked: 0, laps }],
    ]);
    const { mountFrame, ready } = startHost({ storage });
    freezeClock();
    await ready;

    const frame = mountFrame();
    await eventually(() =>
      expect(lastState(frame)?.stopwatch).toEqual({
        status: "running",
        startedAt: START - 90_000,
        banked: 0,
        laps,
      })
    );
  });

  it("starts and then pauses the Stopwatch from the toggleStopwatch Command", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;

    await expect(
      host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_STOPWATCH })
    ).resolves.toBeNull();
    await eventually(() => expect(storedStopwatch(storage)?.status).toBe("running"));

    await expect(
      host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_STOPWATCH })
    ).resolves.toBeNull();
    await eventually(() => expect(storedStopwatch(storage)?.status).toBe("paused"));
    expect(host.pageNavigations).toEqual([]);
  });

  it("marks a Lap from the lapStopwatch Command while running", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;

    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_STOPWATCH });
    await eventually(() => expect(storedStopwatch(storage)?.status).toBe("running"));

    await vi.advanceTimersByTime(5_000);
    await expect(
      host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: LAP_STOPWATCH })
    ).resolves.toBeNull();
    await eventually(() => expect(storedStopwatch(storage)?.laps).toHaveLength(1));
    expect(storedStopwatch(storage)?.laps?.[0]?.length).toBeGreaterThanOrEqual(5_000);
    expect(storedStopwatch(storage)?.laps?.[0]?.total).toBeGreaterThanOrEqual(5_000);
  });

  it("runs the Timer, the Pomodoro, and the Stopwatch all at once", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;

    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_TIMER });
    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_POMODORO });
    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_STOPWATCH });

    await eventually(() => {
      expect(stored(storage)?.state.status).toBe("running");
      expect(storedCycle(storage)?.state.status).toBe("running");
      expect(storedStopwatch(storage)?.status).toBe("running");
    });
  });

  it("raises no Alert however long the Stopwatch runs", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;

    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_STOPWATCH });
    await eventually(() => expect(storedStopwatch(storage)?.status).toBe("running"));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60 * 60_000);
    });
    expect(host.systemNotifications.scheduled.size).toBe(0);
    expect(host.systemNotifications.log).toEqual([]);
  });

  it("starts Pomodoro 1 of 4 and schedules its Alert", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;

    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_POMODORO });
    await eventually(() => expect(storedCycle(storage)?.state.status).toBe("running"));
    expect(storedCycle(storage)?.state).toMatchObject({ phase: "pomodoro", pomodoro: 1 });
    await eventually(() => {
      const state = storedCycle(storage)?.state;
      expect(host.systemNotifications.scheduled.get(onlyPomodoroTag(host))?.at).toBe(state?.endsAt);
    });
    expect(host.systemNotifications.scheduled.get(onlyPomodoroTag(host))).toMatchObject({
      title: `Clock: ${en.pomodoro}`,
    });
  });

  it("ends the Pomodoro into an idle Short Break, counts it, and lets its Alert fire before withdrawing it", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;

    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_POMODORO });
    await eventually(() => expect(pomodoroTags(host)).toHaveLength(1));
    const tag = onlyPomodoroTag(host);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(25 * 60_000);
    });
    await eventually(() =>
      expect(storedCycle(storage)?.state).toEqual({
        phase: "shortBreak",
        pomodoro: 1,
        status: "idle",
      })
    );
    expect(storedToday(storage)?.count).toBe(1);
    const log = host.systemNotifications.log;
    await eventually(() => {
      const sent = log.findIndex((entry) => entry.kind === "sent" && entry.tag === tag);
      const cancelled = log.findIndex((entry) => entry.kind === "cancelled" && entry.tag === tag);
      expect(sent).toBeGreaterThanOrEqual(0);
      expect(cancelled).toBeGreaterThan(sent);
    });
  });

  it("counts a started Pomodoro the page skips", async () => {
    const { storage, mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const frame = mountFrame();

    frame.send({ kind: "pomodoro.start" });
    await eventually(() =>
      expect(storedCycle(storage)?.state).toMatchObject({ status: "running" })
    );
    frame.send({ kind: "pomodoro.skip" });

    await eventually(() =>
      expect(storedCycle(storage)?.state).toEqual({
        phase: "shortBreak",
        pomodoro: 1,
        status: "idle",
      })
    );
    expect(storedToday(storage)?.count).toBe(1);
  });

  it("skips to the next phase and resets to Pomodoro 1", async () => {
    const { storage, mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const frame = mountFrame();

    frame.send({ kind: "pomodoro.skip" });
    await eventually(() =>
      expect(storedCycle(storage)?.state).toEqual({
        phase: "shortBreak",
        pomodoro: 1,
        status: "idle",
      })
    );

    frame.send({ kind: "pomodoro.reset" });
    await eventually(() =>
      expect(storedCycle(storage)?.state).toEqual({
        phase: "pomodoro",
        pomodoro: 1,
        status: "idle",
      })
    );
  });

  it("sends the fourth Pomodoro to the Long Break", async () => {
    const storage = new Map<string, unknown>([
      [
        "pomodoro",
        {
          state: { phase: "pomodoro", pomodoro: 4, status: "idle" },
          today: { day: 0, count: 3 },
        },
      ],
    ]);
    const { host, ready } = startHost({ storage });
    freezeClock();
    await ready;

    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_POMODORO });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(25 * 60_000);
    });
    await eventually(() =>
      expect(storedCycle(storage)?.state).toEqual({
        phase: "longBreak",
        pomodoro: 4,
        status: "idle",
      })
    );
  });

  it("shows a phase that ended before startup as ended and does not advance", async () => {
    const storage = new Map<string, unknown>([
      [
        "pomodoro",
        {
          state: {
            phase: "pomodoro",
            pomodoro: 2,
            status: "running",
            endsAt: START - 60_000,
          },
          today: { day: 0, count: 0 },
        },
      ],
    ]);
    const { mountFrame, ready } = startHost({ storage });
    freezeClock();
    await ready;

    const frame = mountFrame();
    await eventually(() =>
      expect(lastState(frame)?.pomodoro.state).toMatchObject({
        phase: "pomodoro",
        pomodoro: 2,
        status: "ended",
      })
    );
    expect(storedCycle(storage)?.state).toMatchObject({
      phase: "pomodoro",
      pomodoro: 2,
      status: "ended",
    });
    expect(storedCycle(storage)?.state.phase).not.toBe("shortBreak");
    expect(storedToday(storage)?.count).toBe(1);
  });

  it("changes the Pomodoro settings by keyboard and auto-starts the Short Break", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;
    const row = await host.renderSettingsRow(POMODORO_SETTINGS_ROW_ID);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    const length = await screen.findByRole("textbox", { name: en.pomodoroMinutes });
    await tabTo(user, length);
    expect(length).toHaveFocus();
    await user.keyboard("{Control>}a{/Control}1{Enter}");
    await eventually(() => expect(storedSettings(storage)?.pomodoroMinutes).toBe(1));

    const autoStart = screen.getByRole("switch", { name: en.autoStartBreaks });
    await tabTo(user, autoStart);
    expect(autoStart).toHaveFocus();
    await user.keyboard(" ");
    await eventually(() => expect(storedSettings(storage)?.autoStartBreaks).toBe(true));

    await row.unmount();

    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_POMODORO });
    await eventually(() => expect(storedCycle(storage)?.state.status).toBe("running"));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    await eventually(() =>
      expect(storedCycle(storage)?.state).toMatchObject({
        phase: "shortBreak",
        pomodoro: 1,
        status: "running",
      })
    );
    expect(pomodoroTags(host)).toHaveLength(1);
  });

  it("stops the Pomodoro settings row's number fields at the shared maxima", async () => {
    const { host, storage } = startHost();
    const row = await host.renderSettingsRow(POMODORO_SETTINGS_ROW_ID);
    const user = userEvent.setup();

    const length = await screen.findByRole("textbox", { name: en.pomodoroMinutes });
    await tabTo(user, length);
    await user.keyboard("{Control>}a{/Control}100{Enter}");
    await eventually(() => expect(storedSettings(storage)?.pomodoroMinutes).toBe(99));

    const every = screen.getByRole("textbox", { name: en.longBreakEvery });
    await tabTo(user, every);
    await user.keyboard("{Control>}a{/Control}13{Enter}");
    await eventually(() => expect(storedSettings(storage)?.longBreakEvery).toBe(12));

    await row.unmount();
  });

  it("renders the Pomodoro settings row in Spanish when the app language is Spanish", async () => {
    const { host } = startHost({ language: "es" });

    const row = await host.renderSettingsRow(POMODORO_SETTINGS_ROW_ID);
    await screen.findByRole("textbox", { name: es.pomodoroMinutes });
    expect(screen.getByRole("textbox", { name: es.shortBreakMinutes })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: es.longBreakMinutes })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: es.longBreakEvery })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: es.autoStartBreaks })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: es.autoStartPomodoros })).toBeInTheDocument();

    await row.unmount();
  });

  it("counts a typed length down and schedules the Alert at the stored deadline", async () => {
    const { host, storage, mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const frame = mountFrame();

    frame.send({ kind: "timer.setLength", length: 60_000 });
    await eventually(() =>
      expect(stored(storage)?.state).toEqual({ status: "idle", length: 60_000 })
    );

    frame.send({ kind: "timer.start" });
    await eventually(() => {
      const saved = stored(storage);
      expect(saved?.state.status).toBe("running");
      expect(saved?.state.endsAt).toBeGreaterThan(START);
      const scheduled = host.systemNotifications.scheduled.get(TIMER_TAG);
      expect(scheduled).toBeDefined();
      expect(scheduled?.at).toBe(saved?.state.endsAt);
    });
    const scheduled = host.systemNotifications.scheduled.get(TIMER_TAG);
    expect(scheduled?.title).toBe(`Clock: ${en.timer}`);
    expect(scheduled?.body).toBe(en.timerEnded.replace("{length}", "1:00"));
  });

  it("pauses to keep the remaining time exact, cancels the Alert, and resumes at a new end", async () => {
    const { host, storage, mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const frame = mountFrame();

    frame.send({ kind: "timer.setLength", length: 60_000 });
    await eventually(() =>
      expect(stored(storage)?.state).toEqual({ status: "idle", length: 60_000 })
    );
    frame.send({ kind: "timer.start" });
    await eventually(() => expect(host.systemNotifications.scheduled.has(TIMER_TAG)).toBe(true));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    frame.send({ kind: "timer.pause" });
    await eventually(() => expect(stored(storage)?.state.status).toBe("paused"));

    const pausedRemaining = stored(storage)?.state.remaining ?? -1;
    expect(pausedRemaining).toBeGreaterThan(0);
    await eventually(() => expect(host.systemNotifications.scheduled.has(TIMER_TAG)).toBe(false));
    expect(host.systemNotifications.log.at(-1)).toMatchObject({
      kind: "cancelled",
      tag: TIMER_TAG,
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(stored(storage)?.state.remaining).toBe(pausedRemaining);

    frame.send({ kind: "timer.start" });
    await eventually(() => {
      const saved = stored(storage);
      expect(saved?.state.status).toBe("running");
      const scheduled = host.systemNotifications.scheduled.get(TIMER_TAG);
      expect(scheduled).toBeDefined();
      expect(scheduled?.at).toBe(saved?.state.endsAt);
    });
  });

  it("resets to the length and cancels the Alert", async () => {
    const { host, storage, mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const frame = mountFrame();

    frame.send({ kind: "timer.setLength", length: 60_000 });
    await eventually(() =>
      expect(stored(storage)?.state).toEqual({ status: "idle", length: 60_000 })
    );
    frame.send({ kind: "timer.start" });
    await eventually(() => expect(host.systemNotifications.scheduled.has(TIMER_TAG)).toBe(true));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    frame.send({ kind: "timer.reset" });
    await eventually(() => {
      expect(stored(storage)?.state).toEqual({ status: "idle", length: 60_000 });
      expect(host.systemNotifications.scheduled.has(TIMER_TAG)).toBe(false);
    });
  });

  it("keeps the three most recent lengths newest first, and a length the author picks is taken", async () => {
    const { storage, mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const frame = mountFrame();

    for (const minutes of [1, 2, 3]) {
      frame.send({ kind: "timer.setLength", length: minutes * 60_000 });
      await eventually(() =>
        expect(stored(storage)?.state).toEqual({ status: "idle", length: minutes * 60_000 })
      );
      frame.send({ kind: "timer.start" });
      await eventually(() => expect(stored(storage)?.state.status).toBe("running"));
      frame.send({ kind: "timer.reset" });
      await eventually(() => expect(stored(storage)?.state.status).toBe("idle"));
    }

    await eventually(() => expect(stored(storage)?.recent).toEqual([180_000, 120_000, 60_000]));

    frame.send({ kind: "timer.setLength", length: 120_000 });
    await eventually(() =>
      expect(stored(storage)?.state).toEqual({ status: "idle", length: 120_000 })
    );
  });

  it("starts and then pauses the Timer from the toggleTimer Command", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;

    await expect(
      host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_TIMER })
    ).resolves.toBeNull();
    await eventually(() => expect(stored(storage)?.state.status).toBe("running"));

    await expect(
      host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_TIMER })
    ).resolves.toBeNull();
    await eventually(() => expect(stored(storage)?.state.status).toBe("paused"));
    expect(host.pageNavigations).toEqual([]);
  });

  it("starts and then pauses the Pomodoro from the togglePomodoro Command", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;

    await expect(
      host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_POMODORO })
    ).resolves.toBeNull();
    await eventually(() => expect(storedCycle(storage)?.state.status).toBe("running"));
    await eventually(() => {
      const state = storedCycle(storage)?.state;
      expect(host.systemNotifications.scheduled.get(onlyPomodoroTag(host))?.at).toBe(state?.endsAt);
    });
    const tag = onlyPomodoroTag(host);

    await expect(
      host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_POMODORO })
    ).resolves.toBeNull();
    await eventually(() => expect(storedCycle(storage)?.state.status).toBe("paused"));
    await eventually(() => expect(pomodoroTags(host)).toEqual([]));
    expect(host.systemNotifications.log.at(-1)).toMatchObject({
      kind: "cancelled",
      tag,
    });
    expect(host.pageNavigations).toEqual([]);
  });

  it("skips to the Short Break from the skipPomodoro Command", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;

    await expect(
      host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: SKIP_POMODORO })
    ).resolves.toBeNull();
    await eventually(() =>
      expect(storedCycle(storage)?.state).toEqual({
        phase: "shortBreak",
        pomodoro: 1,
        status: "idle",
      })
    );
    expect(host.pageNavigations).toEqual([]);
  });

  it("keeps the Toggle Button pressed while a phase runs, and released when it pauses or ends", async () => {
    const { host, storage, ready } = startHost();
    freezeClock();
    await ready;
    expect(host.toolbarPressed(TOGGLE_POMODORO)).toBe(false);

    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_POMODORO });
    await eventually(() => expect(host.toolbarPressed(TOGGLE_POMODORO)).toBe(true));

    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_POMODORO });
    await eventually(() => expect(host.toolbarPressed(TOGGLE_POMODORO)).toBe(false));

    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: TOGGLE_POMODORO });
    await eventually(() => expect(host.toolbarPressed(TOGGLE_POMODORO)).toBe(true));
    await vi.advanceTimersByTimeAsync(25 * 60_000);
    await eventually(() => expect(host.toolbarPressed(TOGGLE_POMODORO)).toBe(false));
    expect(storedCycle(storage)?.state).toEqual({
      phase: "shortBreak",
      pomodoro: 1,
      status: "idle",
    });
  });
});

describe("Clock Alarms", () => {
  afterEach(async () => {
    vi.useRealTimers();
    for (const frame of openFrames.splice(0)) frame.close();
    const pending = openHosts.splice(0);
    for (const host of pending) await host.stop();
  });

  it("adds, edits, switches, and deletes an Alarm, rescheduling its Alert", async () => {
    const { host, storage, mountFrame, ready } = startHost();
    freezeClock();
    await ready;
    const frame = mountFrame();

    frame.send({
      kind: "alarm.add",
      input: { hour: 13, minute: 30, label: "Write", weekdays: [1] },
    });
    await eventually(() => expect(storedAlarms(storage)).toHaveLength(1));
    const added = storedAlarms(storage)[0];
    if (added === undefined) throw new Error("the added Alarm should be stored");
    expect(added).toMatchObject({
      hour: 13,
      minute: 30,
      label: "Write",
      weekdays: [1],
      enabled: true,
    });
    const tag = alarmTag(added);
    const firstAt = nextAlarmAt({ hour: 13, minute: 30, weekdays: [1] }, START, localOffsetAt);
    await eventually(() => expect(host.systemNotifications.scheduled.get(tag)?.at).toBe(firstAt));
    expect(host.systemNotifications.scheduled.get(tag)?.title).toBe("Clock: Write");
    expect(host.systemNotifications.scheduled.get(tag)?.body).toBe(shownTime(13, 30));

    frame.send({
      kind: "alarm.edit",
      id: added.id,
      input: { hour: 14, minute: 0, label: "Write", weekdays: [1] },
    });
    await eventually(() =>
      expect(storedAlarms(storage)[0]).toMatchObject({ hour: 14, minute: 0, label: "Write" })
    );
    const secondAt = nextAlarmAt({ hour: 14, minute: 0, weekdays: [1] }, START, localOffsetAt);
    await eventually(() => expect(host.systemNotifications.scheduled.get(tag)?.at).toBe(secondAt));

    frame.send({ kind: "alarm.setEnabled", id: added.id, enabled: false });
    await eventually(() => expect(storedAlarms(storage)[0]?.enabled).toBe(false));
    await eventually(() => expect(host.systemNotifications.scheduled.has(tag)).toBe(false));
    expect(host.systemNotifications.log.at(-1)).toMatchObject({ kind: "cancelled", tag });

    frame.send({ kind: "alarm.setEnabled", id: added.id, enabled: true });
    await eventually(() => expect(storedAlarms(storage)[0]?.enabled).toBe(true));
    await eventually(() => expect(host.systemNotifications.scheduled.get(tag)?.at).toBe(secondAt));

    frame.send({ kind: "alarm.remove", id: added.id });
    await eventually(() => expect(storedAlarms(storage)).toEqual([]));
    await eventually(() => expect(host.systemNotifications.scheduled.has(tag)).toBe(false));
    expect(host.systemNotifications.log.at(-1)).toMatchObject({ kind: "cancelled", tag });
  });

  it("writes the Alerts in the stored 12-hour clock and rewrites them when the Frame turns the 24-hour clock back on", async () => {
    const passedAt = START - 3 * 3_600_000;
    const missed: Alarm = {
      id: "missed",
      hour: 9,
      minute: 0,
      label: "Write",
      weekdays: [],
      enabled: true,
      nextAt: passedAt,
    };
    const ahead: Alarm = {
      id: "ahead",
      hour: 13,
      minute: 30,
      label: "Write",
      weekdays: [1],
      enabled: true,
      nextAt: null,
    };
    const storage = new Map<string, unknown>([
      ["hourCycle", 12],
      ["alarms", [missed, ahead]],
    ]);
    const { host, mountFrame, ready } = startHost({ storage });
    freezeClock();
    await ready;

    const missedTime = formatClockTime(passedAt, localOffsetAt(passedAt), 12);
    expect(host.notifications).toEqual([
      { variant: "info", message: en.alarmMissed.replace("{time}", missedTime) },
    ]);
    const tag = alarmTag(ahead);
    const at = nextAlarmAt(ahead, START, localOffsetAt);
    await eventually(() => expect(host.systemNotifications.scheduled.get(tag)?.at).toBe(at));
    expect(host.systemNotifications.scheduled.get(tag)?.body).toBe(
      formatClockTime(at, localOffsetAt(at), 12)
    );

    const frame = mountFrame();
    frame.send({ kind: "hourCycle.set", hourCycle: 24 });
    await eventually(() => expect(storage.get("hourCycle")).toBe(24));
    await eventually(() =>
      expect(host.systemNotifications.scheduled.get(tag)?.body).toBe(
        formatClockTime(at, localOffsetAt(at), 24)
      )
    );
    expect(host.systemNotifications.scheduled.get(tag)?.at).toBe(at);
  });

  it("toasts once about an Alarm missed while closed, and shows it off", async () => {
    const passedAt = START - 3 * 3_600_000;
    const missed: Alarm = {
      id: "missed",
      hour: 9,
      minute: 0,
      label: "Write",
      weekdays: [],
      enabled: true,
      nextAt: passedAt,
    };
    const storage = new Map<string, unknown>([["alarms", [missed]]]);
    const { host, ready } = startHost({ storage });
    freezeClock();
    await ready;

    const missedTime = formatClockTime(passedAt, localOffsetAt(passedAt), 24);
    expect(host.notifications).toEqual([
      { variant: "info", message: en.alarmMissed.replace("{time}", missedTime) },
    ]);
    expect(host.notifications[0]?.message).toContain("Missed alarm");

    expect(storedAlarms(storage)[0]?.enabled).toBe(false);
    expect(host.systemNotifications.scheduled.size).toBe(0);
  });
});
