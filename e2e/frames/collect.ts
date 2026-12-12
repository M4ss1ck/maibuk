import type { CDPSession, Page } from "@playwright/test";
import type { FrameSampleSet } from "@/test/support/frames/frame-report";
import type { ProbeDump } from "@/test/support/frames/probe";
import {
  parseGfxinfoFramestats,
  parseSurfaceFlingerLatency,
} from "@/test/support/frames/sources/android-gfxinfo";
import {
  parseChromiumTrace,
  toTraceEvents,
  type TraceEvent,
} from "@/test/support/frames/sources/chromium-trace";
import {
  parseProbeDump,
  probeInputsAndLongFrames,
  refreshIntervalFromCadence,
} from "@/test/support/frames/sources/raf-probe";
import type { AndroidDevice } from "./android";
import type { FramePage } from "./frame-page";

export type RawCapture =
  | { kind: "trace"; events: TraceEvent[] }
  | { kind: "framestats"; dumps: string[] }
  | { kind: "probe"; dump: ProbeDump; calibration?: number[] };

export interface FrameCollector {
  prepare(page: FramePage, native?: Page): Promise<void>;
  begin(page: FramePage): Promise<void>;
  end(page: FramePage): Promise<FrameSampleSet>;
  refreshSource: string;
  raw(): RawCapture | null;
}

async function startProbe(page: FramePage, raf: boolean): Promise<void> {
  await page.evaluate((raf) => {
    if (!window.__maibukFrameProbe) throw new Error("frame probe not installed");
    window.__maibukFrameProbe.start({ raf });
  }, raf);
}

async function stopProbe(page: FramePage): Promise<ProbeDump> {
  return page.evaluate(() => window.__maibukFrameProbe!.stop());
}

const FRAME_CATEGORIES = ["disabled-by-default-devtools.timeline.frame"];

export function chromiumCollector(cpuThrottling: number): FrameCollector {
  let cdp: CDPSession | null = null;
  let events: TraceEvent[] = [];
  let refusal: unknown = null;
  return {
    refreshSource: "trace",
    raw: () => ({ kind: "trace", events }),
    async prepare(_page, native) {
      cdp = await native!.context().newCDPSession(native!);
      cdp.on("Tracing.dataCollected", (data) => {
        if (refusal !== null) return;
        try {
          events.push(...toTraceEvents(data.value));
        } catch (error) {
          refusal = error;
        }
      });
      if (cpuThrottling > 1) {
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuThrottling });
      }
    },
    async begin(page) {
      events = [];
      refusal = null;
      await startProbe(page, true);
      await cdp!.send("Tracing.start", {
        traceConfig: { includedCategories: FRAME_CATEGORIES },
        transferMode: "ReportEvents",
      });
    },
    async end(page) {
      const dump = await stopProbe(page);
      const done = new Promise((resolve) => cdp!.once("Tracing.tracingComplete", resolve));
      await cdp!.send("Tracing.end");
      await done;
      if (refusal !== null) throw refusal;
      const trace = parseChromiumTrace(events);
      return {
        refreshIntervalMs: trace.refreshIntervalMs,
        frames: trace.frames,
        ...probeInputsAndLongFrames(dump),
      };
    },
  };
}

const CALIBRATION_MS = 1500;

export function probeCollector(): FrameCollector {
  let refreshIntervalMs = 0;
  let calibration: number[] = [];
  let last: ProbeDump | null = null;
  return {
    refreshSource: "raf-cadence",
    raw: () => (last ? { kind: "probe", dump: last, calibration } : null),
    async prepare(page) {
      calibration = await page.evaluate(
        (ms) => window.__maibukFrameProbe!.calibrate(ms),
        CALIBRATION_MS
      );
      refreshIntervalMs = refreshIntervalFromCadence(calibration);
    },
    async begin(page) {
      await startProbe(page, true);
    },
    async end(page) {
      last = await stopProbe(page);
      return parseProbeDump(last, refreshIntervalMs);
    },
  };
}

const GFXINFO_POLL_MS = 500;

export function androidCollector(device: AndroidDevice): FrameCollector {
  let refreshIntervalMs = 0;
  let dumps: string[] = [];
  let polling: Promise<void> | null = null;
  let stop = false;
  return {
    refreshSource: "surfaceflinger",
    raw: () => ({ kind: "framestats", dumps }),
    async prepare() {
      refreshIntervalMs = parseSurfaceFlingerLatency(
        await device.shell(["dumpsys", "SurfaceFlinger", "--latency"])
      );
    },
    async begin(page) {
      dumps = [];
      stop = false;
      await device.shell(["dumpsys", "gfxinfo", device.packageName, "reset"]);
      await startProbe(page, true);
      polling = (async () => {
        while (!stop) {
          dumps.push(await device.shell(["dumpsys", "gfxinfo", device.packageName, "framestats"]));
          await new Promise((resolve) => setTimeout(resolve, GFXINFO_POLL_MS));
        }
      })();
    },
    async end(page) {
      const dump = await stopProbe(page);
      stop = true;
      await polling;
      dumps.push(await device.shell(["dumpsys", "gfxinfo", device.packageName, "framestats"]));
      return {
        refreshIntervalMs,
        frames: parseGfxinfoFramestats(dumps).frames,
        ...probeInputsAndLongFrames(dump),
      };
    },
  };
}
