import type { Page } from "@playwright/test";
import { expectFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { capture } from "../support/capture";
import {
  recordOutlineFrames,
  recordOutlineOverflow,
  recordOutlineSections,
  waitForOutlineSettled,
  type OutlineFrame,
  type OutlineMotionFrame,
  type OutlineSectionFrame,
} from "../support/settings-outline";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

async function openSettings(page: Page) {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
}

const TRAVERSAL = 14;

const TRAVELLED_PX = 60;
const CONTINUOUS_SHARE = 3;

const FULL_CHANGE_FRAMES = 45;

const outline = (page: Page) => page.getByRole("navigation", { name: "Settings sections" });
const tree = (page: Page) => outline(page).getByRole("treegrid", { name: "Settings sections" });
const search = (page: Page) => outline(page).getByRole("searchbox", { name: "Search settings" });
const entry = (page: Page, name: string) =>
  tree(page).getByRole("row", { name: new RegExp(`^${name}(, current)?$`) });

test.describe("Settings outline @wf:settings-outline", () => {
  test("centers the settings column and outline in the content area", async ({ page }) => {
    await openSettings(page);
    await expect(outline(page)).toBeVisible();

    const row = await outline(page).locator("xpath=..").boundingBox();
    const column = await page
      .getByRole("heading", { name: "Settings", level: 1 })
      .locator("xpath=..")
      .boundingBox();
    const nav = await outline(page).boundingBox();
    expect(row && column && nav, "the row, the column and the outline have a box").toBeTruthy();

    const left = column!.x - row!.x;
    const right = row!.x + row!.width - (nav!.x + nav!.width);
    expect(
      Math.abs(left - right),
      `the column's left gap (${left}) matches the outline's right gap (${right})`
    ).toBeLessThanOrEqual(1);
  });

  test("arrows move through the sections and Enter jumps to one", async ({ page }) => {
    await openSettings(page);
    await expect(outline(page)).toBeVisible();
    await expect(entry(page, "Appearance")).toHaveAccessibleName("Appearance, current");
    await capture(page, "settings-outline");

    await tabTo(page, entry(page, "Appearance"), { backwards: true, max: 4 });
    await page.keyboard.press("ArrowDown");
    await expect(tree(page).getByRole("row", { name: "Theme" })).toBeFocused();
    await pressUntilFocused(page, "ArrowDown", entry(page, "General"));
    await pressUntilFocused(page, "ArrowDown", entry(page, "Editor"));

    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Editor", level: 2 })).toBeFocused();
    await expect(entry(page, "Editor")).toHaveAccessibleName("Editor, current");
    await expect(tree(page).getByRole("row", { name: "Auto-close pairs" })).toBeVisible();
    await capture(page, "settings-outline-editor");
  });

  test("Search narrows to matching rows; Escape clears", async ({ page }) => {
    await openSettings(page);
    await tabTo(page, search(page), { backwards: true, max: 6 });
    await expect(search(page)).toHaveAttribute("placeholder", "Search");
    await page.keyboard.type("markdown");

    await expect(tree(page).getByRole("row")).toHaveText([
      "Editor",
      "Prompt to convert pasted Markdown",
    ]);
    await capture(page, "settings-outline-search", { around: [outline(page)] });

    await page.keyboard.type("zzz");
    await expect(outline(page).getByText("No matches")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(search(page)).toHaveValue("");
    await expect(entry(page, "About")).toBeVisible();
  });

  test("Enter on a row focuses its control", async ({ page }) => {
    await openSettings(page);
    await tabTo(page, search(page), { backwards: true, max: 6 });
    await page.keyboard.type("auto-save");
    await page.keyboard.press("Tab");
    await pressUntilFocused(page, "ArrowDown", tree(page).getByRole("row", { name: "Auto-save" }));

    await page.keyboard.press("Enter");
    await expect(page.getByRole("switch", { name: "Auto-save" })).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByRole("switch", { name: "Auto-save" })).not.toBeChecked();
  });

  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("Scrolling by keyboard never overflows the outline @wf:settings-outline", async ({
    page,
  }) => {
    await openSettings(page);
    await expect(outline(page)).toBeVisible();

    await tabTo(page, entry(page, "Appearance"), { backwards: true, max: 4 });
    await pressUntilFocused(page, "ArrowDown", entry(page, "General"));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "General", level: 2 })).toBeFocused();
    await waitForOutlineSettled(page);

    const frames = await recordOutlineOverflow(page, () => page.keyboard.press("PageDown"));
    expect(frames.length, "outline scroll box sampled while scrolling").toBeGreaterThan(1);
    expect(
      new Set(frames.map((f) => f.mainScrollTop)).size,
      "PageDown moved the Settings scroller"
    ).toBeGreaterThan(1);
    await capture(page, "settings-outline-keyboard-scroll");

    const worstOf = (axis: (f: OutlineFrame) => number): OutlineFrame =>
      frames.reduce((a, b) => (axis(b) > axis(a) ? b : a));
    const worstVertical = worstOf((f) => f.vOverflow);
    const worstHorizontal = worstOf((f) => f.hOverflow);
    expect(
      worstVertical.vOverflow,
      `no vertical overflow while the outline moves: ${JSON.stringify(worstVertical)}`
    ).toBe(0);
    expect(
      worstHorizontal.hOverflow,
      `no horizontal overflow while the outline moves: ${JSON.stringify(worstHorizontal)}`
    ).toBeLessThanOrEqual(0);
  });

  test("A section change folds the old rows away before the new ones appear", async ({ page }) => {
    await openSettings(page);
    await tabTo(page, entry(page, "Appearance"), { backwards: true, max: 4 });
    await pressUntilFocused(page, "ArrowDown", entry(page, "General"));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "General", level: 2 })).toBeFocused();
    await waitForOutlineSettled(page);

    const frames = await recordOutlineFrames(page, () => page.keyboard.press("PageDown"), 1);
    expect(frames.length, "outline sampled per painted frame").toBeGreaterThan(30);
    const sectionsOf = (frame: OutlineMotionFrame) =>
      new Set(
        frame.rows
          .filter((row) => row.key.startsWith("row:"))
          .map((row) => row.key.slice("row:".length).split(":")[0])
      );
    expect(
      frames.filter((frame) => sectionsOf(frame).size > 1),
      `no frame may hold two sections' rows at once: ${JSON.stringify(
        frames.filter((frame) => sectionsOf(frame).size > 0).slice(0, 12)
      )}`
    ).toEqual([]);
    expect(new Set(frames.map((frame) => frame.current)).size).toBeGreaterThan(1);
    const folding = frames.filter((frame) => {
      const section = frame.current?.replace(/^section:/, "");
      return (
        section !== undefined &&
        frame.rows.some(
          (row) =>
            row.key.startsWith(`row:${section}:`) &&
            row.height > 1 &&
            row.height < row.settledHeight - 1
        )
      );
    });
    expect(
      folding,
      `the old rows folded away over frames: ${JSON.stringify(
        frames.map(
          (frame) =>
            `${frame.current}/${[...sectionsOf(frame)]}=${frame.rows
              .filter((row) => row.key.startsWith("row:"))
              .map((row) => row.height.toFixed(1))
              .join(",")}`
        )
      )}`
    ).not.toEqual([]);
    const last = frames.at(-1)!;
    const lastSection = last.current?.replace(/^section:/, "") ?? "";
    const lastRows = last.rows.filter((row) => row.key.startsWith(`row:${lastSection}:`));
    expect(lastRows.length).toBeGreaterThan(0);
    expect(lastRows.every((row) => Math.abs(row.height - row.settledHeight) <= 1)).toBe(true);
  });

  test("Fast scrolling shows the current section without leftover motion", async ({ page }) => {
    await openSettings(page);
    await tabTo(page, entry(page, "Appearance"), { backwards: true, max: 4 });
    await pressUntilFocused(page, "ArrowDown", entry(page, "General"));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "General", level: 2 })).toBeFocused();
    await waitForOutlineSettled(page);

    const frames = await recordOutlineSections(page, () => page.keyboard.press("PageDown"), 6);
    expect(frames.length, "outline sampled per painted frame").toBeGreaterThan(30);
    expect(
      new Set(frames.map((frame) => frame.current)).size,
      "the presses moved the scroll spy"
    ).toBeGreaterThan(1);
    expect(
      frames.filter((frame) => frame.sections.length > 1),
      `no frame may hold two sections' rows at once: ${JSON.stringify(frames.slice(-8))}`
    ).toEqual([]);

    const atRest = (frame: OutlineSectionFrame) =>
      frame.animating === 0 && frame.sections.length === 1 && frame.sections[0] === frame.current;
    let lastMoving = -1;
    for (let index = frames.length - 1; index >= 0; index--) {
      if (atRest(frames[index])) continue;
      lastMoving = index;
      break;
    }
    expect(lastMoving, "the series animated at all").toBeGreaterThanOrEqual(0);
    const settled = frames.slice(lastMoving + 1);
    expect(
      settled.length,
      `the outline came to rest within 3 frames of its last change: ${JSON.stringify(frames.slice(-10))}`
    ).toBeGreaterThanOrEqual(3);
    expect(
      settled.filter((frame) => !atRest(frame)),
      `the outline stayed at rest: ${JSON.stringify(settled.slice(0, 6))}`
    ).toEqual([]);
  });

  test("Outline rows never squash their label during a section change @wf:settings-outline", async ({
    page,
  }) => {
    const frames = await traverseOutline(page);

    const squashed: string[] = [];
    frames.forEach((frame, index) => {
      for (const row of frame.rows) {
        if (!row.key.startsWith("row:") || row.textHeight <= 0) continue;
        if (
          Math.abs(row.textHeight - row.settledTextHeight) > 0.5 ||
          Math.abs(row.textWidth - row.settledTextWidth) > 0.5
        )
          squashed.push(
            `f${index} ${row.key} label=${row.textWidth.toFixed(2)}x${row.textHeight.toFixed(2)} settled=${row.settledTextWidth.toFixed(2)}x${row.settledTextHeight.toFixed(2)}`
          );
      }
    });
    expect(
      squashed.slice(0, 8),
      `${squashed.length} frames where a label was not its own size: ${JSON.stringify(
        squashed.slice(0, 8)
      )}`
    ).toEqual([]);
  });

  test("The section change animates nothing but row heights @wf:settings-outline", async ({
    page,
  }) => {
    const frames = await traverseOutline(page);

    const animated = new Set(
      frames.flatMap((frame) => frame.rows.flatMap((row) => row.properties))
    );
    expect(
      [...animated].sort(),
      `the motion animated more than a row's height: ${JSON.stringify([...animated])}`
    ).toEqual(["height"]);
    const holes = frames.flatMap((frame, index) =>
      frame.rows
        .filter((row) => row.height > 1 && row.opacity <= 0.05)
        .map((row) => `f${index} ${row.key} reserves ${row.height.toFixed(1)}px of nothing`)
    );
    expect(
      holes.slice(0, 8),
      `${holes.length} frames left an empty hole: ${JSON.stringify(holes.slice(0, 8))}`
    ).toEqual([]);
  });

  test("A section folds and grows behind one edge @wf:settings-outline", async ({ page }) => {
    const frames = await traverseOutline(page);

    const shredded: string[] = [];
    frames.forEach((frame, index) => {
      const bySection = new Map<string, string[]>();
      for (const row of frame.rows) {
        if (!row.key.startsWith("row:")) continue;
        const section = row.key.slice("row:".length).split(":")[0];
        if (row.height <= 1 || row.height >= row.settledHeight - 1) continue;
        const keys = bySection.get(section) ?? [];
        keys.push(row.key);
        bySection.set(section, keys);
      }
      for (const [section, keys] of bySection) {
        if (keys.length > 1) shredded.push(`f${index} ${section}: ${keys.join(",")}`);
      }
    });
    expect(
      shredded.slice(0, 8),
      `${shredded.length} frames cut more than one row of a section: ${JSON.stringify(
        shredded.slice(0, 8)
      )}`
    ).toEqual([]);
  });

  test("Rapid retargeting moves the outline continuously @wf:settings-outline", async ({
    page,
  }) => {
    await openSettings(page);
    await tabTo(page, entry(page, "Appearance"), { backwards: true, max: 4 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Appearance", level: 2 })).toBeFocused();
    await waitForOutlineSettled(page);

    const frames = await recordOutlineFrames(page, () => page.keyboard.press("PageDown"), 6);
    expect(frames.length, "outline sampled per painted frame").toBeGreaterThan(30);
    expect(
      new Set(frames.map((frame) => frame.current)).size,
      "the presses moved the scroll spy"
    ).toBeGreaterThan(1);

    const offsets = new Map<string, number[]>();
    for (const frame of frames)
      for (const row of frame.rows) {
        if (!row.key.startsWith("section:")) continue;
        const seen = offsets.get(row.key) ?? [];
        seen.push(row.layoutTop);
        offsets.set(row.key, seen);
      }
    const jumps: string[] = [];
    for (const [key, tops] of offsets) {
      const deltas = tops.slice(1).map((top, index) => Math.abs(top - tops[index]));
      const travelled = deltas.reduce((total, delta) => total + delta, 0);
      if (travelled < TRAVELLED_PX) continue;
      const worst = Math.max(...deltas);
      if (worst > travelled / CONTINUOUS_SHARE)
        jumps.push(
          `${key} moved ${worst.toFixed(1)}px of the ${travelled.toFixed(1)}px it travelled in one frame`
        );
    }
    expect(
      jumps.slice(0, 8),
      `${jumps.length} headers jumped instead of travelling: ${JSON.stringify(jumps.slice(0, 8))}`
    ).toEqual([]);

    const moving = (frame: OutlineMotionFrame) =>
      frame.rows.some((row) => row.properties.length > 0) ||
      frame.rows.some((row) => row.height < row.settledHeight - 1);
    let lastMoving = -1;
    for (let index = frames.length - 1; index >= 0; index--) {
      if (!moving(frames[index])) continue;
      lastMoving = index;
      break;
    }
    const settledFrames = frames.length - 1 - lastMoving;
    expect(
      settledFrames,
      `the outline came to rest within 4 frames of its last motion: ${JSON.stringify(
        frames.slice(-8).map((frame) => `${frame.current}/${moving(frame)}`)
      )}`
    ).toBeGreaterThanOrEqual(4);
    const lastSection = frames.at(-1)?.current?.replace(/^section:/, "") ?? "";
    expect(
      frames
        .at(-1)!
        .rows.some((row) => row.key.startsWith(`row:${lastSection}:`) && row.height > 1),
      "the section the outline came to rest on is the one whose rows it holds"
    ).toBe(true);
  });

  test("The highlighted section is never shown without its rows @wf:settings-outline", async ({
    page,
  }) => {
    const frames = await traverseOutline(page);

    const rowSections = new Set(
      frames
        .flatMap((frame) => frame.rows)
        .filter((row) => row.key.startsWith("row:"))
        .map((row) => row.key.slice("row:".length).split(":")[0])
    );
    let longest = 0;
    let run = 0;
    let previous: string | null = null;
    for (const frame of frames) {
      const section = frame.current?.replace(/^section:/, "") ?? null;
      if (section !== previous) {
        run = 0;
        previous = section;
      }
      if (!section || !rowSections.has(section)) {
        run = 0;
        continue;
      }
      const visible = frame.rows.some(
        (row) => row.key.startsWith(`row:${section}:`) && row.height > 1
      );
      run = visible ? 0 : run + 1;
      longest = Math.max(longest, run);
    }
    expect(
      longest,
      `the current section showed no visible row for ${longest} frames: ${JSON.stringify(
        frames.map(
          (frame) =>
            `${frame.current}/${frame.rows
              .filter((row) => row.key.startsWith("row:") && row.height > 1)
              .map((row) => row.key)
              .join("+")}`
        )
      )}`
    ).toBeLessThanOrEqual(3);
  });

  test("Outline rows never draw over each other @wf:settings-outline", async ({ page }) => {
    const frames = await traverseOutline(page);

    const overlaps: string[] = [];
    frames.forEach((frame, index) => {
      const visible = frame.rows.filter((row) => row.height > 1);
      for (let i = 0; i < visible.length; i++)
        for (let j = i + 1; j < visible.length; j++) {
          const overlap =
            Math.min(visible[i].bottom, visible[j].bottom) -
            Math.max(visible[i].top, visible[j].top);
          if (overlap > 2)
            overlaps.push(
              `f${index} ${visible[i].key} over ${visible[j].key} by ${overlap.toFixed(1)}px`
            );
        }
    });
    expect(
      overlaps.slice(0, 12),
      `${overlaps.length} overlapping frames, first: ${JSON.stringify(overlaps.slice(0, 12))}`
    ).toEqual([]);
  });

  async function traverseOutline(page: Page): Promise<OutlineMotionFrame[]> {
    await openSettings(page);
    await tabTo(page, entry(page, "Appearance"), { backwards: true, max: 4 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Appearance", level: 2 })).toBeFocused();
    await waitForOutlineSettled(page);
    let index = 0;
    return recordOutlineFrames(
      page,
      async () => {
        await page.keyboard.press(index++ < TRAVERSAL ? "PageDown" : "PageUp");
        await page.waitForTimeout(260);
      },
      TRAVERSAL * 2
    );
  }

  test.describe("short window", () => {
    test.use({ viewport: { width: 1280, height: 600 } });

    test("Keyboard scrolling keeps the scrollbar width steady at 1280x600", async ({ page }) => {
      test.setTimeout(60_000);
      await openSettings(page);
      await expect(outline(page)).toBeVisible();

      await tabTo(page, entry(page, "Appearance"), { backwards: true, max: 4 });
      await pressUntilFocused(page, "ArrowDown", entry(page, "General"));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "General", level: 2 })).toBeFocused();
      await waitForOutlineSettled(page);

      const frames = [
        ...(await recordOutlineOverflow(
          page,
          () => page.keyboard.press("PageDown"),
          TRAVERSAL,
          FULL_CHANGE_FRAMES
        )),
        ...(await recordOutlineOverflow(
          page,
          () => page.keyboard.press("PageUp"),
          TRAVERSAL,
          FULL_CHANGE_FRAMES
        )),
      ];
      expect(frames.length, "outline scroll box sampled while scrolling").toBeGreaterThan(1);
      expect(
        new Set(frames.map((f) => f.mainScrollTop)).size,
        "PageDown and PageUp moved the Settings scroller"
      ).toBeGreaterThan(1);
      await capture(page, "settings-outline-scrollbar-width");

      const fitted = frames.filter((f) => f.vOverflow <= 0);
      const overflowing = frames.filter((f) => f.vOverflow > 0);
      expect(
        overflowing.map((f) => `${f.sectionLabel}=${f.vOverflow}`),
        "sections whose expanded rows really overflow the outline"
      ).not.toEqual([]);
      expect(fitted.length, "frames where the whole outline fits").toBeGreaterThan(0);

      const widths = [...new Set(frames.map((f) => f.clientWidth))].sort((a, b) => a - b);
      expect(
        widths,
        `outline scroll box client width per painted frame: ${JSON.stringify(
          frames.map((f) => `${f.sectionLabel ?? "-"}:${f.clientWidth}/${f.gutterWidth}`)
        )}`
      ).toHaveLength(1);
      const gutters = [...new Set(frames.map((f) => f.gutterWidth))].sort((a, b) => a - b);
      expect(
        gutters,
        "the reserved scrollbar gutter must be the same whether or not the bar shows"
      ).toHaveLength(1);
    });
  });
});

test.describe("Settings section menu @wf:settings-outline", () => {
  test.use({ viewport: { width: 700, height: 900 } });

  test("Narrow panel: section menu, Escape returns focus to its button", async ({ page }) => {
    await openSettings(page);
    await expect(outline(page)).toBeHidden();
    const trigger = page.getByRole("button", { name: "Jump to section, current: Appearance" });

    await tabTo(page, trigger);
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expectFocusWithin(menu);
    await expect(menu.getByRole("menuitem", { name: "Appearance" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "General" })).toBeFocused();
    await capture(page, "settings-section-menu");

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();

    await page.keyboard.press("Enter");
    await pressUntilFocused(page, "ArrowDown", menu.getByRole("menuitem", { name: "Sync" }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Sync", level: 2 })).toBeFocused();
    await expect(
      page.getByRole("button", { name: "Jump to section, current: Sync" })
    ).toBeVisible();
  });
});
