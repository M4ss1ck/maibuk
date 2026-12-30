import type { Language } from "@/features/settings/types";

export type DictationLanguage = Language;
export type EngineId = "moonshine" | "sherpa" | "tinyasr";
export type ModelTier = "fast" | "accurate";
export const DICTATION_BAR_SIZES = ["hidden", "compact", "full"] as const;
export type DictationBarSize = (typeof DICTATION_BAR_SIZES)[number];
export type DictationPlatform = "web" | "tauri-linux" | "tauri-windows";

export interface ModelFile {
  name: string;
  url: string;
  bytes: number;
  checksum: { algo: "crc32c"; value: string };
}

export interface ModelSpec {
  id: string;
  name: string;
  engine: EngineId;
  languages: DictationLanguage[];
  recommendedFor?: DictationLanguage[];
  tier: ModelTier;
  platforms: DictationPlatform[];
  files: ModelFile[];
  installedBytes?: number;
  engineOptions: Record<string, string>;
  capabilities: { casing: boolean; punctuation: boolean; streaming: boolean };
  source: string;
}

export const ERROR_CODES = [
  "mic_denied",
  "mic_unavailable",
  "model_missing",
  "model_corrupt",
  "download_failed",
  "disk_full",
  "model_gone",
  "engine_crashed",
  "unsupported",
  "tutorial_active",
  "no_target",
  "cancelled",
] as const;

export type DictationErrorCode = (typeof ERROR_CODES)[number];

export class DictationError extends Error {
  constructor(
    readonly code: DictationErrorCode,
    detail?: string
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "DictationError";
  }
}

export function toDictationError(error: unknown, fallback: DictationErrorCode): DictationError {
  if (error instanceof DictationError) return error;
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && isErrorCode(code)) return new DictationError(code);
  return new DictationError(fallback, error instanceof Error ? error.message : String(error));
}

function isErrorCode(value: string): value is DictationErrorCode {
  return (ERROR_CODES as readonly string[]).includes(value);
}

export type DictationEvent =
  | { type: "level"; rms: number }
  | { type: "partial"; text: string }
  | { type: "final"; text: string; latencyMs?: number }
  | { type: "error"; code: DictationErrorCode; detail?: string };

export type UnsupportedReason = "platform" | "not_isolated" | "no_audio" | "library_missing";

export interface SupportReport {
  supported: boolean;
  reason?: UnsupportedReason;
}

export interface RecognizerHost {
  isSupported(): Promise<SupportReport>;
  load(spec: ModelSpec, language: DictationLanguage): Promise<void>;
  start(listener: (event: DictationEvent) => void): Promise<void>;
  stop(): Promise<void>;
  setContext(text: string): Promise<void>;
  inputDevice(): Promise<string | null>;
  dispose(): Promise<void>;
}

export interface ModelFiles {
  install(
    spec: ModelSpec,
    onProgress: (done: number, total: number) => void,
    signal: AbortSignal
  ): Promise<void>;
  isComplete(spec: ModelSpec): Promise<boolean>;
  listInstalled(): Promise<string[]>;
  remove(id: string): Promise<void>;
}
