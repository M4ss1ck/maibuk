// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestHost } from "@/features/plugins/test-kit";
import { createPluginClient } from "@/plugin-sdk";
import { DEFAULT_POMODORO_SETTINGS } from "./cycle";
import type { PomodoroSnapshot } from "./pomodoro";
import { startClock } from "./runtime";
import { clockManifest } from "./test-support";
import { formatClockTime } from "./time";
import { createTimer } from "./timer";

const TIMER_TAG = "maibuk-clock/timer";

const openHosts: ReturnType<typeof createTestHost>[] = [];

function storedState(storage: Map<string, unknown>): Record<string, unknown> | undefined {
  const value = storage.get("timer");
  if (typeof value !== "object" || value === null) return undefined;
  const state = (value as { state?: unknown }).state;
  return typeof state === "object" && state !== null
    ? (state as Record<string, unknown>)
    : undefined;
}

function jumpTo(now: number): void {
  vi.useFakeTimers({
    now,
    shouldAdvanceTime: true,
    toFake: ["setTimeout", "clearTimeout", "Date"],
  });
}

async function runAndStopOneMinuteTimer(storage: Map<string, unknown>): Promise<void> {
  const host = createTestHost({ manifest: clockManifest(), storage });
  try {
    const timer = createTimer(createPluginClient(host.port));
    await timer.load();
    timer.setLength(60_000);
    timer.start();
    await vi.waitFor(() => expect(storedState(storage)?.status).toBe("running"));
  } finally {
    await host.stop();
  }
}

function seedRunningPomodoro(storage: Map<string, unknown>, endsAt: number): void {
  const snapshot: PomodoroSnapshot = {
    state: { phase: "pomodoro", pomodoro: 1, status: "running", endsAt },
    settings: DEFAULT_POMODORO_SETTINGS,
    today: { day: 0, count: 0 },
  };
  storage.set("pomodoro", snapshot);
}

function storedPomodoro(storage: Map<string, unknown>): Record<string, unknown> | undefined {
  const value = storage.get("pomodoro");
  if (typeof value !== "object" || value === null) return undefined;
  const state = (value as { state?: unknown }).state;
  return typeof state === "object" && state !== null
    ? (state as Record<string, unknown>)
    : undefined;
}

async function startHost(
  storage: Map<string, unknown>,
  options: {
    language?: string;
    canScheduleWhileClosed?: boolean;
    permission?: "granted" | "denied" | "default";
  } = {}
) {
  const { language, canScheduleWhileClosed, permission } = options;
  const host = createTestHost({
    manifest: clockManifest(),
    storage,
    ...(language === undefined ? {} : { language }),
  });
  if (canScheduleWhileClosed !== undefined) {
    host.systemNotifications.setCanScheduleWhileClosed(canScheduleWhileClosed);
  }
  if (permission !== undefined) host.systemNotifications.setPermission(permission);
  openHosts.push(host);
  await startClock(createPluginClient(host.port), () => {});
  return host;
}

const DEFAULT_SNAPSHOT = {
  state: { status: "idle", length: 1_500_000 },
  recent: [],
};

describe("Clock Timer core", () => {
  afterEach(async () => {
    vi.useRealTimers();
    const pending = openHosts.splice(0);
    for (const host of pending) await host.stop();
  });

  it("falls back to the default Timer when storage is malformed", async () => {
    const values: unknown[] = [
      "nonsense",
      42,
      { state: { status: "running" } },
      { state: { status: "idle", length: -1 } },
      { state: { status: "paused", length: 1_000, remaining: "soon" } },
    ];

    for (const value of values) {
      const storage = new Map<string, unknown>([["timer", value]]);
      const host = createTestHost({ manifest: clockManifest(), storage });
      try {
        const timer = createTimer(createPluginClient(host.port));
        await timer.load();
        expect(timer.snapshot()).toEqual(DEFAULT_SNAPSHOT);
      } finally {
        await host.stop();
      }
    }
  });

  it("holds the end again when its timeout fires before the deadline", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = createTestHost({ manifest: clockManifest(), storage });
    openHosts.push(host);
    jumpTo(start);
    const timer = createTimer(createPluginClient(host.port));
    await timer.load();
    timer.setLength(60_000);
    timer.start();
    const started = timer.snapshot().state;
    if (started.status !== "running") throw new Error("the Timer should be running");

    vi.setSystemTime(start - 120_000);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(timer.snapshot().state.status).toBe("running");

    await vi.advanceTimersByTimeAsync(120_000);
    await vi.waitFor(() => expect(storedState(storage)?.status).toBe("ended"));
    expect(timer.snapshot().state).toEqual({
      status: "ended",
      length: 60_000,
      endedAt: started.endsAt,
    });
  });

  it("does not start a zero-length Timer and schedules no Alert", async () => {
    const storage = new Map<string, unknown>();
    const host = createTestHost({ manifest: clockManifest(), storage });
    try {
      const timer = createTimer(createPluginClient(host.port));
      await timer.load();
      timer.setLength(0);
      timer.start();

      expect(timer.snapshot()).toEqual({ state: { status: "idle", length: 0 }, recent: [] });
      expect(host.systemNotifications.scheduled.size).toBe(0);
    } finally {
      await host.stop();
    }
  });
});

describe("Clock Timer startup reconciliation", () => {
  it("toasts once when the Timer ended while Maibuk was closed, and never again", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    await runAndStopOneMinuteTimer(storage);
    const endsAt = storedState(storage)?.endsAt as number;

    jumpTo(start + 5 * 60_000);
    const host = await startHost(storage, { language: "es" });
    await vi.waitFor(() => expect(host.notifications).toHaveLength(1));

    const time = formatClockTime(endsAt, new Date(endsAt).getTimezoneOffset(), 24);
    expect(host.notifications).toEqual([
      { variant: "info", message: `Tu temporizador terminó a las ${time}.` },
    ]);
    expect(storedState(storage)?.status).toBe("ended");

    const nextHost = await startHost(storage, { language: "es" });
    expect(nextHost.notifications).toEqual([]);
    expect(host.notifications).toHaveLength(1);
  });

  it("re-sends the Alert when the Timer is still running, and toasts nothing", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    await runAndStopOneMinuteTimer(storage);
    const endsAt = storedState(storage)?.endsAt as number;

    jumpTo(start + 30_000);
    const host = await startHost(storage);
    await vi.waitFor(() =>
      expect(host.systemNotifications.scheduled.get(TIMER_TAG)?.at).toBe(endsAt)
    );

    expect(host.notifications).toEqual([]);
    expect(storedState(storage)?.status).toBe("running");
  });

  it("keeps quiet when the device alerts while closed, and still stores the end", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    await runAndStopOneMinuteTimer(storage);

    jumpTo(start + 5 * 60_000);
    const host = await startHost(storage, { canScheduleWhileClosed: true, permission: "granted" });
    await vi.waitFor(() => expect(storedState(storage)?.status).toBe("ended"));

    expect(host.notifications).toEqual([]);
  });

  it("toasts when a device that schedules while closed never got the permission", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    await runAndStopOneMinuteTimer(storage);

    jumpTo(start + 5 * 60_000);
    const host = await startHost(storage, { canScheduleWhileClosed: true, permission: "denied" });
    await vi.waitFor(() => expect(host.notifications).toHaveLength(1));

    expect(host.notifications[0]?.variant).toBe("info");
    expect(storedState(storage)?.status).toBe("ended");
  });

  it("toasts the Pomodoro's sentence when a Pomodoro ended while Maibuk was closed", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const endsAt = start + 60_000;
    seedRunningPomodoro(storage, endsAt);

    jumpTo(start + 5 * 60_000);
    const host = await startHost(storage, { language: "es" });
    await vi.waitFor(() => expect(host.notifications).toHaveLength(1));

    const time = formatClockTime(endsAt, new Date(endsAt).getTimezoneOffset(), 24);
    expect(host.notifications).toEqual([
      { variant: "info", message: `Tu Pomodoro terminó a las ${time}.` },
    ]);
    expect(storedPomodoro(storage)?.status).toBe("ended");
  });

  it("folds a Timer and a Pomodoro that both ended into one toast, the Timer first", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    await runAndStopOneMinuteTimer(storage);
    const timerEndsAt = storedState(storage)?.endsAt as number;
    const pomodoroEndsAt = timerEndsAt + 60_000;
    seedRunningPomodoro(storage, pomodoroEndsAt);

    jumpTo(start + 10 * 60_000);
    const host = await startHost(storage, { language: "es" });
    await vi.waitFor(() => expect(host.notifications).toHaveLength(1));

    const timerTime = formatClockTime(timerEndsAt, new Date(timerEndsAt).getTimezoneOffset(), 24);
    const pomodoroTime = formatClockTime(
      pomodoroEndsAt,
      new Date(pomodoroEndsAt).getTimezoneOffset(),
      24
    );
    expect(host.notifications).toEqual([
      {
        variant: "info",
        message: `Tu temporizador terminó a las ${timerTime}. Tu Pomodoro terminó a las ${pomodoroTime}.`,
      },
    ]);
    expect(storedPomodoro(storage)?.status).toBe("ended");
  });

  it("keeps quiet for both when the device alerts while closed, and still stores both ends", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    await runAndStopOneMinuteTimer(storage);
    seedRunningPomodoro(storage, start + 30_000);

    jumpTo(start + 5 * 60_000);
    const host = await startHost(storage, { canScheduleWhileClosed: true, permission: "granted" });
    await vi.waitFor(() => expect(storedState(storage)?.status).toBe("ended"));
    await vi.waitFor(() => expect(storedPomodoro(storage)?.status).toBe("ended"));

    expect(host.notifications).toEqual([]);
  });
});
