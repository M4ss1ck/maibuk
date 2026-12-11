import type { ModelScore } from "@/test/support/dictation-phrase-score";

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export interface RunClip {
  latencies?: (number | null)[];
  ms?: number;
}

export interface RunSummary {
  model: string;
  hitRate: number;
  proseTriggers: number;
  misheardProseTriggers: number;
  nameHitRate: number | null;
  lineLatencyP50: number | null;
  clipMsP50: number | null;
  setContextMs: number | null;
  vocabularyEntries: number;
}

export function runSummary(input: {
  model: string;
  score: ModelScore;
  clips: readonly RunClip[];
  setContextMs?: number | null;
  vocabularyEntries: number;
}): RunSummary {
  const { model, score, clips } = input;
  const latencies = clips.flatMap((clip) =>
    (clip.latencies ?? []).filter((value): value is number => typeof value === "number")
  );
  const clipMs = clips.flatMap((clip) => (typeof clip.ms === "number" ? [clip.ms] : []));
  return {
    model,
    hitRate: score.hitRate,
    proseTriggers: score.proseTriggers,
    misheardProseTriggers: score.misheardProseTriggers,
    nameHitRate: score.nameHitRate,
    lineLatencyP50: median(latencies),
    clipMsP50: median(clipMs),
    setContextMs: input.setContextMs ?? null,
    vocabularyEntries: input.vocabularyEntries,
  };
}
