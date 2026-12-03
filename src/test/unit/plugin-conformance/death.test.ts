import { describe, expect, it } from "vitest";

import { FIXTURE_HEALTHY_ID, FIXTURE_HOSTILE_ID } from "@/features/plugins/conformance/checks";
import type { ConformanceLaunchReport } from "@/features/plugins/conformance/types";
import {
  BACKGROUND_DEATH_CHECK_ID,
  backgroundDeathCheck,
  foregroundDeathCheck,
  t8DeathVictim,
} from "@/test/support/plugin-conformance/death";

// The Android death phase's background-death rule (#922). Pure, so every branch
// is tested without a device, an adb, or a WebView: the app is launched,
// backgrounded, its renderer killed, and relaunched by the process shell.

function report(
  plugins: { id: string; enabled: boolean }[],
  notices: string[] = []
): ConformanceLaunchReport {
  return { plugins, notices };
}

const before = report([
  { id: "example.alpha", enabled: true },
  { id: "example.beta", enabled: true },
]);

describe("BACKGROUND_DEATH_CHECK_ID", () => {
  it("is death-background", () => {
    expect(BACKGROUND_DEATH_CHECK_ID).toBe("death-background");
  });
});

describe("backgroundDeathCheck", () => {
  it("fails when the app posted no launch report before the kill", () => {
    expect(backgroundDeathCheck({ before: null, processExited: true, after: before })).toEqual({
      id: "death-background",
      status: "fail",
      detail: "the app posted no launch report before the renderer was killed",
    });
  });

  it("fails when the app process did not exit", () => {
    expect(backgroundDeathCheck({ before, processExited: false, after: before })).toEqual({
      id: "death-background",
      status: "fail",
      detail: "the app process did not exit after its renderer died in the background",
    });
  });

  it("fails when the app posted no launch report after the relaunch", () => {
    expect(backgroundDeathCheck({ before, processExited: true, after: null })).toEqual({
      id: "death-background",
      status: "fail",
      detail: "the app did not come back, or posted no launch report, after the relaunch",
    });
  });

  it("fails naming the Plugins missing or disabled after the death", () => {
    const after = report([
      { id: "example.alpha", enabled: false },
      { id: "example.gamma", enabled: true },
    ]);
    expect(backgroundDeathCheck({ before, processExited: true, after })).toEqual({
      id: "death-background",
      status: "fail",
      detail: "the relaunched app lost enabled Plugins: example.alpha, example.beta",
    });
  });

  it("fails naming the notices after the relaunch", () => {
    const after = report(before.plugins, ["Plugin failed to start", "Worker crashed"]);
    expect(backgroundDeathCheck({ before, processExited: true, after })).toEqual({
      id: "death-background",
      status: "fail",
      detail: "the relaunched app posted notices: Plugin failed to start, Worker crashed",
    });
  });

  it("passes on a cold start with every Plugin still enabled and no notice", () => {
    expect(backgroundDeathCheck({ before, processExited: true, after: before })).toEqual({
      id: "death-background",
      status: "pass",
      detail: "cold start with 2 Plugins still enabled and no notice",
    });
  });
});

// The Android foreground death rule (#928): T8 kills the renderer in the
// foreground and the app restarts itself; the rule compares the launch report
// before T8 with the one after the rebirth.
const fixtureBefore = report([
  { id: FIXTURE_HOSTILE_ID, enabled: true },
  { id: FIXTURE_HEALTHY_ID, enabled: true },
]);
const survived = report(
  [
    { id: FIXTURE_HOSTILE_ID, enabled: false },
    { id: FIXTURE_HEALTHY_ID, enabled: true },
  ],
  ["Plugin fixture-hostile was disabled after it crashed"]
);

describe("foregroundDeathCheck", () => {
  it("fails when the app posted no launch report before T8", () => {
    expect(foregroundDeathCheck({ before: null, after: survived })).toEqual({
      id: "T8-oom",
      status: "fail",
      detail: "the app posted no launch report before T8",
    });
  });

  it("fails when the app did not come back after the death", () => {
    expect(foregroundDeathCheck({ before: fixtureBefore, after: null })).toEqual({
      id: "T8-oom",
      status: "fail",
      detail: "the app did not come back after its renderer died during T8",
    });
  });

  it("reports unmeasured when the app process, not its renderer, was the victim", () => {
    expect(foregroundDeathCheck({ before: fixtureBefore, after: null, victim: "app" })).toEqual({
      id: "T8-oom",
      status: "unmeasured",
      detail:
        "the low-memory killer took the app process, not its renderer, so T8 measured no renderer death",
    });
  });

  it("still fails when the app did not come back and the victim was not the app", () => {
    expect(
      foregroundDeathCheck({ before: fixtureBefore, after: null, victim: "renderer" })
    ).toEqual({
      id: "T8-oom",
      status: "fail",
      detail: "the app did not come back after its renderer died during T8",
    });
  });

  it("fails when the hostile Plugin is still enabled after the death", () => {
    const after = report(
      [
        { id: FIXTURE_HOSTILE_ID, enabled: true },
        { id: FIXTURE_HEALTHY_ID, enabled: true },
      ],
      ["Plugin crashed"]
    );
    expect(foregroundDeathCheck({ before: fixtureBefore, after })).toEqual({
      id: "T8-oom",
      status: "fail",
      detail: "the hostile Plugin is still enabled after the death",
    });
  });

  it("fails when the idle healthy Plugin was disabled", () => {
    const after = report(
      [
        { id: FIXTURE_HOSTILE_ID, enabled: false },
        { id: FIXTURE_HEALTHY_ID, enabled: false },
      ],
      ["Plugin crashed"]
    );
    expect(foregroundDeathCheck({ before: fixtureBefore, after })).toEqual({
      id: "T8-oom",
      status: "fail",
      detail: "the idle healthy Plugin was disabled",
    });
  });

  it("fails when no notice was shown after the death", () => {
    const after = report([
      { id: FIXTURE_HOSTILE_ID, enabled: false },
      { id: FIXTURE_HEALTHY_ID, enabled: true },
    ]);
    expect(foregroundDeathCheck({ before: fixtureBefore, after })).toEqual({
      id: "T8-oom",
      status: "fail",
      detail: "no notice was shown after the death",
    });
  });

  it("passes when the hostile Plugin is disabled, the healthy one enabled, and a notice shown", () => {
    expect(foregroundDeathCheck({ before: fixtureBefore, after: survived })).toEqual({
      id: "T8-oom",
      status: "pass",
      detail:
        "the renderer died in the foreground; fixture-hostile disabled, fixture-healthy still enabled, notice: Plugin fixture-hostile was disabled after it crashed",
    });
  });
});

// The victim rule (#1003): the Android T8 phase reads the logcat to tell
// whether the app process or its WebView renderer died first, so a run where the
// low-memory killer took the app itself is reported as unmeasured.
const START_PROC_4542 =
  "11-30 08:16:22.745 I/ActivityManager( 1626): Start proc 4542:com.massick.maibuk/u0a79 for activity com.massick.maibuk/.MainActivity";
const APP_DIED_4542 =
  "11-30 08:17:05.030 I/ActivityManager( 1626): Process com.massick.maibuk (pid 4542) has died: fore TOP ";
const RENDERER_DIED_4507 =
  "11-30 08:37:51.336 I/ActivityManager( 1587): Process com.android.webview:sandboxed_process0 (pid 4507) has died: fore TOP ";
const APP_DIED_4469 =
  "11-30 08:37:51.671 I/ActivityManager( 1587): Process com.massick.maibuk (pid 4469) has died: vis  +99TOP ";
const PHOENIX_DIED_4702 =
  "11-30 08:37:51.691 I/ActivityManager( 1587): Process com.massick.maibuk:phoenix (pid 4702) has died: fore TOP ";

function logcat(...lines: string[]): string {
  return lines.join("\n");
}

describe("t8DeathVictim", () => {
  it("reports the app when the app process died first", () => {
    expect(t8DeathVictim(logcat(START_PROC_4542, APP_DIED_4542), 4542)).toBe("app");
  });

  it("reports the renderer when it died before the app in the same attempt", () => {
    expect(
      t8DeathVictim(
        logcat(START_PROC_4542, RENDERER_DIED_4507, APP_DIED_4542, PHOENIX_DIED_4702),
        4542
      )
    ).toBe("renderer");
  });

  it("ignores a renderer death before the Start proc line", () => {
    expect(t8DeathVictim(logcat(RENDERER_DIED_4507, START_PROC_4542, APP_DIED_4542), 4542)).toBe(
      "app"
    );
  });

  it("ignores a death of another pid of the package", () => {
    expect(t8DeathVictim(logcat(START_PROC_4542, APP_DIED_4469), 4542)).toBe("unknown");
  });

  it("reports unknown for an empty logcat", () => {
    expect(t8DeathVictim("", 4542)).toBe("unknown");
  });

  it("reports unknown when only the phoenix process died", () => {
    expect(t8DeathVictim(logcat(START_PROC_4542, PHOENIX_DIED_4702), 4542)).toBe("unknown");
  });
});
