import { DictationError, type ModelSpec } from "@/features/dictation/types";
import { createMoonshineEngine } from "@/lib/platform/web/dictation/moonshine-engine";
import type { SpeechEngine } from "@/lib/platform/web/dictation/speech-engine";

const ENGINES: Record<ModelSpec["engine"], () => SpeechEngine> = {
  moonshine: createMoonshineEngine,
  sherpa: () => {
    throw new DictationError("unsupported", "sherpa runs on desktop only");
  },
};

export function createEngine(spec: ModelSpec): SpeechEngine {
  return ENGINES[spec.engine]();
}
