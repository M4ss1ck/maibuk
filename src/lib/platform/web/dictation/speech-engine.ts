import type { DictationEvent, DictationLanguage, ModelSpec } from "@/features/dictation/types";

export type EngineEvent = Extract<DictationEvent, { type: "partial" | "final" }>;

export interface SpeechEngine {
  load(files: Map<string, Uint8Array>, spec: ModelSpec, language: DictationLanguage): Promise<void>;
  start(): void;
  accept(pcm16k: Float32Array): void;
  poll(): EngineEvent[];
  finish(): EngineEvent[];
  setContext(text: string): void;
  dispose(): void;
}
