import { describe, expect, it, vi } from "vitest";
import {
  isVanishedPidKillError,
  sandboxRendererPids,
  survivingRendererPids,
  waitForRendererGone,
} from "../../../e2e/conformance/android-renderer";

const PS_OUTPUT = `  PID NAME
 1234 com.massick.maibuk
 2345 com.google.android.webview:sandboxed_process0
 3456 com.google.android.webview:sandboxed_process1
 4567 com.android.chrome
   ab com.google.android.webview:sandboxed_process2
`;

describe("sandboxRendererPids()", () => {
  it("returns only numeric pids whose process name is a :sandbox renderer", () => {
    expect(sandboxRendererPids(PS_OUTPUT)).toEqual(["2345", "3456"]);
  });

  it("returns nothing for header-only output", () => {
    expect(sandboxRendererPids("  PID NAME\n")).toEqual([]);
  });
});

describe("isVanishedPidKillError()", () => {
  it("tolerates a kill that only failed on pids which no longer exist", () => {
    expect(
      isVanishedPidKillError(
        new Error("adb shell su 0 kill -9 2345 failed: kill: 2345: No such process")
      )
    ).toBe(true);
  });

  it("tolerates the shell builtin's no-such-process wording", () => {
    expect(isVanishedPidKillError(new Error("kill: (2345) - No such process"))).toBe(true);
  });

  it("does not tolerate a missing su", () => {
    expect(
      isVanishedPidKillError(
        new Error("adb shell su 0 kill -9 2345 failed: /system/bin/sh: su: not found")
      )
    ).toBe(false);
  });

  it("does not tolerate a denied permission", () => {
    expect(isVanishedPidKillError(new Error("kill: 2345: Operation not permitted"))).toBe(false);
  });

  it("does not tolerate a mixed failure", () => {
    expect(
      isVanishedPidKillError(
        new Error("kill: 2345: No such process\nkill: 3456: Operation not permitted")
      )
    ).toBe(false);
  });

  it("does not tolerate an adb transport error", () => {
    expect(
      isVanishedPidKillError(new Error("adb shell su 0 kill -9 2345 failed: error: device offline"))
    ).toBe(false);
  });

  it("does not tolerate an empty failure message", () => {
    expect(isVanishedPidKillError(new Error(""))).toBe(false);
  });
});

describe("survivingRendererPids()", () => {
  it("returns only targeted pids that are still listed", () => {
    expect(survivingRendererPids(["2345", "3456"], ["3456", "9999"])).toEqual(["3456"]);
  });
});

describe("waitForRendererGone()", () => {
  it("resolves once the targeted pids are gone", async () => {
    const listRemaining = vi.fn().mockResolvedValueOnce(["2345"]).mockResolvedValueOnce([]);

    await waitForRendererGone(["2345"], listRemaining, { attempts: 3, delayMs: 0 });

    expect(listRemaining).toHaveBeenCalledTimes(2);
  });

  it("throws naming the surviving pids after the retry window", async () => {
    const listRemaining = vi.fn().mockResolvedValue(["2345", "9999"]);

    await expect(
      waitForRendererGone(["2345"], listRemaining, { attempts: 3, delayMs: 0 })
    ).rejects.toThrow(/WebView renderer survived the kill \(pids 2345\)/);
    expect(listRemaining).toHaveBeenCalledTimes(3);
  });

  it("resolves without retrying when no targeted pid is listed", async () => {
    const listRemaining = vi.fn().mockResolvedValue(["9999"]);

    await waitForRendererGone(["2345"], listRemaining, { attempts: 3, delayMs: 0 });

    expect(listRemaining).toHaveBeenCalledTimes(1);
  });
});
