import { afterEach, describe, expect, it, vi } from "vitest";
import { effectDefaults } from "@/features/presentations/effects/catalogue";
import type { EffectJob } from "@/features/presentations/effects/painter";

function sprite() {
  const picture = document.createElement("canvas");
  return { picture, box: { x: 0, y: 0, width: 10, height: 10 } };
}

const jobFor = (effect: "burn" | "cube"): EffectJob => ({
  use: "slide",
  settings: effectDefaults(effect),
  leaving: sprite(),
  arriving: sprite(),
});

function fakeGraphics(rejects: "COMPILE_STATUS" | "LINK_STATUS") {
  const flat = { drawImage: vi.fn(), clearRect: vi.fn(), globalAlpha: 1 };
  const createProgram = vi.fn(() => ({}));
  const answers: Record<string, unknown> = {
    createProgram,
    createShader: () => ({}),
    isContextLost: () => false,
    getShaderParameter: () => rejects !== "COMPILE_STATUS",
    getProgramParameter: () => rejects !== "LINK_STATUS",
    getShaderInfoLog: () => "no highp here",
    getProgramInfoLog: () => "too many varyings",
  };
  const gl = new Proxy(answers, { get: (known, name: string) => known[name] ?? (() => ({})) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) =>
    kind === "webgl" ? gl : flat) as never);
  return { flat, createProgram };
}

describe("Drawing an Effect on a device that cannot", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["COMPILE_STATUS", "burn"],
    ["LINK_STATUS", "cube"],
  ] as const)("fades when the graphics driver refuses the shader (%s)", async (rejects, effect) => {
    vi.resetModules();
    const { createEffectPainter } = await import("@/features/presentations/effects/painter");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { flat, createProgram } = fakeGraphics(rejects);
    const painter = createEffectPainter();
    const canvas = document.createElement("canvas");

    painter.draw(canvas, jobFor(effect), 0.5);
    painter.draw(canvas, jobFor(effect), 0.6);

    expect(flat.drawImage).toHaveBeenCalledTimes(4);
    expect(createProgram).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledOnce();
  });
});
