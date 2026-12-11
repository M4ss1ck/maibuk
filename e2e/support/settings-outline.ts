import { expect, type Page } from "@playwright/test";

export async function waitForOutlineSettled(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const nav = document.querySelector<HTMLElement>("nav[data-settings-navigation]");
        if (!nav) return "no outline";
        if (nav.hasAttribute("data-jumping")) return "jumping";
        if (!nav.hasAttribute("data-settled")) return "transitioning";
        const moving = [
          ...nav.querySelectorAll<HTMLElement>('[role="row"][data-key], [data-outline-marker]'),
        ].flatMap((element) => element.getAnimations());
        return moving.length === 0 ? "settled" : `${moving.length} animating`;
      })
    )
    .toBe("settled");
}

export interface OutlineFrame {
  vOverflow: number;
  hOverflow: number;
  scrollHeight: number;
  clientHeight: number;
  scrollWidth: number;
  clientWidth: number;
  offsetWidth: number;
  gutterWidth: number;
  sectionLabel: string | null;
  mainScrollTop: number | null;
}

const PRESSES = 6;
const SAMPLES_PER_PRESS = 10;

const READ_NEXT_FRAME = () =>
  new Promise<OutlineFrame | null>((resolve) => {
    requestAnimationFrame(() => {
      const box = document.querySelector<HTMLElement>(
        'nav[data-settings-navigation] div:has(> [role="treegrid"])'
      );
      const main = document.querySelector<HTMLElement>("main > div.overflow-auto");
      if (!box) {
        resolve(null);
        return;
      }
      const current = document.querySelector<HTMLElement>('[role="row"][aria-label$=", current"]');
      resolve({
        vOverflow: box.scrollHeight - box.clientHeight,
        hOverflow: box.scrollWidth - box.clientWidth,
        scrollHeight: box.scrollHeight,
        clientHeight: box.clientHeight,
        scrollWidth: box.scrollWidth,
        clientWidth: box.clientWidth,
        offsetWidth: box.offsetWidth,
        gutterWidth: box.offsetWidth - box.clientWidth,
        sectionLabel: current?.getAttribute("aria-label") ?? null,
        mainScrollTop: main?.scrollTop ?? null,
      });
    });
  });

export async function recordOutlineOverflow(
  page: Page,
  press: () => Promise<void>,
  presses: number = PRESSES,
  samplesPerPress: number = SAMPLES_PER_PRESS
): Promise<OutlineFrame[]> {
  const samples: OutlineFrame[] = [];
  const beforePress = await page.evaluate(READ_NEXT_FRAME);
  if (beforePress) samples.push(beforePress);
  for (let pressIndex = 0; pressIndex < presses; pressIndex++) {
    await press();
    for (let frame = 0; frame < samplesPerPress; frame++) {
      const sample = await page.evaluate(READ_NEXT_FRAME);
      if (sample) samples.push(sample);
    }
  }
  return samples;
}

export interface OutlineSectionFrame {
  sections: string[];
  current: string | null;
  animating: number;
  rowHeight: number;
}

const TAIL_FRAMES = 70;

const START_SAMPLER = () => {
  const scope = window as unknown as {
    __outlineSamples?: OutlineSectionFrame[];
    __outlineRunning?: boolean;
  };
  const read = (): void => {
    const box = document.querySelector<HTMLElement>(
      'nav[data-settings-navigation] div:has(> [role="treegrid"])'
    );
    const rows = [...(box?.querySelectorAll<HTMLElement>('[role="row"][data-key]') ?? [])];
    const sections: string[] = [];
    let current: string | null = null;
    let animating = 0;
    let rowHeight = 0;
    for (const row of rows) {
      const key = row.dataset.key ?? "";
      if (key.startsWith("row:")) {
        animating += row.getAnimations().length;
        rowHeight += row.getBoundingClientRect().height;
        const section = key.slice("row:".length).split(":")[0];
        if (!sections.includes(section)) sections.push(section);
      } else if (
        key.startsWith("section:") &&
        (row.getAttribute("aria-label") ?? "").endsWith(", current")
      ) {
        current = key.slice("section:".length);
      }
    }
    scope.__outlineSamples ??= [];
    scope.__outlineSamples.push({ sections, current, animating, rowHeight });
    if (scope.__outlineRunning) requestAnimationFrame(read);
  };
  scope.__outlineSamples = [];
  scope.__outlineRunning = true;
  requestAnimationFrame(read);
};

const STOP_SAMPLER = () => {
  const scope = window as unknown as {
    __outlineSamples?: OutlineSectionFrame[];
    __outlineRunning?: boolean;
  };
  scope.__outlineRunning = false;
  const samples = scope.__outlineSamples ?? [];
  scope.__outlineSamples = undefined;
  return samples;
};

export interface OutlineMotionRow {
  key: string;
  height: number;
  layoutTop: number;
  top: number;
  bottom: number;
  opacity: number;
  textHeight: number;
  textWidth: number;
  properties: string[];
  settledHeight: number;
  settledTextHeight: number;
  settledTextWidth: number;
}

export interface OutlineMotionFrame {
  current: string | null;
  rows: OutlineMotionRow[];
}

type SampledMotionRow = Omit<
  OutlineMotionRow,
  "settledHeight" | "settledTextHeight" | "settledTextWidth"
>;

const START_MOTION_SAMPLER = () => {
  const scope = window as unknown as {
    __outlineMotionSamples?: { current: string | null; rows: SampledMotionRow[] }[];
    __outlineMotionRunning?: boolean;
  };
  const read = (): void => {
    const box = document.querySelector<HTMLElement>(
      'nav[data-settings-navigation] div:has(> [role="treegrid"])'
    );
    const rows = [...(box?.querySelectorAll<HTMLElement>('[role="row"][data-key]') ?? [])].map(
      (row) => {
        const rect = row.getBoundingClientRect();
        const label = row.querySelector<HTMLElement>("span") ?? row;
        const labelRect = label.getBoundingClientRect();
        return {
          key: row.dataset.key ?? "",
          top: rect.top,
          bottom: rect.bottom,
          height: rect.height,
          layoutTop: row.offsetTop,
          opacity: +(+getComputedStyle(row).opacity).toFixed(3),
          textHeight: labelRect.height,
          textWidth: labelRect.width,
          properties: row
            .getAnimations()
            .filter(
              (animation) =>
                !(typeof CSSTransition !== "undefined" && animation instanceof CSSTransition)
            )
            .flatMap((animation) =>
              ((animation.effect as KeyframeEffect | null)?.getKeyframes() ?? []).flatMap(
                (keyframe) =>
                  Object.keys(keyframe).filter(
                    (property) =>
                      property !== "offset" &&
                      property !== "computedOffset" &&
                      property !== "easing" &&
                      property !== "composite"
                  )
              )
            ),
        };
      }
    );
    const current =
      box?.querySelector<HTMLElement>('[role="row"][aria-label$=", current"]')?.dataset.key ?? null;
    scope.__outlineMotionSamples ??= [];
    scope.__outlineMotionSamples.push({ current, rows });
    if (scope.__outlineMotionRunning) requestAnimationFrame(read);
  };
  scope.__outlineMotionSamples = [];
  scope.__outlineMotionRunning = true;
  requestAnimationFrame(read);
};

const STOP_MOTION_SAMPLER = (): OutlineMotionFrame[] => {
  const scope = window as unknown as {
    __outlineMotionSamples?: { current: string | null; rows: SampledMotionRow[] }[];
    __outlineMotionRunning?: boolean;
  };
  scope.__outlineMotionRunning = false;
  const samples = scope.__outlineMotionSamples ?? [];
  scope.__outlineMotionSamples = undefined;
  const tallest = new Map<string, number>();
  const largest = new Map<string, { height: number; width: number }>();
  for (const frame of samples)
    for (const row of frame.rows) {
      const seen = tallest.get(row.key);
      if (seen === undefined || row.height > seen) tallest.set(row.key, row.height);
      const label = largest.get(row.key);
      if (!label || row.textHeight > label.height)
        largest.set(row.key, { height: row.textHeight, width: row.textWidth });
    }
  return samples.map((frame) => ({
    current: frame.current,
    rows: frame.rows.map((row) => {
      const label = largest.get(row.key);
      return {
        ...row,
        settledHeight: tallest.get(row.key) ?? row.height,
        settledTextHeight: label?.height ?? row.textHeight,
        settledTextWidth: label?.width ?? row.textWidth,
      };
    }),
  }));
};

export async function recordOutlineFrames(
  page: Page,
  press: () => Promise<void>,
  presses: number
): Promise<OutlineMotionFrame[]> {
  await page.evaluate(START_MOTION_SAMPLER);
  for (let pressIndex = 0; pressIndex < presses; pressIndex++) await press();
  await page.evaluate(
    ([frames]) =>
      new Promise<void>((resolve) => {
        let left = frames;
        const tick = () => {
          if (--left <= 0) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    [TAIL_FRAMES]
  );
  return page.evaluate(STOP_MOTION_SAMPLER);
}

export async function recordOutlineSections(
  page: Page,
  press: () => Promise<void>,
  presses: number = 1
): Promise<OutlineSectionFrame[]> {
  await page.evaluate(START_SAMPLER);
  for (let pressIndex = 0; pressIndex < presses; pressIndex++) await press();
  await page.evaluate(
    ([frames]) =>
      new Promise<void>((resolve) => {
        let left = frames;
        const tick = () => {
          if (--left <= 0) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    [TAIL_FRAMES]
  );
  return page.evaluate(STOP_SAMPLER);
}
