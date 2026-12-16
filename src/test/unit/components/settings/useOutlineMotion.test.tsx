import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SettingsSectionId } from "@/components/settings/SettingsSection";
import type { OutlineSelection } from "@/features/settings/outline";
import { applyMotion } from "@/lib/motion";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

const { SettingsOutline } = await import("@/components/settings/SettingsOutline");
const { OUTLINE_PHASE_MS, OUTLINE_REVERSAL_MIN_MS } = await import(
  "@/components/settings/useOutlineMotion"
);

const ROW_HEIGHT = 20;
const present: SettingsSectionId[] = ["appearance", "general", "about"];

interface Call {
  key: string | null;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  animation: FakeAnimation;
}

class FakeAnimation {
  onfinish: (() => void) | null = null;
  oncancel: (() => void) | null = null;
  private resolve!: () => void;
  readonly finished: Promise<void> = new Promise((resolve) => {
    this.resolve = resolve;
  });
  cancelled = false;

  constructor(
    private readonly element: HTMLElement,
    private readonly keyframes: Keyframe[],
    private readonly fill: FillMode
  ) {
    this.paint(this.keyframes[0]);
  }

  private paint(keyframe: Keyframe | undefined) {
    const height = keyframe?.height;
    this.element.style.height = typeof height === "string" ? height : "";
  }

  seek(height: number) {
    this.element.style.height = `${height}px`;
  }

  cancel() {
    if (this.cancelled) return;
    this.cancelled = true;
    this.element.style.height = "";
    if (this.oncancel) this.oncancel();
  }

  finish() {
    if (this.cancelled) return;
    this.paint(this.fill === "forwards" ? this.keyframes.at(-1) : undefined);
    if (this.onfinish) this.onfinish();
    this.resolve();
  }

  settle() {
    this.resolve();
  }
}
let calls: Call[];

function finishAnimations(match: (call: Call) => boolean) {
  const finished = calls.filter(match);
  for (const call of finished) call.animation.finish();
  return finished;
}

beforeEach(() => {
  calls = [];
  applyMotion(false);
  Object.defineProperty(HTMLElement.prototype, "offsetTop", {
    configurable: true,
    get(this: HTMLElement) {
      const rows = [...document.querySelectorAll('[role="row"][data-key]')];
      const index = rows.indexOf(this);
      return index < 0 ? 0 : index * ROW_HEIGHT;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get(this: HTMLElement) {
      const painted = Number.parseFloat(this.style.height);
      return Number.isFinite(painted) ? painted : ROW_HEIGHT;
    },
  });
  HTMLElement.prototype.animate = function (
    this: HTMLElement,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions
  ) {
    const animation = new FakeAnimation(this, keyframes, options.fill ?? "none");
    calls.push({ key: this.dataset.key ?? null, keyframes, options, animation });
    return animation as unknown as Animation;
  } as HTMLElement["animate"];
  HTMLElement.prototype.getAnimations = () => [];
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
  applyMotion(false);
});

const select = (section: string): OutlineSelection => ({ section, row: null });
const marker = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-outline-marker]")!;
const rowsOf = (section: string) =>
  screen.queryAllByRole("row").filter((row) => row.dataset.key?.startsWith(`row:${section}:`));
const rowKeysOf = (section: string) => rowsOf(section).map((row) => row.dataset.key);

const resizes = (section: string) =>
  calls.filter((call) => call.key?.startsWith(`row:${section}:`));
const lastResize = (section: string) => resizes(section).at(-1);
const heights = (call: Call | undefined) =>
  call?.keyframes.map((keyframe) => String(keyframe.height));
const foldedAway = (call: Call) => heights(call)?.at(-1) === "0px";

const heightAt = (call: Call, offset: number) => {
  const keyframe = call.keyframes.find((frame) => frame.offset === offset) ?? call.keyframes[0];
  return Number.parseFloat(String(keyframe.height));
};
const startHeight = (call: Call | undefined) => heights(call)?.[0];
const endHeight = (call: Call | undefined) => heights(call)?.at(-1);
const cutAt = (calls: readonly Call[], offset: number, natural = ROW_HEIGHT) =>
  calls.filter((call) => {
    const height = heightAt(call, offset);
    return height > 0 && height < natural;
  }).length;

const onlyHeight = (call: Call) =>
  call.keyframes.every((keyframe) =>
    Object.keys(keyframe).every((property) => property === "height" || property === "offset")
  );
const fullPhase = (call: Call) => call.options.duration === OUTLINE_PHASE_MS;

function renderOutline(section: string) {
  const onJump = vi.fn();
  const view = render(
    <SettingsOutline
      present={present}
      selection={select(section)}
      jumping={false}
      onJump={onJump}
    />
  );
  return {
    ...view,
    moveTo: (next: string) =>
      view.rerender(
        <SettingsOutline
          present={present}
          selection={select(next)}
          jumping={false}
          onJump={onJump}
        />
      ),
  };
}

describe("Settings outline motion", () => {
  it("the first render places the marker without animating anything", () => {
    const { container } = renderOutline("appearance");
    expect(calls).toEqual([]);
    expect(marker(container).style.transform).toBe("translateY(0px)");
    expect(marker(container).style.opacity).toBe("1");
  });

  it("A to B folds A's rows away, then grows B's from nothing", async () => {
    const { moveTo } = renderOutline("appearance");
    const aRows = rowKeysOf("appearance");
    expect(aRows.length).toBeGreaterThan(0);

    await act(async () => moveTo("general"));

    const folding = resizes("appearance");
    expect(folding.map((call) => call.key)).toEqual(aRows);
    expect(startHeight(folding[0])).toBe(`${ROW_HEIGHT}px`);
    expect(heights(folding[0])?.at(-1)).toBe("0px");
    expect(folding.every(fullPhase)).toBe(true);
    expect(folding.every(onlyHeight)).toBe(true);
    expect(folding.every((call) => call.options.fill === "forwards")).toBe(true);
    expect(rowsOf("general")).toEqual([]);
    expect(resizes("general")).toEqual([]);

    await act(async () => finishAnimations(foldedAway));

    expect(rowKeysOf("appearance")).toEqual([]);
    const bRows = rowKeysOf("general");
    expect(bRows.length).toBeGreaterThan(0);
    const growing = resizes("general");
    expect(growing.map((call) => call.key)).toEqual(bRows);
    expect(startHeight(growing[0])).toBe("0px");
    expect(endHeight(growing[0])).toBe(`${ROW_HEIGHT}px`);
    expect(growing.every(fullPhase)).toBe(true);
    expect(growing.every(onlyHeight)).toBe(true);
    expect(growing.every((call) => call.options.fill === "backwards")).toBe(true);
  });

  it("a fold accelerates and the grow that follows decelerates", async () => {
    const { moveTo } = renderOutline("appearance");
    await act(async () => moveTo("general"));

    const folding = resizes("appearance");
    expect(folding.length).toBeGreaterThan(0);
    expect(folding.every((call) => call.options.easing === "linear")).toBe(true);

    await act(async () => finishAnimations(foldedAway));

    const growing = resizes("general");
    expect(growing.length).toBeGreaterThan(0);
    expect(growing.every((call) => call.options.easing === "linear")).toBe(true);
  });

  it("a new target while A folds retargets the fold instead of restarting it", async () => {
    const { moveTo } = renderOutline("appearance");
    await act(async () => moveTo("general"));
    const folding = resizes("appearance");
    expect(folding.length).toBeGreaterThan(0);
    const before = calls.length;

    await act(async () => moveTo("about"));

    expect(folding.every((call) => !call.animation.cancelled)).toBe(true);
    expect(calls.length).toBe(before);
    expect(rowsOf("general")).toEqual([]);
    expect(rowsOf("about")).toEqual([]);

    await act(async () => finishAnimations(foldedAway));
    expect(rowKeysOf("general")).toEqual([]);
    const aboutRows = rowKeysOf("about");
    expect(aboutRows.length).toBeGreaterThan(0);
    expect(startHeight(lastResize("about"))).toBe("0px");
    expect(endHeight(lastResize("about"))).toBe(`${ROW_HEIGHT}px`);
  });

  it("a fold cuts at most one of the section's rows at any offset", async () => {
    const { moveTo } = renderOutline("appearance");
    const appearanceRows = rowKeysOf("appearance");
    expect(appearanceRows).toHaveLength(6);

    await act(async () => moveTo("general"));

    const folding = resizes("appearance");
    expect(folding.map((call) => call.key)).toEqual(appearanceRows);
    for (let i = 0; i < folding[0].keyframes.length; i++) {
      const offset = folding[0].keyframes[i].offset ?? 0;
      expect(cutAt(folding, offset)).toBeLessThanOrEqual(1);
    }
    const anyCut = folding[0].keyframes.some((frame) => cutAt(folding, frame.offset ?? 0) === 1);
    expect(anyCut).toBe(true);
  });

  it("a reversal mid-fold starts every row at the height it painted at", async () => {
    const { moveTo } = renderOutline("appearance");
    const aRows = rowKeysOf("appearance");
    await act(async () => moveTo("general"));
    const folding = resizes("appearance");

    const middle = Math.floor(folding[0].keyframes.length / 2);
    let paintedSum = 0;
    for (const call of folding) {
      const height = Number.parseFloat(String(call.keyframes[middle].height));
      call.animation.seek(height);
      paintedSum += height;
    }

    await act(async () => moveTo("appearance"));

    const reversing = resizes("appearance").slice(folding.length);
    expect(reversing.map((call) => call.key)).toEqual(aRows);
    const starts = reversing.map((call) => Number.parseFloat(String(call.keyframes[0].height)));
    expect(starts.reduce((total, height) => total + height, 0)).toBeCloseTo(paintedSum, 4);
    expect(reversing.every(onlyHeight)).toBe(true);
    expect(folding.every((call) => call.animation.cancelled)).toBe(true);
  });

  it("returning to the shown section while it folds grows it back where it paints, taking half the time for half the distance", async () => {
    const { moveTo } = renderOutline("appearance");
    await act(async () => moveTo("general"));
    const folding = resizes("appearance");
    const aRows = rowKeysOf("appearance");

    for (const call of folding) call.animation.seek(ROW_HEIGHT / 2);
    const before = calls.length;

    await act(async () => moveTo("appearance"));

    const reversing = resizes("appearance").slice(folding.length);
    expect(reversing.map((call) => call.key)).toEqual(aRows);
    const fullRows = Math.floor(aRows.length / 2);
    const cutsARow = aRows.length % 2 === 1;
    expect(reversing.map((call) => startHeight(call))).toEqual(
      aRows.map((_, index) => {
        if (index < fullRows) return `${ROW_HEIGHT}px`;
        if (cutsARow && index === fullRows) return `${ROW_HEIGHT / 2}px`;
        return "0px";
      })
    );
    expect(
      reversing.reduce((total, call) => total + Number.parseFloat(startHeight(call) ?? "0"), 0)
    ).toBeCloseTo((aRows.length / 2) * ROW_HEIGHT, 4);
    expect(reversing[0].keyframes.at(-1)!.height).toBe(`${ROW_HEIGHT}px`);
    expect(reversing.every(onlyHeight)).toBe(true);
    expect(reversing[0].options.duration).toBeLessThan(OUTLINE_PHASE_MS);
    expect(folding.every((call) => call.animation.cancelled)).toBe(true);
    expect(rowsOf("general")).toEqual([]);
    expect(calls.length).toBe(before + aRows.length);

    await act(async () => finishAnimations((call) => heights(call)?.at(-1) === `${ROW_HEIGHT}px`));
    expect(rowKeysOf("appearance")).toEqual(aRows);
  });

  it("a new target while B grows folds B back from where it paints", async () => {
    const { moveTo } = renderOutline("appearance");
    await act(async () => moveTo("general"));
    await act(async () => finishAnimations(foldedAway));
    const growing = resizes("general");
    expect(growing.length).toBeGreaterThan(0);

    const half = ROW_HEIGHT / 2;
    for (const call of growing) call.animation.seek(half);

    await act(async () => moveTo("about"));

    const folding = resizes("general").slice(growing.length);
    expect(folding.map((call) => call.key)).toEqual(growing.map((call) => call.key));
    expect(folding.every(onlyHeight)).toBe(true);
    expect(folding.every((call) => call.options.fill === "forwards")).toBe(true);
    expect(folding[0].keyframes.at(-1)!.height).toBe("0px");
    const bRows = growing.length;
    const starts = folding.map((call) => Number.parseFloat(startHeight(call) ?? "0"));
    expect(starts.reduce((total, height) => total + height, 0)).toBeCloseTo(bRows * half, 4);
    expect(rowsOf("about")).toEqual([]);

    await act(async () =>
      finishAnimations((call) => call.key?.startsWith("row:general:") === true)
    );
    expect(rowKeysOf("general")).toEqual([]);
    expect(rowKeysOf("about").length).toBeGreaterThan(0);
  });

  it("a fold of a row painting under a pixel clips it at once instead of waiting", async () => {
    const { moveTo } = renderOutline("appearance");
    await act(async () => moveTo("general"));
    await act(async () => finishAnimations(foldedAway));
    const growing = resizes("general");
    expect(growing.length).toBeGreaterThan(0);

    const sliver = 0.5 / growing.length;
    for (const call of growing) call.animation.seek(sliver);
    const before = calls.length;

    await act(async () => moveTo("about"));

    const folding = resizes("general").slice(growing.length);
    expect(folding.map((call) => call.key)).toEqual(growing.map((call) => call.key));
    for (const call of folding) {
      expect(heights(call)).toEqual(["0px", "0px"]);
      expect(call.options.duration).toBe(0);
      expect(call.options.duration).toBeLessThan(OUTLINE_REVERSAL_MIN_MS);
      expect(call.options.fill).toBe("forwards");
    }
    expect(calls.length).toBe(before + folding.length);
    expect(growing.every((call) => call.animation.cancelled)).toBe(true);
    expect(rowsOf("general").map((row) => row.style.height)).toEqual(folding.map(() => "0px"));

    await act(async () => finishAnimations(foldedAway));
    expect(rowKeysOf("general")).toEqual([]);
    expect(rowKeysOf("about").length).toBeGreaterThan(0);
  });

  it("a late finish from a superseded fold cannot advance the fold that replaced it", async () => {
    const { moveTo } = renderOutline("appearance");
    await act(async () => moveTo("general"));
    const superseded = resizes("appearance");
    expect(superseded.length).toBeGreaterThan(0);

    await act(async () => moveTo("appearance"));
    await act(async () =>
      finishAnimations((call) => call.key?.startsWith("row:appearance:") === true)
    );
    const beforeFold = calls.length;
    await act(async () => moveTo("general"));
    const folding = calls.slice(beforeFold);
    expect(folding.map((call) => call.key)).toEqual(rowKeysOf("appearance"));
    const foldingKeys = folding.map((call) => call.key);
    expect(rowKeysOf("general")).toEqual([]);
    const before = calls.length;

    await act(async () => {
      for (const call of superseded) call.animation.settle();
      await Promise.resolve();
    });

    expect(calls.slice(beforeFold).map((call) => call.key)).toEqual(foldingKeys);
    expect(calls.length).toBe(before);
    expect(rowKeysOf("general")).toEqual([]);
    expect(rowKeysOf("appearance").length).toBeGreaterThan(0);
  });

  it("a search typed mid-fold stops the motion at once", async () => {
    const user = userEvent.setup();
    const { moveTo } = renderOutline("appearance");
    await act(async () => moveTo("general"));
    const folding = resizes("appearance");
    expect(folding.length).toBeGreaterThan(0);

    await user.type(screen.getByRole("searchbox"), "a");

    expect(folding.every((call) => call.animation.cancelled)).toBe(true);
    expect(calls.slice(folding.length)).toEqual([]);
  });

  it("reduced motion changes the outline without animating it", async () => {
    applyMotion(true);
    const { container, moveTo } = renderOutline("appearance");
    await act(async () => moveTo("general"));
    expect(calls).toEqual([]);
    expect(rowsOf("general").length).toBeGreaterThan(0);
    expect(rowsOf("appearance")).toEqual([]);
    expect(marker(container).style.transform).toBe(`translateY(${ROW_HEIGHT}px)`);
  });

  it("search results replace the entries without motion", async () => {
    const user = userEvent.setup();
    renderOutline("appearance");
    await user.type(screen.getByRole("searchbox"), "a");
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    });
    expect(calls).toEqual([]);
  });

  it("opening another section from the keyboard grows its rows in", async () => {
    const user = userEvent.setup();
    renderOutline("appearance");
    await user.tab();
    await user.tab();
    const general = screen.getByRole("row", { name: "settings.general" });
    while (document.activeElement !== general) await user.keyboard("{ArrowDown}");
    await user.keyboard("{ArrowRight}");
    const growing = resizes("general");
    expect(growing.length).toBeGreaterThan(0);
    expect(startHeight(growing[0])).toBe("0px");
    expect(endHeight(growing[0])).toBe(`${ROW_HEIGHT}px`);
  });

  it("rows the tree adds outside an outline render animate in", async () => {
    renderOutline("appearance");
    const tree = screen.getByRole("treegrid");
    const row = document.createElement("div");
    row.setAttribute("role", "row");
    row.dataset.key = "row:general:late";
    await act(async () => {
      tree.append(row);
      await Promise.resolve();
    });
    expect(startHeight(calls.at(-1))).toBe("0px");
    expect(endHeight(calls.at(-1))).toBe(`${ROW_HEIGHT}px`);
    row.remove();
  });

  it("glides the outline to keep a current entry below its fold in view", async () => {
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => ROW_HEIGHT * 2,
    });
    const scrollTo = vi.fn();
    HTMLElement.prototype.scrollTo = scrollTo as HTMLElement["scrollTo"];
    try {
      const { moveTo } = renderOutline("appearance");
      scrollTo.mockClear();
      await act(async () => moveTo("about"));
      const aboutTop = screen
        .getAllByRole("row")
        .findIndex((row) => row.getAttribute("data-key") === "section:about");
      const bottom = (aboutTop + 1) * ROW_HEIGHT;
      expect(scrollTo).toHaveBeenCalledWith({
        top: bottom - ROW_HEIGHT * 2 + 8,
        behavior: "smooth",
      });
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
    }
  });
});
