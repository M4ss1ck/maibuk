import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTOSAVE_DELAY_MS, createAutosave } from "./autosave";

function manualTimers() {
  let next = 0;
  const timers = new Map<number, () => void>();
  return {
    setTimer(callback: () => void): number {
      const handle = ++next;
      timers.set(handle, callback);
      return handle;
    },
    clearTimer(handle: unknown): void {
      timers.delete(handle as number);
    },
    runAll(): void {
      const callbacks = [...timers.values()];
      timers.clear();
      for (const callback of callbacks) callback();
    },
    size(): number {
      return timers.size;
    },
  };
}

describe("createAutosave", () => {
  it("debounces a burst of edits and saves only the last document", async () => {
    const saves: string[] = [];
    const timers = manualTimers();
    const autosave = createAutosave<string>({
      save: async (doc) => {
        saves.push(doc);
      },
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    autosave.schedule("a");
    autosave.schedule("b");
    autosave.schedule("c");
    expect(timers.size()).toBe(1);

    timers.runAll();
    await autosave.flush();
    expect(saves).toEqual(["c"]);
  });

  it("saves a pending document immediately on flush and clears its timer", async () => {
    const saves: string[] = [];
    const timers = manualTimers();
    const autosave = createAutosave<string>({
      save: async (doc) => {
        saves.push(doc);
      },
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    autosave.schedule("closing");
    expect(timers.size()).toBe(1);

    await autosave.flush();

    expect(saves).toEqual(["closing"]);
    expect(timers.size()).toBe(0);
    timers.runAll();
    expect(saves).toEqual(["closing"]);
  });

  it("never overlaps saves: a schedule during a save waits for it", async () => {
    let releaseFirst!: () => void;
    const first = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const saves: string[] = [];
    const timers = manualTimers();
    const autosave = createAutosave<string>({
      save: async (doc) => {
        saves.push(doc);
        if (doc === "first") await first;
      },
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    autosave.schedule("first");
    timers.runAll();
    await vi.waitFor(() => expect(saves).toEqual(["first"]));

    autosave.schedule("second");
    timers.runAll();
    await Promise.resolve();
    await Promise.resolve();
    expect(saves).toEqual(["first"]);

    releaseFirst();
    await autosave.flush();
    expect(saves).toEqual(["first", "second"]);
  });

  it("gives a schedule during a save its own quiet period", async () => {
    let releaseFirst!: () => void;
    const first = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstDone = false;
    const saves: string[] = [];
    const timers = manualTimers();
    const autosave = createAutosave<string>({
      save: async (doc) => {
        saves.push(doc);
        if (doc === "first") {
          await first;
          firstDone = true;
        }
      },
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    autosave.schedule("first");
    timers.runAll();
    await vi.waitFor(() => expect(saves).toEqual(["first"]));

    autosave.schedule("second");
    releaseFirst();
    await vi.waitFor(() => expect(firstDone).toBe(true));
    await Promise.resolve();
    await Promise.resolve();
    expect(saves).toEqual(["first"]);
    expect(timers.size()).toBe(1);

    timers.runAll();
    await autosave.flush();
    expect(saves).toEqual(["first", "second"]);
  });

  it("reports a failed save and keeps the document pending for the next flush", async () => {
    let attempts = 0;
    const errors: unknown[] = [];
    const timers = manualTimers();
    const autosave = createAutosave<string>({
      save: async () => {
        attempts++;
        if (attempts === 1) throw new Error("storage-full");
      },
      onError: (error) => errors.push(error),
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    autosave.schedule("kept");
    timers.runAll();
    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(errors[0]).toBeInstanceOf(Error);
    expect(attempts).toBe(1);

    await autosave.flush();
    expect(attempts).toBe(2);
  });

  it("reports whether a document is still pending after a flush", async () => {
    let fail = true;
    const timers = manualTimers();
    const autosave = createAutosave<string>({
      save: async () => {
        if (fail) throw new Error("storage-full");
      },
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    autosave.schedule("kept");
    await autosave.flush();
    expect(autosave.hasPending).toBe(true);

    fail = false;
    await autosave.flush();
    expect(autosave.hasPending).toBe(false);
  });

  it("uses a 600 ms timer when none is injected", async () => {
    vi.useFakeTimers();
    try {
      const saves: string[] = [];
      const autosave = createAutosave<string>({
        save: async (doc) => {
          saves.push(doc);
        },
      });

      autosave.schedule("later");
      await vi.advanceTimersByTimeAsync(599);
      expect(saves).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      await vi.waitFor(() => expect(saves).toEqual(["later"]));
    } finally {
      vi.useRealTimers();
    }
  });

  describe("after a failed save", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    async function attemptsIn(ms: number, save: { mock: { calls: unknown[][] } }) {
      const before = save.mock.calls.length;
      await vi.advanceTimersByTimeAsync(ms);
      return save.mock.calls.length - before;
    }

    it("tries again after 2 s, doubling up to 60 s, until it is saved", async () => {
      const save = vi.fn<(doc: string) => Promise<void>>().mockRejectedValue(new Error("full"));
      const autosave = createAutosave<string>({ save });
      autosave.schedule("kept");
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
      expect(save).toHaveBeenCalledOnce();
      for (const seconds of [2, 4, 8, 16, 32, 60, 60]) {
        expect(await attemptsIn(seconds * 1000 - 1, save)).toBe(0);
        expect(await attemptsIn(1, save)).toBe(1);
      }

      save.mockResolvedValue(undefined);
      expect(await attemptsIn(60_000, save)).toBe(1);
      expect(autosave.hasPending).toBe(false);
      expect(await attemptsIn(600_000, save)).toBe(0);
    });

    it("saves the newest document, and starts at 2 s again after a success", async () => {
      const save = vi.fn<(doc: string) => Promise<void>>().mockRejectedValueOnce(new Error("full"));
      const autosave = createAutosave<string>({ save });
      autosave.schedule("old");
      await autosave.flush();
      autosave.schedule("new");
      expect(await attemptsIn(AUTOSAVE_DELAY_MS, save)).toBe(1);
      expect(save).toHaveBeenLastCalledWith("new");
      expect(await attemptsIn(60_000, save)).toBe(0);

      save.mockRejectedValueOnce(new Error("full"));
      autosave.schedule("last");
      await autosave.flush();
      expect(await attemptsIn(2000, save)).toBe(1);
      expect(autosave.hasPending).toBe(false);
    });
  });
});
