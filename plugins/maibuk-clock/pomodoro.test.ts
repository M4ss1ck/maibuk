// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestHost } from "@/features/plugins/test-kit";
import { createPluginClient, type PluginClient } from "@/plugin-sdk";
import { DEFAULT_POMODORO_SETTINGS, INITIAL_CYCLE } from "./cycle";
import { createPomodoro } from "./pomodoro";
import { clockManifest } from "./test-support";

const POMODORO_TAG_PREFIX = "maibuk-clock/pomodoro-";

const openHosts: ReturnType<typeof createTestHost>[] = [];

function storedSnapshot(storage: Map<string, unknown>): Record<string, unknown> | undefined {
  const value = storage.get("pomodoro");
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : undefined;
}

function jumpTo(now: number): void {
  vi.useFakeTimers({
    now,
    shouldAdvanceTime: true,
    toFake: ["setTimeout", "clearTimeout", "Date"],
  });
}

function openHost(storage: Map<string, unknown>) {
  const host = createTestHost({ manifest: clockManifest(), storage });
  openHosts.push(host);
  return host;
}

function pomodoroScheduledTags(host: ReturnType<typeof openHost>): string[] {
  return [...host.systemNotifications.scheduled.keys()].filter((tag) =>
    tag.startsWith(POMODORO_TAG_PREFIX)
  );
}

function pomodoroActiveTags(host: ReturnType<typeof openHost>): string[] {
  return [...host.systemNotifications.active.keys()].filter((tag) =>
    tag.startsWith(POMODORO_TAG_PREFIX)
  );
}

function onlyPomodoroScheduledTag(host: ReturnType<typeof openHost>): string {
  const tags = pomodoroScheduledTags(host);
  expect(tags).toHaveLength(1);
  return tags[0];
}

type AlertResult = null | { error: "limit"; message: string };

function recordingClient(options: { exactTiming?: boolean } = {}) {
  const system = vi.fn(async (_input: unknown): Promise<AlertResult> => null);
  const cancel = vi.fn(async (_input: { id: string }): Promise<null> => null);
  const systemStatus = vi.fn(async () => ({
    permission: "granted" as const,
    canScheduleWhileClosed: true,
    exactTiming: options.exactTiming ?? true,
  }));
  const client = {
    storage: { get: async () => undefined, set: async () => {} },
    notifications: { system, cancel, systemStatus },
  } as unknown as PluginClient;
  return { client, system, cancel, systemStatus };
}

const DEFAULT_SNAPSHOT = {
  state: INITIAL_CYCLE,
  settings: DEFAULT_POMODORO_SETTINGS,
  today: { day: 0, count: 0 },
};

describe("Clock Pomodoro core", () => {
  afterEach(async () => {
    vi.useRealTimers();
    const pending = openHosts.splice(0);
    for (const host of pending) await host.stop();
  });

  it("falls back to the default Cycle when storage is malformed", async () => {
    const values: unknown[] = [
      "nonsense",
      42,
      { state: { status: "running" } },
      { state: { phase: "pomodoro", pomodoro: 1, status: "running" } },
      { state: { phase: "nap", pomodoro: 1, status: "idle" } },
      { state: { phase: "pomodoro", pomodoro: 0, status: "idle" } },
      { state: { phase: "pomodoro", pomodoro: 1, status: "paused", remaining: "soon" } },
    ];

    for (const value of values) {
      const storage = new Map<string, unknown>([["pomodoro", value]]);
      const host = openHost(storage);
      const pomodoro = createPomodoro(createPluginClient(host.port));
      await pomodoro.load();
      expect(pomodoro.snapshot()).toEqual(DEFAULT_SNAPSHOT);
    }
  });

  it("keeps the valid settings and today fields when the others are malformed", async () => {
    const storage = new Map<string, unknown>([
      [
        "pomodoro",
        {
          state: { phase: "shortBreak", pomodoro: 2, status: "idle" },
          settings: {
            pomodoroMinutes: 50,
            shortBreakMinutes: -1,
            longBreakMinutes: 1.5,
            longBreakEvery: 0,
            autoStartBreaks: "yes",
            autoStartPomodoros: true,
          },
          today: { day: 12, count: 3 },
        },
      ],
    ]);
    const host = openHost(storage);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();

    expect(pomodoro.snapshot()).toEqual({
      state: { phase: "shortBreak", pomodoro: 2, status: "idle" },
      settings: { ...DEFAULT_POMODORO_SETTINGS, pomodoroMinutes: 50, autoStartPomodoros: true },
      today: { day: 12, count: 3 },
    });
  });

  it("falls back on an out-of-range stored value field by field", async () => {
    const storage = new Map<string, unknown>([
      [
        "pomodoro",
        {
          state: INITIAL_CYCLE,
          settings: {
            pomodoroMinutes: 0,
            shortBreakMinutes: 100,
            longBreakMinutes: 45,
            longBreakEvery: 13,
            autoStartBreaks: true,
            autoStartPomodoros: false,
          },
          today: { day: 0, count: 0 },
        },
      ],
    ]);
    const host = openHost(storage);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();

    expect(pomodoro.snapshot().settings).toEqual({
      ...DEFAULT_POMODORO_SETTINGS,
      longBreakMinutes: 45,
      autoStartBreaks: true,
    });
  });

  it("schedules the end Alert under a unique Pomodoro id when a phase starts", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.start();

    const state = pomodoro.snapshot().state;
    if (state.status !== "running") throw new Error("the Cycle should be running");
    await vi.waitFor(() => {
      const tag = onlyPomodoroScheduledTag(host);
      expect(host.systemNotifications.scheduled.get(tag)?.at).toBe(state.endsAt);
    });
    expect(host.systemNotifications.scheduled.get(onlyPomodoroScheduledTag(host))).toMatchObject({
      title: "Clock: Pomodoro",
      body: "Your Pomodoro ended. Time for a break.",
    });
  });

  it("cancels the Alert when paused", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.start();
    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toHaveLength(1));

    pomodoro.pause();
    expect(pomodoro.snapshot().state.status).toBe("paused");
    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toEqual([]));
  });

  it("cancels the Alert and returns to Pomodoro 1 on reset", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.start();
    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toHaveLength(1));

    pomodoro.reset();
    expect(pomodoro.snapshot().state).toEqual(INITIAL_CYCLE);
    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toEqual([]));
    expect(pomodoroActiveTags(host)).toEqual([]);
  });

  it("cancels the Alert when skipped", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.start();
    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toHaveLength(1));
    const tag = onlyPomodoroScheduledTag(host);

    pomodoro.skip();

    expect(pomodoro.snapshot().state.status).toBe("idle");
    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toEqual([]));
    expect(host.systemNotifications.log).toContainEqual({ kind: "cancelled", tag });
  });

  it("keeps one live Alert when the same running phase is scheduled again", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.start();
    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toHaveLength(1));
    const tag = onlyPomodoroScheduledTag(host);

    pomodoro.start();

    expect(pomodoroScheduledTags(host)).toEqual([tag]);
    expect(
      host.systemNotifications.log.filter(
        (entry) => entry.tag === tag && entry.kind === "scheduled"
      )
    ).toHaveLength(1);
  });

  it("cancels every live Alert when the Plugin is disabled", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.start();
    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toHaveLength(1));

    host.setGranted([]);

    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toEqual([]));
    expect(pomodoroActiveTags(host)).toEqual([]);
  });

  it("re-arms a stored running phase under the id the previous instance used", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const firstHost = openHost(storage);
    jumpTo(start);
    const first = createPomodoro(createPluginClient(firstHost.port));
    await first.load();
    first.setSettings({ pomodoroMinutes: 1, shortBreakMinutes: 1, autoStartBreaks: true });
    first.start();
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() =>
      expect(first.snapshot().state).toMatchObject({ phase: "shortBreak", status: "running" })
    );
    await vi.waitFor(() =>
      expect(storedSnapshot(storage)?.state).toMatchObject({
        phase: "shortBreak",
        status: "running",
      })
    );
    const tag = onlyPomodoroScheduledTag(firstHost);

    const secondHost = openHost(storage);
    const second = createPomodoro(createPluginClient(secondHost.port));
    await second.load();

    await vi.waitFor(() => expect(pomodoroScheduledTags(secondHost)).toEqual([tag]));
  });

  it("withdraws an ended Alert when the platform times it exactly", async () => {
    jumpTo(Date.now());
    const { client, cancel } = recordingClient();
    const pomodoro = createPomodoro(client);
    await pomodoro.load();
    pomodoro.setSettings({ pomodoroMinutes: 1 });
    pomodoro.start();

    await vi.advanceTimersByTimeAsync(60_000);

    await vi.waitFor(() =>
      expect(cancel).toHaveBeenCalledWith({
        id: expect.stringContaining("pomodoro-pomodoro-"),
      })
    );
  });

  it("keeps an ended Alert when the platform cannot time it exactly", async () => {
    jumpTo(Date.now());
    const { client, cancel, systemStatus } = recordingClient({ exactTiming: false });
    const pomodoro = createPomodoro(client);
    await pomodoro.load();
    pomodoro.setSettings({ pomodoroMinutes: 1 });
    pomodoro.start();

    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(systemStatus).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(0);

    expect(cancel).not.toHaveBeenCalled();
  });

  it("retries a phase Alert the host refused for the pending limit", async () => {
    jumpTo(Date.now());
    const { client, system } = recordingClient();
    system.mockResolvedValueOnce({ error: "limit", message: "full" });
    const pomodoro = createPomodoro(client);
    await pomodoro.load();
    pomodoro.start();
    await vi.waitFor(() => expect(system).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    await Promise.resolve();

    pomodoro.start();

    expect(system).toHaveBeenCalledTimes(2);
  });

  it("counts the Pomodoro and idles on the Short Break when autoStartBreaks is off", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.setSettings({ pomodoroMinutes: 1 });
    pomodoro.start();
    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toHaveLength(1));
    const tag = onlyPomodoroScheduledTag(host);
    expect(host.systemNotifications.scheduled.get(tag)?.at).toBe(start + 60_000);

    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() =>
      expect(pomodoro.snapshot().state).toEqual({
        phase: "shortBreak",
        pomodoro: 1,
        status: "idle",
      })
    );
    expect(pomodoro.snapshot().today.count).toBe(1);
    expect(pomodoroScheduledTags(host)).toEqual([]);
    const log = host.systemNotifications.log;
    await vi.waitFor(() => {
      const sent = log.findIndex((entry) => entry.kind === "sent" && entry.tag === tag);
      const cancelled = log.findIndex((entry) => entry.kind === "cancelled" && entry.tag === tag);
      expect(sent).toBeGreaterThanOrEqual(0);
      expect(cancelled).toBeGreaterThan(sent);
    });
  });

  it("starts the Short Break under a new id without resending the ended Alert", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.setSettings({ pomodoroMinutes: 1, shortBreakMinutes: 1, autoStartBreaks: true });
    pomodoro.start();
    const breakEndsAt = start + 120_000;
    await vi.waitFor(() => expect(pomodoroScheduledTags(host)).toHaveLength(1));
    const pomodoroTag = onlyPomodoroScheduledTag(host);

    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() =>
      expect(pomodoro.snapshot().state).toEqual({
        phase: "shortBreak",
        pomodoro: 1,
        status: "running",
        endsAt: breakEndsAt,
      })
    );
    expect(pomodoro.snapshot().today.count).toBe(1);
    await vi.waitFor(() => {
      const tag = onlyPomodoroScheduledTag(host);
      expect(tag).not.toBe(pomodoroTag);
      expect(host.systemNotifications.scheduled.get(tag)?.at).toBe(breakEndsAt);
    });
    const breakTag = onlyPomodoroScheduledTag(host);
    expect(host.systemNotifications.scheduled.get(breakTag)).toMatchObject({
      title: "Clock: Short break",
      body: "Your break ended. Time for the next Pomodoro.",
    });
    expect(host.systemNotifications.log).toContainEqual(
      expect.objectContaining({
        kind: "sent",
        tag: pomodoroTag,
        body: "Your Pomodoro ended. Time for a break.",
      })
    );
    expect(
      host.systemNotifications.log.filter(
        (entry) => entry.tag === pomodoroTag && entry.kind === "scheduled"
      )
    ).toHaveLength(1);
    await vi.waitFor(() =>
      expect(host.systemNotifications.log).toContainEqual({
        kind: "cancelled",
        tag: pomodoroTag,
      })
    );
    expect(pomodoroActiveTags(host)).toEqual([]);
  });

  it("sends the last Pomodoro of the cycle to the Long Break", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.setSettings({ pomodoroMinutes: 1, shortBreakMinutes: 1, longBreakEvery: 2 });

    pomodoro.start();
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() =>
      expect(pomodoro.snapshot().state).toEqual({
        phase: "shortBreak",
        pomodoro: 1,
        status: "idle",
      })
    );

    pomodoro.skip();
    expect(pomodoro.snapshot().state).toEqual({ phase: "pomodoro", pomodoro: 2, status: "idle" });

    pomodoro.start();
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() =>
      expect(pomodoro.snapshot().state).toEqual({
        phase: "longBreak",
        pomodoro: 2,
        status: "idle",
      })
    );
    expect(pomodoro.snapshot().today.count).toBe(2);
  });

  it("counts each started Pomodoro skipped through a whole Cycle", async () => {
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(Date.now());
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.setSettings({ longBreakEvery: 2 });

    for (let step = 0; step < 4; step++) {
      pomodoro.start();
      pomodoro.skip();
    }

    expect(pomodoro.snapshot().state).toEqual({ phase: "pomodoro", pomodoro: 1, status: "idle" });
    expect(pomodoro.snapshot().today.count).toBe(2);
    await vi.waitFor(() =>
      expect((storedSnapshot(storage)?.today as { count: number })?.count).toBe(2)
    );
  });

  it("counts a paused Pomodoro that is skipped", async () => {
    const host = openHost(new Map());
    jumpTo(Date.now());
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.start();
    pomodoro.pause();

    pomodoro.skip();

    expect(pomodoro.snapshot().today.count).toBe(1);
  });

  it("counts no Pomodoro skipped before it started, nor a skipped break", async () => {
    const host = openHost(new Map());
    jumpTo(Date.now());
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();

    pomodoro.skip();
    pomodoro.start();
    pomodoro.skip();

    expect(pomodoro.snapshot().state).toEqual({ phase: "pomodoro", pomodoro: 2, status: "idle" });
    expect(pomodoro.snapshot().today.count).toBe(0);
  });

  it("counts a Pomodoro that ended while closed once, not again when it is skipped", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    storage.set("pomodoro", {
      state: { phase: "pomodoro", pomodoro: 1, status: "running", endsAt: start - 60_000 },
      settings: DEFAULT_POMODORO_SETTINGS,
      today: { day: 0, count: 0 },
    });
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();

    pomodoro.skip();

    expect(pomodoro.snapshot().state).toEqual({ phase: "shortBreak", pomodoro: 1, status: "idle" });
    expect(pomodoro.snapshot().today.count).toBe(1);
  });

  it("keeps a running phase's end and a paused phase's remaining when the settings change", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.start();
    const running = pomodoro.snapshot().state;
    if (running.status !== "running") throw new Error("the Cycle should be running");
    expect(running.endsAt).toBe(start + 25 * 60_000);

    pomodoro.setSettings({ pomodoroMinutes: 50, longBreakMinutes: 60 });
    expect(pomodoro.snapshot().settings.pomodoroMinutes).toBe(50);
    expect(pomodoro.snapshot().state).toEqual(running);

    await vi.advanceTimersByTimeAsync(10_000);
    pomodoro.pause();
    const paused = pomodoro.snapshot().state;
    if (paused.status !== "paused") throw new Error("the Cycle should be paused");
    expect(paused.remaining).toBe(25 * 60_000 - 10_000);
    pomodoro.setSettings({ pomodoroMinutes: 1 });
    expect(pomodoro.snapshot().state).toEqual(paused);
  });

  it("makes the next break the Long Break when longBreakEvery falls below the current Pomodoro", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>([
      [
        "pomodoro",
        {
          state: { phase: "pomodoro", pomodoro: 3, status: "idle" },
          settings: DEFAULT_POMODORO_SETTINGS,
          today: { day: 0, count: 0 },
        },
      ],
    ]);
    const host = openHost(storage);
    jumpTo(start);
    const pomodoro = createPomodoro(createPluginClient(host.port));
    await pomodoro.load();
    pomodoro.start();

    pomodoro.setSettings({ longBreakEvery: 2 });
    pomodoro.skip();

    expect(pomodoro.snapshot().state).toEqual({
      phase: "longBreak",
      pomodoro: 3,
      status: "idle",
    });
  });

  it("reports a phase that ended while closed without advancing it", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const endsAt = start - 60_000;
    storage.set("pomodoro", {
      state: { phase: "pomodoro", pomodoro: 2, status: "running", endsAt },
      settings: DEFAULT_POMODORO_SETTINGS,
      today: { day: 0, count: 0 },
    });

    const pomodoro = createPomodoro(createPluginClient(host.port));
    const ended = await pomodoro.load();

    expect(ended).toEqual({ phase: "pomodoro", endedAt: endsAt });
    expect(pomodoro.snapshot().state).toEqual({
      phase: "pomodoro",
      pomodoro: 2,
      status: "ended",
      endedAt: endsAt,
    });
    expect(pomodoro.snapshot().today.count).toBe(1);
    expect(host.notifications).toEqual([]);
    expect(pomodoroScheduledTags(host)).toEqual([]);
    await vi.waitFor(() =>
      expect(storedSnapshot(storage)?.state).toMatchObject({ status: "ended" })
    );
  });

  it("resends the Alert and holds the end when the phase is still running", async () => {
    const start = Date.now();
    const storage = new Map<string, unknown>();
    const host = openHost(storage);
    jumpTo(start);
    const endsAt = start + 60_000;
    storage.set("pomodoro", {
      state: { phase: "longBreak", pomodoro: 4, status: "running", endsAt },
      settings: { ...DEFAULT_POMODORO_SETTINGS, longBreakMinutes: 1 },
      today: { day: 0, count: 0 },
    });

    const pomodoro = createPomodoro(createPluginClient(host.port));
    const ended = await pomodoro.load();

    expect(ended).toBeNull();
    expect(pomodoro.snapshot().state.status).toBe("running");
    await vi.waitFor(() => {
      const tag = onlyPomodoroScheduledTag(host);
      expect(host.systemNotifications.scheduled.get(tag)?.at).toBe(endsAt);
    });
    expect(host.systemNotifications.scheduled.get(onlyPomodoroScheduledTag(host))).toMatchObject({
      title: "Clock: Long break",
    });
    expect(host.notifications).toEqual([]);
  });

  it("persists settings across a new Cycle and load", async () => {
    const storage = new Map<string, unknown>();
    const first = openHost(storage);
    const one = createPomodoro(createPluginClient(first.port));
    await one.load();
    one.setSettings({ pomodoroMinutes: 50, autoStartBreaks: true });
    await vi.waitFor(() =>
      expect(storedSnapshot(storage)?.settings).toMatchObject({ pomodoroMinutes: 50 })
    );

    const second = openHost(storage);
    const two = createPomodoro(createPluginClient(second.port));
    await two.load();

    expect(two.snapshot().settings).toEqual({
      ...DEFAULT_POMODORO_SETTINGS,
      pomodoroMinutes: 50,
      autoStartBreaks: true,
    });
  });
});
