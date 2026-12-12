import { afterEach, describe, expect, it, vi } from "vitest";
import { backgroundAndKillRenderer } from "../../../e2e/conformance/android";
import { parseResumedActivity } from "../../../e2e/conformance/android-activity";

const MAIN_ACTIVITY = "com.massick.maibuk/.MainActivity";
const LAUNCHER_ACTIVITY = "com.google.android.apps.nexuslauncher/.NexusLauncherActivity";
const SANDBOX_PID = "4242";
const SANDBOX_PROCESS = `  PID NAME\n ${SANDBOX_PID} com.google.android.webview:sandboxed_process0\n`;

function activityDump(component: string): string {
  return [
    "ACTIVITY MANAGER ACTIVITIES (dumpsys activity activities)",
    "  Display #0 (activities from top to bottom):",
    `    topResumedActivity=ActivityRecord{8a4b3c2 u0 ${component} t123}`,
    "    * Task{4d5e6f7 #123 type=standard A=10123:com.massick.maibuk}",
    `      mResumedActivity: ActivityRecord{8a4b3c2 u0 ${component} t123}`,
  ].join("\n");
}

function fakeDevice(dumps: string[], ps = SANDBOX_PROCESS) {
  const pending = [...dumps];
  let rendererAlive = true;
  const shell = vi.fn(async (args: string[]) => {
    if (args[0] === "dumpsys") return pending.length > 1 ? (pending.shift() as string) : pending[0];
    if (args[0] === "ps") return rendererAlive ? ps : "  PID NAME\n";
    if (args[0] === "su") {
      rendererAlive = false;
      return "";
    }
    return "";
  });
  return { shell } as unknown as Parameters<typeof backgroundAndKillRenderer>[0];
}

afterEach(() => {
  vi.useRealTimers();
});

describe("parseResumedActivity()", () => {
  it("reads Maibuk's Activity from the resumed record", () => {
    expect(parseResumedActivity(activityDump(MAIN_ACTIVITY))).toBe(MAIN_ACTIVITY);
  });

  it("reads another app's resumed Activity", () => {
    expect(parseResumedActivity(activityDump(LAUNCHER_ACTIVITY))).toBe(LAUNCHER_ACTIVITY);
  });

  it("returns null when nothing is resumed", () => {
    expect(
      parseResumedActivity("  topResumedActivity=null\n  mResumedActivity: null\n")
    ).toBeNull();
  });

  it("skips a null record to find a resumed one below it", () => {
    const dump = `topResumedActivity=null\nmResumedActivity: ActivityRecord{8a4b3c2 u0 ${MAIN_ACTIVITY} t123}`;
    expect(parseResumedActivity(dump)).toBe(MAIN_ACTIVITY);
  });

  it("returns null for unexpected output", () => {
    expect(
      parseResumedActivity(
        `Activity Manager dump\n  mLastPausedActivity: ActivityRecord{8a4b3c2 u0 ${MAIN_ACTIVITY} t123}\n`
      )
    ).toBeNull();
  });

  it("returns null for empty output", () => {
    expect(parseResumedActivity("")).toBeNull();
  });
});

describe("backgroundAndKillRenderer()", () => {
  it("polls until the Activity leaves the resumed state, then kills the renderer", async () => {
    vi.useFakeTimers();
    const device = fakeDevice([activityDump(MAIN_ACTIVITY), activityDump(LAUNCHER_ACTIVITY)]);

    const done = backgroundAndKillRenderer(device);
    await vi.advanceTimersByTimeAsync(100);
    await done;

    expect(device.shell).toHaveBeenCalledTimes(6);
    expect(device.shell).toHaveBeenCalledWith(["su", "0", "kill", "-9", SANDBOX_PID]);
  });

  it("throws without killing anything when the Activity never leaves resumed", async () => {
    vi.useFakeTimers();
    const device = fakeDevice([activityDump(MAIN_ACTIVITY)]);

    const done = backgroundAndKillRenderer(device);
    const rejection = expect(done).rejects.toThrow(
      `${MAIN_ACTIVITY} never left the resumed state within 5000 ms`
    );
    await vi.advanceTimersByTimeAsync(5000);
    await rejection;

    expect(device.shell).not.toHaveBeenCalledWith(["ps", "-A", "-o", "PID,NAME"]);
    expect(device.shell).not.toHaveBeenCalledWith(expect.arrayContaining(["su"]));
  });
});
