import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModelSpec } from "@/features/dictation/types";
import { MODEL_CATALOG } from "@/features/dictation/catalog";
import {
  createTinyAsrEngine,
  createTinyAsrLines,
  instantiateTinyAsr,
  type TinyAsrEvent,
  type TinyAsrExports,
} from "@/lib/platform/web/dictation/tinyasr-engine";
import fixture from "@/test/fixtures/dictation/tinyasr-events.json";

const WASM_DIR = join(import.meta.dirname, "../../../../../../../vendor/tinyasr/wasm");
const spec = MODEL_CATALOG.find((model) => model.engine === "tinyasr") as ModelSpec;
const encode = (text: string) => new TextEncoder().encode(text);

function modelFiles(asr: Uint8Array, vad: Uint8Array) {
  return new Map([
    [spec.engineOptions.model, asr],
    [spec.engineOptions.vad, vad],
  ]);
}

const packed = () => modelFiles(gzipSync(encode("asr bytes")), gzipSync(encode("vad bytes")));

function fakeWasm(script: { push?: TinyAsrEvent[][]; finish?: TinyAsrEvent[] } = {}) {
  const memory = new WebAssembly.Memory({ initial: 4 });
  const allocated = new Map<number, number>();
  const loaded: string[] = [];
  const sessions: { language: string; beam: number; lowCpu: number }[] = [];
  const pushed: number[] = [];
  let next = 16;
  let live = 0;
  const alloc = (bytes: number) => {
    const at = next;
    next += Math.ceil(bytes / 16) * 16;
    allocated.set(at, bytes);
    return at;
  };
  const text = (at: number, length?: number) => {
    const bytes = new Uint8Array(memory.buffer, at);
    return new TextDecoder().decode(bytes.slice(0, length ?? bytes.indexOf(0)));
  };
  const outAt = alloc(4096);
  const reply = (events: TinyAsrEvent[]) => {
    new Uint8Array(memory.buffer).set(encode(`${JSON.stringify(events)}\0`), outAt);
    return outAt;
  };
  const wasm: TinyAsrExports = {
    memory,
    tinyasr_alloc: alloc,
    tinyasr_dealloc: (at, bytes) => {
      expect(allocated.get(at)).toBe(bytes);
      allocated.delete(at);
    },
    tinyasr_clock: () => 7,
    tinyasr_load: (asr, asrBytes, vad, vadBytes) => {
      loaded.push(text(asr, asrBytes), text(vad, vadBytes));
      return 1;
    },
    tinyasr_free: vi.fn(),
    tinyasr_session_new: (_models, language, _clock, beam, lowCpu) => {
      sessions.push({ language: text(language), beam, lowCpu });
      live += 1;
      return 100 + live;
    },
    tinyasr_session_push: (_session, _pcm, samples) => {
      pushed.push(samples);
      return reply(script.push?.shift() ?? []);
    },
    tinyasr_session_finish: () => reply(script.finish ?? []),
    tinyasr_session_free: vi.fn(),
  };
  return { wasm, loaded, sessions, pushed };
}

async function started(script?: Parameters<typeof fakeWasm>[0], language: "en" | "es" = "es") {
  const fake = fakeWasm(script);
  const engine = createTinyAsrEngine({ instantiate: async () => fake.wasm });
  await engine.load(packed(), spec, language);
  engine.start();
  return { ...fake, engine };
}

describe("createTinyAsrLines()", () => {
  it("maps the events shared with Rust to the same partials and finals", () => {
    const lines = createTinyAsrLines();
    for (const step of fixture.steps) {
      lines.push(step.events as TinyAsrEvent[], 12);
      const expected = step.expected.map((event) =>
        event.type === "final" ? { ...event, latencyMs: 12 } : event
      );
      expect(lines.drain()).toEqual(expected);
    }
  });
});

describe("createTinyAsrEngine()", () => {
  it("unpacks both gzipped files before loading them", async () => {
    const { loaded } = await started();
    expect(loaded).toEqual(["asr bytes", "vad bytes"]);
  });

  it("starts one low-CPU session at the default beam in the Dictation Language", async () => {
    const { sessions } = await started({}, "es");
    expect(sessions).toEqual([{ language: "es", beam: 0, lowCpu: 1 }]);
  });

  it("recognizes accepted audio on poll, in pieces of at most 100 ms", async () => {
    const { engine, pushed } = await started({
      push: [[{ type: "partial", open: [], tail: [{ text: "Hola" }] }]],
    });
    engine.accept(new Float32Array(1_600));
    engine.accept(new Float32Array(2_000));
    expect(pushed).toEqual([]);
    expect(engine.poll()).toEqual([{ type: "partial", text: "Hola" }]);
    expect(pushed).toEqual([1_600, 1_600, 400]);
    expect(engine.poll()).toEqual([]);
  });

  it("finish recognizes audio still waiting and returns the last line", async () => {
    const { engine, pushed, wasm } = await started({
      finish: [{ type: "commit", words: [{ text: "Adiós." }] }],
    });
    engine.accept(new Float32Array(800));
    expect(engine.finish()).toMatchObject([{ type: "final", text: "Adiós." }]);
    expect(pushed).toEqual([800]);
    expect(wasm.tinyasr_session_free).toHaveBeenCalledTimes(1);
    expect(engine.finish()).toEqual([]);
  });

  it("a new start drops the audio and text of the session before it", async () => {
    const { engine, pushed, sessions } = await started();
    engine.accept(new Float32Array(1_600));
    engine.start();
    expect(engine.poll()).toEqual([]);
    expect(pushed).toEqual([]);
    expect(sessions).toHaveLength(2);
  });

  it("dispose frees the session and the models", async () => {
    const { engine, wasm } = await started();
    engine.dispose();
    expect(wasm.tinyasr_session_free).toHaveBeenCalledTimes(1);
    expect(wasm.tinyasr_free).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["not gzip", encode("plain bytes")],
    ["cut short", gzipSync(new Uint8Array(5_000).map((_, i) => i * 31)).subarray(0, 200)],
    [
      "changed on disk",
      gzipSync(encode("asr bytes")).map((byte, i, all) => (i === all.length - 6 ? byte ^ 1 : byte)),
    ],
  ])("reports a model file that is %s as model_corrupt", async (_case, asr) => {
    const engine = createTinyAsrEngine({ instantiate: async () => fakeWasm().wasm });
    await expect(
      engine.load(modelFiles(asr, gzipSync(encode("vad"))), spec, "en")
    ).rejects.toMatchObject({ code: "model_corrupt" });
  });

  it("reports a missing model file as model_corrupt", async () => {
    const engine = createTinyAsrEngine({ instantiate: async () => fakeWasm().wasm });
    await expect(engine.load(new Map(), spec, "en")).rejects.toMatchObject({
      code: "model_corrupt",
    });
  });
});

describe("the pinned TinyASR WASM", () => {
  afterEach(() => vi.unstubAllGlobals());

  function serveVendoredWasm() {
    const requested: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const name = url.split("/").at(-1) ?? "";
        requested.push(name);
        return new Response(readFileSync(join(WASM_DIR, name)));
      })
    );
    return requested;
  }

  it("rejects an unpacked file that is not a TinyASR model as model_corrupt", async () => {
    serveVendoredWasm();
    const engine = createTinyAsrEngine();
    await expect(engine.load(packed(), spec, "en")).rejects.toMatchObject({
      code: "model_corrupt",
    });
  });

  it("falls back to the plain build where relaxed SIMD is missing", async () => {
    const requested = serveVendoredWasm();
    vi.spyOn(WebAssembly, "validate").mockReturnValueOnce(false);
    const wasm = await instantiateTinyAsr();
    expect(requested).toEqual(["tinyasr-relaxed.wasm", "tinyasr.wasm"]);
    expect(wasm.tinyasr_alloc(16)).toBeGreaterThan(0);
  });

  it("reports a build that cannot be fetched as engine_crashed, not a corrupt model", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 503 }))
    );
    await expect(instantiateTinyAsr()).rejects.toMatchObject({ code: "engine_crashed" });
  });
});
