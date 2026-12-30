import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { engine } = vi.hoisted(() => {
  const accepted: number[] = [];
  return {
    engine: {
      load: vi.fn(async () => {}),
      start: vi.fn(),
      accept: (pcm: Float32Array) => void accepted.push(pcm[0]),
      poll: () => [],
      finish: () => [{ type: "final", text: `heard ${accepted.join(",")}` }],
      setContext: vi.fn(),
      dispose: vi.fn(),
    },
  };
});
vi.mock("@/lib/platform/web/dictation/engines", () => ({ createEngine: () => engine }));
vi.mock("@/lib/platform/web/dictation/cache-model-files", () => ({
  readModelFiles: async () => new Map(),
}));

describe("the Dictation worker", () => {
  const posted: { type: string; id?: number; event?: unknown }[] = [];
  const scope: { onmessage?: (event: { data: unknown }) => void } = {};

  beforeEach(() => {
    vi.stubGlobal("self", scope);
    vi.stubGlobal("postMessage", (message: (typeof posted)[number]) => posted.push(message));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("hears audio that was waiting behind a slow recognition when Dictation stops", async () => {
    await import("@/lib/platform/web/dictation/worker");
    const send = async (id: number, message: object) => {
      scope.onmessage?.({ data: { id, ...message } });
      await vi.waitFor(() => expect(posted).toContainEqual({ type: "ok", id }));
    };
    const port: { onmessage?: (event: { data: Float32Array }) => void; close(): void } = {
      close() {
        port.onmessage = undefined;
      },
    };
    await send(1, { type: "load", spec: { id: "m" }, language: "en" });
    await send(2, { type: "start", port, sampleRate: 16_000 });

    for (const sample of [1, 2, 3])
      setTimeout(() => port.onmessage?.({ data: Float32Array.of(sample) }), 0);
    await send(3, { type: "stop" });

    expect(posted).toContainEqual({
      type: "event",
      event: { type: "final", text: "heard 1,2,3" },
    });
  });
});
