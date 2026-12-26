import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import type { AudienceStageHandle } from "@/components/presentations/AudienceStage";
import {
  EFFECTS,
  effectDefaults,
  type EffectId,
  type EffectUse,
} from "@/features/presentations/effects/catalogue";
import type { SpriteRequest } from "@/features/presentations/effects/sprite";
import type { Position } from "@/features/presentations/playback";
import type { PresentationDoc } from "@/features/presentations/types";
import { applyMotion } from "@/lib/motion";
import { build, slideNames } from "@/test/unit/features/presentations/support";

const drawn = vi.hoisted(() => ({ progress: [] as number[], left: [] as string[], fails: false }));

vi.mock("@/features/presentations/effects/sprite", () => ({
  makeSprite: async ({ reveal }: SpriteRequest) => {
    drawn.left.push([...reveal.hidden].join());
    if (drawn.fails) throw new Error("no canvas");
    return { picture: {}, box: { x: 0, y: 0, width: 10, height: 10 } };
  },
}));
vi.mock("@/features/presentations/effects/painter", () => ({
  createEffectPainter: () => ({
    draw: (_target: unknown, _job: unknown, progress: number) => drawn.progress.push(progress),
    release: () => {},
  }),
}));

const { AudienceStage } = await import("@/components/presentations/AudienceStage");
const { createPresentationDoc, createSlide } = await import("@/features/presentations/slides");

const CASES = (Object.keys(EFFECTS) as EffectId[]).flatMap((effect) =>
  EFFECTS[effect].duration === 0
    ? []
    : EFFECTS[effect].uses.map((use): [EffectId, EffectUse] => [effect, use])
);

describe("Effects", () => {
  const frames = new Map<number, FrameRequestCallback>();
  let requested = 0;
  let now = 0;

  beforeEach(() => {
    drawn.progress = [];
    drawn.fails = false;
    drawn.left = [];
    frames.clear();
    now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      requested += 1;
      frames.set(requested, callback);
      return requested;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  });

  afterEach(() => {
    applyMotion(false);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const pass = (ms: number) =>
    act(async () => {
      now += ms;
      const due = [...frames.values()];
      frames.clear();
      for (const callback of due) callback(now);
    });

  function talk(effect: EffectId, use: EffectUse): PresentationDoc {
    const first = createSlide("titleBody", "paper", "16:9", slideNames, {
      title: "One",
      body: "alpha",
    });
    const second = createSlide("title", "paper", "16:9", slideNames, { title: "Two" });
    const settings = effectDefaults(effect, use);
    if (use === "slide") second.transition = settings;
    else first.builds = [build(first.scene.layers[1].id, "appear", { phase: use, settings })];
    return createPresentationDoc("paper", "16:9", [first, second]);
  }

  function stage(doc: PresentationDoc) {
    const players = { current: new Map<string, HTMLMediaElement>() };
    const handle = { current: null as AudienceStageHandle | null };
    const at = (position: Position) => (
      <AudienceStage doc={doc} position={position} players={players} handle={handle} />
    );
    const view = render(at({ index: 0, step: 0 }));
    return { handle, go: (position: Position) => view.rerender(at(position)) };
  }

  const shows = (text: string) => screen.getByTestId("slide-frame").innerHTML.includes(text);
  const outcome = (use: EffectUse) =>
    use === "slide" ? shows("Two") && !shows("One") : shows("alpha") === (use === "entrance");
  const next = (use: EffectUse): Position =>
    use === "slide" ? { index: 1, step: 0 } : { index: 0, step: 1 };

  it.each(CASES)(
    "%s as %s starts on the click, runs its time, and leaves the result",
    async (effect, use) => {
      const { go } = stage(talk(effect, use));
      expect(shows("alpha")).toBe(use !== "entrance");
      go(next(use));
      await screen.findByTestId("effect");
      expect(drawn.progress).toEqual([0]);
      expect(shows("alpha")).toBe(false);
      const { duration } = effectDefaults(effect, use);
      await pass(duration / 2);
      expect(drawn.progress.at(-1)).toBeCloseTo(0.5);
      await pass(duration / 2);
      await waitFor(() => expect(screen.queryByTestId("effect")).toBeNull());
      expect(outcome(use)).toBe(true);
    }
  );

  it.each(CASES)(
    "%s as %s can be cut short by Next and is instant going back",
    async (effect, use) => {
      const { go, handle } = stage(talk(effect, use));
      go(next(use));
      await screen.findByTestId("effect");
      act(() => expect(handle.current?.finish()).toBe(true));
      expect(screen.queryByTestId("effect")).toBeNull();
      expect(outcome(use)).toBe(true);
      expect(handle.current?.finish()).toBe(false);
      go({ index: 0, step: 0 });
      expect(screen.queryByTestId("effect")).toBeNull();
      expect(shows("One")).toBe(true);
    }
  );

  it.each(CASES)("%s as %s is an instant change with Reduce Motion", async (effect, use) => {
    applyMotion(true);
    const { go } = stage(talk(effect, use));
    go(next(use));
    expect(outcome(use)).toBe(true);
    await pass(0);
    expect(screen.queryByTestId("effect")).toBeNull();
    expect(drawn.progress).toEqual([]);
  });

  it("plays Builds that share a click together, each for its own time", async () => {
    const doc = talk("fade", "exit");
    const [title, body] = doc.slides[0].scene.layers;
    doc.slides[0].builds = [
      build(body.id, "appear", { phase: "exit", settings: effectDefaults("shatter", "exit") }),
      build(title.id, "fade", { withPrevious: true }),
    ];
    const { go } = stage(doc);
    expect(shows("One")).toBe(false);
    go({ index: 0, step: 1 });
    expect(await screen.findAllByTestId("effect")).toHaveLength(2);
    await pass(EFFECTS.fade.duration);
    await waitFor(() => expect(screen.getAllByTestId("effect")).toHaveLength(1));
    expect(shows("One")).toBe(true);
    await pass(EFFECTS.shatter.duration);
    await waitFor(() => expect(screen.queryByTestId("effect")).toBeNull());
    expect(shows("alpha")).toBe(false);
  });

  it("plays an entrance for each item of a list and one exit for the whole list", async () => {
    const doc = talk("fade", "entrance");
    const [, body] = doc.slides[0].scene.layers;
    doc.slides[0].scene.layers[1] = { ...body, text: "alpha\nbeta" } as typeof body;
    doc.slides[0].builds = [
      build(body.id, "fade", { byItem: true }),
      build(body.id, "fade", { phase: "exit", byItem: true }),
    ];
    const { go } = stage(doc);
    const items = () =>
      [...screen.getByTestId("slide-frame").querySelectorAll("[data-item]")]
        .filter((item) => item.getAttribute("visibility") !== "hidden")
        .map((item) => item.textContent);
    go({ index: 0, step: 1 });
    await screen.findByTestId("effect");
    await pass(EFFECTS.fade.duration);
    expect(items()).toEqual([expect.stringContaining("alpha")]);
    go({ index: 0, step: 2 });
    await screen.findByTestId("effect");
    expect(items()).toEqual([expect.stringContaining("alpha")]);
    await pass(EFFECTS.fade.duration);
    expect(items()).toHaveLength(2);
    go({ index: 0, step: 3 });
    await screen.findByTestId("effect");
    await pass(EFFECTS.fade.duration);
    expect(items()).toEqual([]);
  });

  it("keeps Builds that were not played off the Slide being left", async () => {
    const doc = talk("push", "slide");
    const [, body] = doc.slides[0].scene.layers;
    doc.slides[0].builds = [build(body.id)];
    const { go } = stage(doc);
    go({ index: 1, step: 0 });
    await screen.findByTestId("effect");
    expect(drawn.left).toEqual([body.id, ""]);
  });

  it("still shows the next Slide when the Effect cannot be prepared", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    drawn.fails = true;
    const { go } = stage(talk("shatter", "slide"));
    go({ index: 1, step: 0 });
    await waitFor(() => expect(shows("Two")).toBe(true));
    expect(screen.queryByTestId("effect")).toBeNull();
  });
});
