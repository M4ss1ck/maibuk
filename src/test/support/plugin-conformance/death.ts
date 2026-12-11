import {
  FIXTURE_HEALTHY_ID,
  FIXTURE_HOSTILE_ID,
  T8_CHECK_ID,
} from "@/features/plugins/conformance/checks";
import type {
  ConformanceCheck,
  ConformanceLaunchReport,
} from "@/features/plugins/conformance/types";

export const BACKGROUND_DEATH_CHECK_ID = "death-background";

export function backgroundDeathCheck(input: {
  before: ConformanceLaunchReport | null;
  processExited: boolean;
  after: ConformanceLaunchReport | null;
}): ConformanceCheck {
  const fail = (detail: string): ConformanceCheck => ({
    id: BACKGROUND_DEATH_CHECK_ID,
    status: "fail",
    detail,
  });
  if (input.before === null) {
    return fail("the app posted no launch report before the renderer was killed");
  }
  if (!input.processExited) {
    return fail("the app process did not exit after its renderer died in the background");
  }
  if (input.after === null) {
    return fail("the app did not come back, or posted no launch report, after the relaunch");
  }

  const afterEnabled = new Map(input.after.plugins.map((plugin) => [plugin.id, plugin.enabled]));
  const lost = input.before.plugins
    .filter((plugin) => plugin.enabled && afterEnabled.get(plugin.id) !== true)
    .map((plugin) => plugin.id);
  if (lost.length > 0) {
    return fail(`the relaunched app lost enabled Plugins: ${lost.join(", ")}`);
  }
  if (input.after.notices.length > 0) {
    return fail(`the relaunched app posted notices: ${input.after.notices.join(", ")}`);
  }

  const enabled = input.after.plugins.filter((plugin) => plugin.enabled).length;
  return {
    id: BACKGROUND_DEATH_CHECK_ID,
    status: "pass",
    detail: `cold start with ${enabled} ${enabled === 1 ? "Plugin" : "Plugins"} still enabled and no notice`,
  };
}

export function foregroundDeathCheck(input: {
  before: ConformanceLaunchReport | null;
  after: ConformanceLaunchReport | null;
  victim?: "renderer" | "app" | "unknown";
}): ConformanceCheck {
  const fail = (detail: string): ConformanceCheck => ({
    id: T8_CHECK_ID,
    status: "fail",
    detail,
  });
  if (input.before === null) {
    return fail("the app posted no launch report before T8");
  }
  if (input.after === null) {
    if (input.victim === "app") {
      return {
        id: T8_CHECK_ID,
        status: "unmeasured",
        detail:
          "the low-memory killer took the app process, not its renderer, so T8 measured no renderer death",
      };
    }
    return fail("the app did not come back after its renderer died during T8");
  }

  const afterEnabled = new Map(input.after.plugins.map((plugin) => [plugin.id, plugin.enabled]));
  if (afterEnabled.get(FIXTURE_HOSTILE_ID) === true) {
    return fail("the hostile Plugin is still enabled after the death");
  }
  if (afterEnabled.get(FIXTURE_HEALTHY_ID) !== true) {
    return fail("the idle healthy Plugin was disabled");
  }
  if (input.after.notices.length === 0) {
    return fail("no notice was shown after the death");
  }

  return {
    id: T8_CHECK_ID,
    status: "pass",
    detail: `the renderer died in the foreground; fixture-hostile disabled, fixture-healthy still enabled, notice: ${input.after.notices[0]}`,
  };
}

const MAIBUK_PACKAGE = "com.massick.maibuk";

export function t8DeathVictim(logcat: string, appPid: number): "renderer" | "app" | "unknown" {
  const lines = logcat.split(/\r?\n/);
  const startProc = new RegExp(`Start proc ${appPid}:${MAIBUK_PACKAGE}/`);
  const packagePattern = MAIBUK_PACKAGE.replace(/\./g, "\\.");
  const rendererDied = /Process \S*:sandbox\S* \(pid \d+\) has died/;
  const appDied = new RegExp(`Process ${packagePattern} \\(pid ${appPid}\\) has died`);

  const startIndex = lines.findIndex((line) => startProc.test(line));
  const from = startIndex === -1 ? 0 : startIndex + 1;

  for (let index = from; index < lines.length; index++) {
    if (rendererDied.test(lines[index])) {
      return "renderer";
    }
    if (appDied.test(lines[index])) {
      return "app";
    }
  }
  return "unknown";
}
