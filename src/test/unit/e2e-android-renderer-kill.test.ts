import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backgroundAndKillRenderer } from "../../../e2e/conformance/android";
import {
  isRendererKillInfrastructureError,
  sandboxRendererPids,
  survivingRendererPids,
  waitForRendererGone,
} from "../../../e2e/conformance/android-renderer";
import type { AndroidDevice } from "../../../e2e/frames/android";

const PS_OUTPUT = `  PID NAME
 1234 com.massick.maibuk
 2345 com.google.android.webview:sandboxed_process0
 3456 com.google.android.webview:sandboxed_process1
 4567 com.android.chrome
   ab com.google.android.webview:sandboxed_process2
`;

const SANDBOX_PS = `  PID NAME
 2345 com.google.android.webview:sandboxed_process0
`;

const NO_SANDBOX_PS = `  PID NAME
 1234 com.massick.maibuk
`;

function fakeDevice(options: { ps: string[]; kill?: () => Promise<string> }): AndroidDevice {
  let listings = 0;
  return {
    serial: "emulator-5554",
    model: "test",
    abi: "x86_64",
    androidVersion: "14",
    packageName: "com.massick.maibuk",
    shell: vi.fn(async (args: string[]) => {
      if (args[0] === "ps") {
        const output = options.ps[Math.min(listings, options.ps.length - 1)] ?? "";
        listings += 1;
        return output;
      }
      if (args[0] === "su") return options.kill ? options.kill() : "";
      return "";
    }),
  };
}

describe("sandboxRendererPids()", () => {
  it("returns only numeric pids whose process name is a :sandbox renderer", () => {
    expect(sandboxRendererPids(PS_OUTPUT)).toEqual(["2345", "3456"]);
  });

  it("returns nothing for header-only output", () => {
    expect(sandboxRendererPids("  PID NAME\n")).toEqual([]);
  });
});

describe("isRendererKillInfrastructureError()", () => {
  it("recognizes a missing su", () => {
    expect(
      isRendererKillInfrastructureError(
        new Error("adb shell su 0 kill -9 2345 failed: /system/bin/sh: su: not found")
      )
    ).toBe(true);
  });

  it("recognizes an adb transport error", () => {
    expect(
      isRendererKillInfrastructureError(
        new Error("adb shell su 0 kill -9 2345 failed: error: device offline")
      )
    ).toBe(true);
  });

  it("leaves a toybox no-such-process failure to the outcome check", () => {
    expect(
      isRendererKillInfrastructureError(new Error("kill: bad pid '2345': No such process"))
    ).toBe(false);
  });

  it("leaves toybox's ambiguous unknown-pid failure to the outcome check", () => {
    expect(isRendererKillInfrastructureError(new Error("kill: unknown pid '2345'"))).toBe(false);
  });

  it("leaves a denied kill to the outcome check", () => {
    expect(
      isRendererKillInfrastructureError(new Error("kill: 2345: Operation not permitted"))
    ).toBe(false);
  });

  it("does not treat an empty failure message as infrastructure", () => {
    expect(isRendererKillInfrastructureError(new Error(""))).toBe(false);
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

describe("backgroundAndKillRenderer()", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("throws the existing error when no :sandbox process is found", async () => {
    const device = fakeDevice({ ps: [NO_SANDBOX_PS] });

    const promise = backgroundAndKillRenderer(device);
    const rejection = expect(promise).rejects.toThrow(/no WebView renderer process/);
    await vi.runAllTimersAsync();

    await rejection;
  });

  it("tolerates a vanished-pid kill failure once the renderer is gone", async () => {
    const device = fakeDevice({
      ps: [SANDBOX_PS, NO_SANDBOX_PS],
      kill: async () => {
        throw new Error("kill: bad pid '2345': No such process");
      },
    });

    const promise = backgroundAndKillRenderer(device);
    await vi.runAllTimersAsync();

    await expect(promise).resolves.toBeUndefined();
  });

  it("throws when the renderer survives toybox's ambiguous unknown-pid failure", async () => {
    const device = fakeDevice({
      ps: [SANDBOX_PS],
      kill: async () => {
        throw new Error("kill: unknown pid '2345'");
      },
    });

    const promise = backgroundAndKillRenderer(device);
    const rejection = expect(promise).rejects.toThrow(
      /survived the kill \(pids 2345\); the kill failed: .*unknown pid '2345'/
    );
    await vi.runAllTimersAsync();

    await rejection;
  });

  it("throws when the renderer survives a kill that reported success", async () => {
    const device = fakeDevice({ ps: [SANDBOX_PS] });

    const promise = backgroundAndKillRenderer(device);
    const rejection = expect(promise).rejects.toThrow(/survived the kill \(pids 2345\)/);
    await vi.runAllTimersAsync();

    await rejection;
  });

  it("rethrows a missing su without re-listing the renderer", async () => {
    const device = fakeDevice({
      ps: [SANDBOX_PS],
      kill: async () => {
        throw new Error("/system/bin/sh: su: not found");
      },
    });

    const promise = backgroundAndKillRenderer(device);
    const rejection = expect(promise).rejects.toThrow(/su: not found/);
    await vi.runAllTimersAsync();

    await rejection;
    const psCalls = vi.mocked(device.shell).mock.calls.filter(([args]) => args[0] === "ps").length;
    expect(psCalls).toBe(1);
  });
});
