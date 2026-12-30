import { DictationError } from "@/features/dictation/types";
import { createLineMapper } from "@/lib/platform/web/dictation/moonshine-lines";
import type { SpeechEngine } from "@/lib/platform/web/dictation/speech-engine";
import wasmUrl from "tinyasr-wasm/tinyasr.wasm?url";
import relaxedWasmUrl from "tinyasr-wasm/tinyasr-relaxed.wasm?url";

const CHUNK_SAMPLES = 1_600;
const ERROR_BYTES = 512;
const DEFAULT_BEAM = 0;
const LOW_CPU = 1;

export interface TinyAsrExports {
  memory: WebAssembly.Memory;
  tinyasr_alloc(bytes: number): number;
  tinyasr_dealloc(pointer: number, bytes: number): void;
  tinyasr_clock(): number;
  tinyasr_load(
    asr: number,
    asrBytes: number,
    vad: number,
    vadBytes: number,
    error: number,
    errorBytes: number
  ): number;
  tinyasr_free(models: number): void;
  tinyasr_session_new(
    models: number,
    language: number,
    clock: number,
    beam: number,
    lowCpu: number,
    error: number,
    errorBytes: number
  ): number;
  tinyasr_session_push(session: number, pcm: number, samples: number): number;
  tinyasr_session_finish(session: number): number;
  tinyasr_session_free(session: number): void;
}

export interface TinyAsrWord {
  text: string;
  join?: boolean;
}

export type TinyAsrEvent =
  | { type: "commit" | "replace"; words: TinyAsrWord[] }
  | { type: "partial"; open: TinyAsrWord[]; tail: TinyAsrWord[] }
  | { type: "eou"; at: number; p: number };

function joinWords(words: readonly TinyAsrWord[]): string {
  return words.reduce((text, word) => text + (word.join || !text ? "" : " ") + word.text, "");
}

export function createTinyAsrLines() {
  const mapper = createLineMapper();
  let current = 0;
  const line = (words: readonly TinyAsrWord[], isComplete: boolean, latencyMs: number) => ({
    id: String(current),
    text: joinWords(words),
    isComplete,
    lastTranscriptionLatencyMs: latencyMs,
  });
  return {
    push(events: readonly TinyAsrEvent[], latencyMs: number) {
      for (const event of events) {
        if (event.type === "partial") {
          mapper.onTextChanged(line([...event.open, ...event.tail], false, latencyMs));
        } else if (event.type === "commit") {
          mapper.onCompleted(line(event.words, true, latencyMs));
          current += 1;
        }
      }
    },
    drain: mapper.drain,
  };
}

async function gunzip(files: Map<string, Uint8Array>, name: string): Promise<Uint8Array> {
  const bytes = files.get(name);
  if (!bytes) throw new DictationError("model_corrupt", `missing ${name}`);
  try {
    const unpacked = new Blob([bytes as Uint8Array<ArrayBuffer>])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(unpacked).arrayBuffer());
  } catch (error) {
    throw new DictationError("model_corrupt", `${name}: ${String(error)}`);
  }
}

async function fetchWasm(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new DictationError("engine_crashed", `${url}: HTTP ${response.status}`);
  return response.arrayBuffer();
}

export async function instantiateTinyAsr(): Promise<TinyAsrExports> {
  const relaxed = await fetchWasm(relaxedWasmUrl);
  const bytes = WebAssembly.validate(relaxed) ? relaxed : await fetchWasm(wasmUrl);
  const { instance } = await WebAssembly.instantiate(bytes, {
    env: { now: () => performance.now() / 1000 },
  });
  return instance.exports as unknown as TinyAsrExports;
}

export function createTinyAsrEngine(
  deps: { instantiate?: () => Promise<TinyAsrExports> } = {}
): SpeechEngine {
  const instantiate = deps.instantiate ?? instantiateTinyAsr;
  let wasm: TinyAsrExports | null = null;
  let models = 0;
  let session = 0;
  let audioBuffer = 0;
  let language = "";
  let pending: Float32Array[] = [];
  let lines = createTinyAsrLines();

  const readText = (api: TinyAsrExports, pointer: number) => {
    const bytes = new Uint8Array(api.memory.buffer, pointer);
    return new TextDecoder().decode(bytes.slice(0, bytes.indexOf(0)));
  };

  const withBytes = <T>(api: TinyAsrExports, bytes: Uint8Array, use: (pointer: number) => T) => {
    const pointer = api.tinyasr_alloc(bytes.length);
    if (!pointer) throw new DictationError("engine_crashed", "out of memory");
    new Uint8Array(api.memory.buffer).set(bytes, pointer);
    try {
      return use(pointer);
    } finally {
      api.tinyasr_dealloc(pointer, bytes.length);
    }
  };

  const take = (api: TinyAsrExports, call: () => number) => {
    const started = performance.now();
    const events = JSON.parse(readText(api, call())) as TinyAsrEvent[];
    lines.push(events, Math.round(performance.now() - started));
  };

  const recognizePending = () => {
    const chunks = pending;
    pending = [];
    if (!wasm || !session) return;
    const api = wasm;
    for (const chunk of chunks) {
      for (let at = 0; at < chunk.length; at += CHUNK_SAMPLES) {
        const part = chunk.subarray(at, at + CHUNK_SAMPLES);
        new Float32Array(api.memory.buffer, audioBuffer, part.length).set(part);
        take(api, () => api.tinyasr_session_push(session, audioBuffer, part.length));
      }
    }
  };

  const endSession = () => {
    if (session) wasm?.tinyasr_session_free(session);
    session = 0;
    pending = [];
  };

  return {
    async load(files, spec, spokenLanguage) {
      const [asr, vad] = await Promise.all([
        gunzip(files, spec.engineOptions.model),
        gunzip(files, spec.engineOptions.vad),
      ]);
      const api = await instantiate();
      withBytes(api, new Uint8Array(ERROR_BYTES), (error) => {
        models = withBytes(api, asr, (asrAt) =>
          withBytes(api, vad, (vadAt) =>
            api.tinyasr_load(asrAt, asr.length, vadAt, vad.length, error, ERROR_BYTES)
          )
        );
        if (!models) throw new DictationError("model_corrupt", readText(api, error));
      });
      audioBuffer = api.tinyasr_alloc(CHUNK_SAMPLES * Float32Array.BYTES_PER_ELEMENT);
      language = spokenLanguage;
      wasm = api;
    },
    start() {
      if (!wasm) throw new Error("load() first");
      const api = wasm;
      endSession();
      lines = createTinyAsrLines();
      withBytes(api, new Uint8Array(ERROR_BYTES), (error) =>
        withBytes(api, new TextEncoder().encode(`${language}\0`), (languageAt) => {
          session = api.tinyasr_session_new(
            models,
            languageAt,
            api.tinyasr_clock(),
            DEFAULT_BEAM,
            LOW_CPU,
            error,
            ERROR_BYTES
          );
          if (!session) throw new DictationError("engine_crashed", readText(api, error));
        })
      );
    },
    accept(pcm16k) {
      if (session) pending.push(pcm16k);
    },
    poll() {
      recognizePending();
      return lines.drain();
    },
    finish() {
      if (!wasm || !session) return [];
      const api = wasm;
      recognizePending();
      take(api, () => api.tinyasr_session_finish(session));
      endSession();
      return lines.drain();
    },
    setContext() {},
    dispose() {
      endSession();
      if (models) wasm?.tinyasr_free(models);
      models = 0;
      wasm = null;
    },
  };
}
