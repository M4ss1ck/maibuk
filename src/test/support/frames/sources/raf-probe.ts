import {
  FrameReportRefused,
  type FrameSample,
  type FrameSampleSet,
  type InputSample,
  type LongAnimationFrame,
  percentile,
} from "@/test/support/frames/frame-report";
import { attributeKeyPresses } from "@/test/support/frames/attribution";
import type { ProbeDump } from "@/test/support/frames/probe";

const MIN_CALIBRATION_FRAMES = 30;
const MIN_STEADY_SHARE = 0.8;
const LONG_FRAME_MS = 50;

export function refreshIntervalFromCadence(deltas: number[]): number {
  const valid = deltas.filter((delta) => Number.isFinite(delta) && delta > 0);
  if (valid.length < MIN_CALIBRATION_FRAMES) {
    throw new FrameReportRefused(
      `rAF calibration drew ${valid.length} frames; the refresh interval needs ${MIN_CALIBRATION_FRAMES}`
    );
  }
  const median = percentile(valid, 50);
  const steady = valid.filter((delta) => Math.abs(delta - median) <= median * 0.1);
  if (steady.length / valid.length < MIN_STEADY_SHARE) {
    throw new FrameReportRefused(
      `rAF cadence is unsteady (${steady.length} of ${valid.length} frames near ${median.toFixed(2)} ms); refresh rate unknown`
    );
  }
  return steady.reduce((sum, delta) => sum + delta, 0) / steady.length;
}

function isDump(dump: unknown): dump is ProbeDump {
  const d = dump as ProbeDump | null;
  return (
    typeof d === "object" &&
    d !== null &&
    Array.isArray(d.rafTimestamps) &&
    Array.isArray(d.inputs) &&
    Array.isArray(d.longAnimationFrames)
  );
}

export function probeInputsAndLongFrames(dump: ProbeDump): {
  inputs: InputSample[];
  longAnimationFrames: LongAnimationFrame[];
} {
  if (!isDump(dump)) throw new FrameReportRefused("probe dump is malformed");
  const inputs: InputSample[] = dump.inputs
    .filter((input) => Number.isFinite(input.atMs) && Number.isFinite(input.nextFrameMs))
    .map(({ atMs, nextFrameMs, key }) => ({ atMs, nextFrameMs, ...(key ? { key } : {}) }));
  const longAnimationFrames: LongAnimationFrame[] = dump.longAnimationFrames.map((entry) => ({
    startMs: entry.startTime,
    durationMs: entry.duration,
    blockingDurationMs: entry.blockingDuration,
    scripts: entry.scripts.map((script) => ({
      invoker: script.invoker,
      sourceURL: script.sourceURL,
      sourceFunctionName: script.sourceFunctionName,
      ...(typeof script.sourceCharPosition === "number" && script.sourceCharPosition >= 0
        ? { sourceCharPosition: script.sourceCharPosition }
        : {}),
      durationMs: script.duration,
    })),
  }));
  return { inputs, longAnimationFrames: attributeKeyPresses(longAnimationFrames, inputs) };
}

export function parseProbeDump(dump: ProbeDump, refreshIntervalMs: number): FrameSampleSet {
  const { inputs, longAnimationFrames } = probeInputsAndLongFrames(dump);
  const stamps = dump.rafTimestamps;
  const frames: FrameSample[] = [];
  for (let i = 1; i < stamps.length; i++) {
    frames.push({ startMs: stamps[i - 1], durationMs: stamps[i] - stamps[i - 1] });
  }
  return {
    refreshIntervalMs,
    frames,
    inputs,
    longAnimationFrames: dump.loafSupported
      ? longAnimationFrames
      : attributeKeyPresses(
          frames
            .filter((frame) => frame.durationMs > LONG_FRAME_MS)
            .map((frame) => ({ ...frame, scripts: [] })),
          inputs
        ),
  };
}
