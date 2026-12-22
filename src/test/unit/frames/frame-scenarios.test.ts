import { describe, expect, it } from "vitest";
import { FRAME_BUDGETS } from "@/test/support/frames/budget";
import {
  FRAME_BENCH_USAGE,
  FrameBenchUsageError,
  parseFrameBenchArgs,
} from "@/test/support/frames/cli";
import { FRAME_SCENARIOS, scenariosFor } from "@/test/support/frames/scenarios";
import { FRAME_DRIVERS, waitForEditorSaveToSettle } from "../../../../e2e/frames/drivers";
import type { FramePage } from "../../../../e2e/frames/frame-page";
import { SEED_LIBRARIES } from "../../../../e2e/support/seed/libraries";

const ids = FRAME_SCENARIOS.map((s) => s.id);

describe("frame scenarios", () => {
  it("have unique ids", () => {
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(FRAME_SCENARIOS.map((s) => [s.id, s] as const))(
    "%s names an existing seed, a budget entry, and a driver",
    (_id, scenario) => {
      expect(Object.keys(SEED_LIBRARIES)).toContain(scenario.seed);
      expect(FRAME_BUDGETS[scenario.id]).toBeDefined();
      expect(FRAME_DRIVERS[scenario.id]).toBeDefined();
      expect(scenario.repetitions).toBeGreaterThanOrEqual(1);
    }
  );

  it("budget and drive only declared scenarios", () => {
    expect(Object.keys(FRAME_BUDGETS).sort()).toEqual([...ids].sort());
    expect(Object.keys(FRAME_DRIVERS).sort()).toEqual([...ids].sort());
  });

  it("record keystrokes exactly where the budget judges keystroke to next frame", () => {
    for (const scenario of FRAME_SCENARIOS) {
      const judged = FRAME_BUDGETS[scenario.id].overrides.inputP95Intervals !== undefined;
      expect(scenario.recordsInput, scenario.id).toBe(judged);
    }
  });

  it("time arrow handlers exactly where the budget judges handler time", () => {
    for (const scenario of FRAME_SCENARIOS) {
      const judged = FRAME_BUDGETS[scenario.id].overrides.handlerP95Ms !== undefined;
      expect(typeof FRAME_DRIVERS[scenario.id].handlerSamples === "function", scenario.id).toBe(
        judged
      );
    }
  });

  it("judge the arrow leave on both long lists and the Pane slide by dropped frames", () => {
    for (const id of ["arrow-leave-notes", "arrow-leave-chapters"]) {
      expect(FRAME_BUDGETS[id].overrides.handlerP95Ms).toBe(2);
      expect(FRAME_BUDGETS[id].overrides.inputP95Intervals).toBe(1);
      expect(FRAME_BUDGETS[id].overrides.minInputs).toBe(10);
      expect(FRAME_SCENARIOS.find((s) => s.id === id)?.recordsInput).toBe(true);
    }
    expect(FRAME_SCENARIOS.find((s) => s.id === "arrow-leave-notes")?.seed).toBe("perfManyNotes");
    expect(FRAME_SCENARIOS.find((s) => s.id === "arrow-leave-chapters")?.seed).toBe(
      "perfManyChapters"
    );
    expect(FRAME_BUDGETS["pane-slide"].overrides).toEqual({});
  });

  it("give every skipped source a reason, and the Android source a named seed", () => {
    for (const scenario of FRAME_SCENARIOS) {
      for (const reason of Object.values(scenario.skip ?? {})) {
        expect(reason?.length, scenario.id).toBeGreaterThan(20);
      }
    }
    for (const scenario of scenariosFor("android")) {
      expect(scenario.seed, scenario.id).not.toBe("empty");
    }
  });

  it("list the Android subset explicitly", () => {
    expect(scenariosFor("android").map((s) => s.id)).toEqual([
      "typing",
      "scroll",
      "canvas",
      "canvas-widgets",
      "chapter-reorder",
      "palette",
    ]);
  });

  it("scope the Plugin scenarios to the sources that can seed a Plugin Directory", () => {
    const pluginScenarios = FRAME_SCENARIOS.filter((s) => s.plugins !== undefined);
    expect(pluginScenarios.map((s) => s.id).sort()).toEqual([
      "plugin-remote-ui",
      "typing-with-echoes",
      "typing-with-highlights",
    ]);
    for (const scenario of pluginScenarios) {
      expect(scenario.plugins?.length, scenario.id).toBeGreaterThan(0);
      expect(scenario.skip?.desktop, scenario.id).toBeTruthy();
      for (const plugin of scenario.plugins ?? []) {
        expect(["fixture-bench", "maibuk-echoes"], scenario.id).toContain(plugin.id);
        expect(plugin.granted.length, scenario.id).toBeGreaterThan(0);
      }
      expect(scenario.skip?.probe, scenario.id).toBeTruthy();
      expect(scenario.skip?.android, scenario.id).toBeTruthy();
    }
    const byId = new Map(pluginScenarios.map((s) => [s.id, s]));
    for (const id of ["plugin-remote-ui", "typing-with-highlights"]) {
      expect(byId.get(id)?.plugins).toEqual([
        { id: "fixture-bench", granted: ["editor:read", "editor:decorate"] },
      ]);
    }
    expect(byId.get("typing-with-echoes")?.plugins).toEqual([
      {
        id: "maibuk-echoes",
        granted: ["library:read", "editor:read", "editor:decorate"],
        builtIn: true,
      },
    ]);
    expect(byId.get("plugin-remote-ui")?.recordsInput).toBe(false);
    expect(byId.get("typing-with-highlights")?.recordsInput).toBe(true);
    expect(byId.get("typing-with-echoes")?.recordsInput).toBe(true);
    for (const source of ["probe", "android", "desktop"] as const) {
      const ids = scenariosFor(source).map((s) => s.id);
      expect(ids, source).not.toContain("plugin-remote-ui");
      expect(ids, source).not.toContain("typing-with-highlights");
      expect(ids, source).not.toContain("typing-with-echoes");
    }
  });
});

describe("parseFrameBenchArgs()", () => {
  it("defaults to every Chromium scenario, headed, unthrottled", () => {
    expect(parseFrameBenchArgs([])).toEqual({
      source: "chromium",
      scenarios: ids,
      repeat: null,
      cpuThrottling: 1,
      engine: "webkit",
      headless: false,
      reuseBuild: false,
      out: ".bench/frames-chromium.json",
      raw: false,
      list: false,
    });
  });

  it("runs one scenario or one source by name", () => {
    expect(parseFrameBenchArgs(["--scenario", "typing"]).scenarios).toEqual(["typing"]);
    expect(
      parseFrameBenchArgs(["--scenario=typing,palette", "--scenario", "scroll"]).scenarios
    ).toEqual(["typing", "scroll", "palette"]);
    const probe = parseFrameBenchArgs(["--source", "probe", "--headless", "--repeat", "5"]);
    expect(probe).toMatchObject({ source: "probe", headless: true, repeat: 5 });
    expect(probe.out).toBe(".bench/frames-probe.json");
    expect(parseFrameBenchArgs(["--", "--cpu-throttle", "4"]).cpuThrottling).toBe(4);
  });

  it("refuses unknown options, sources, scenarios, and bad numbers with the usage", () => {
    for (const argv of [
      ["--fast"],
      ["--source", "firefox"],
      ["--scenario", "nope"],
      ["--repeat", "0"],
      ["--repeat", "1.5"],
      ["--cpu-throttle"],
      ["--source", "chromium", "--engine", "webkit"],
      ["--source", "probe", "--cpu-throttle", "4"],
      ["--source", "android", "--headless"],
    ]) {
      expect(() => parseFrameBenchArgs(argv), argv.join(" ")).toThrow(FrameBenchUsageError);
    }
    expect(() => parseFrameBenchArgs(["--fast"])).toThrow(FRAME_BENCH_USAGE.split("\n")[0]);
  });

  it("parses --source desktop, and refuses --headless with it", () => {
    expect(parseFrameBenchArgs(["--source", "desktop"])).toMatchObject({
      source: "desktop",
      headless: false,
      out: ".bench/frames-desktop.json",
    });
    expect(() => parseFrameBenchArgs(["--source", "desktop", "--headless"])).toThrow(
      FrameBenchUsageError
    );
    expect(() => parseFrameBenchArgs(["--source", "desktop", "--headless"])).toThrow(
      "--headless does not apply to --source desktop"
    );
  });

  it("lists the desktop source's scenarios without the three Plugin scenarios", () => {
    const ids = parseFrameBenchArgs(["--source", "desktop"]).scenarios;
    expect(ids).toEqual(scenariosFor("desktop").map((s) => s.id));
    expect(ids).toHaveLength(FRAME_SCENARIOS.length - 3);
    for (const id of ["plugin-remote-ui", "typing-with-highlights", "typing-with-echoes"]) {
      expect(ids).not.toContain(id);
    }
  });

  it("refuses a Plugin scenario on the desktop source, with the reason", () => {
    expect(() =>
      parseFrameBenchArgs(["--source", "desktop", "--scenario", "plugin-remote-ui"])
    ).toThrow(/not measured on desktop: plugin-remote-ui: the desktop source launches/);
  });

  it("refuses a scenario the source does not run, with the reason", () => {
    expect(() =>
      parseFrameBenchArgs(["--source", "android", "--scenario", "sidebar-resize"])
    ).toThrow(/not measured on android: sidebar-resize: phones have no resizable sidebar/);
  });
});

describe("typing driver arrange", () => {
  interface SaveSignal {
    state: string | null;
    lastInputAt: number | null;
    lastSettledAt: number | null;
    probeInstalled: boolean;
  }

  function settled(state: string, lastInputAt: number, lastSettledAt: number): SaveSignal {
    return { state, lastInputAt, lastSettledAt, probeInstalled: true };
  }

  function pageWithSaveSignals(signals: SaveSignal[]): {
    page: FramePage;
    polls: () => number;
  } {
    const remaining = [...signals];
    let pollCount = 0;
    const page = {
      evaluate: async () => {
        pollCount += 1;
        return remaining.shift() ?? signals.at(-1) ?? null;
      },
    } as unknown as FramePage;
    return { page, polls: () => pollCount };
  }

  it("returns promptly when the last input already settled", async () => {
    const { page } = pageWithSaveSignals([settled("idle", 10, 20)]);
    const started = Date.now();

    await FRAME_DRIVERS.typing.arrange?.({ page, open: async () => {} });

    expect(Date.now() - started).toBeLessThan(100);
  });

  it("does not trust a settled state that predates typing the editor has not emitted yet", async () => {
    const { page, polls } = pageWithSaveSignals([
      settled("idle", 100, 50),
      settled("saved", 100, 150),
    ]);

    await FRAME_DRIVERS.typing.arrange?.({ page, open: async () => {} });

    expect(polls()).toBe(3);
  });

  it("waits through pending until the save settles after the last input", async () => {
    const { page } = pageWithSaveSignals([
      settled("pending", 100, 50),
      settled("pending", 100, 50),
      settled("saved", 100, 150),
    ]);

    await FRAME_DRIVERS.typing.arrange?.({ page, open: async () => {} });
  });

  it("fails fast when the save has failed", async () => {
    const { page } = pageWithSaveSignals([settled("error", 100, 50)]);
    const started = Date.now();

    await expect(FRAME_DRIVERS.typing.arrange?.({ page, open: async () => {} })).rejects.toThrow(
      /save failed/
    );
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("fails loudly when the save never settles", async () => {
    const { page } = pageWithSaveSignals([settled("pending", 100, 50)]);

    await expect(waitForEditorSaveToSettle(page, 120)).rejects.toThrow(
      /timed out after 120 ms: .*saving/
    );
  });
});
