import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import init, { Model } from "@ironcalc/wasm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chart, SheetChart } from "../charts";
import en from "../locales/runtime/en.json";
import { drawChart } from "./chart-draw";
import { type ChartLayer, createChartLayer } from "./chart-layer";
import { createEngine, type Engine } from "./engine";
import { type GridKeys, installGridKeys } from "./grid-keys";

vi.mock("./chart-draw", () => ({
  drawChart: vi.fn(() => ({ resize: vi.fn(), destroy: vi.fn() })),
  chartPng: vi.fn(async () => new Uint8Array([137])),
  prefersMotion: () => false,
  readTheme: () => ({}),
}));

const STATS: Chart = {
  id: "stats",
  sheetId: 1,
  range: { sheetId: 1, r1: 1, c1: 1, r2: 3, c2: 2 },
  type: "line",
  title: "Health",
  x: 300,
  y: 100,
  w: 300,
  h: 200,
  headerRow: true,
  headerColumn: true,
  orientation: "columns",
  horizontal: false,
  stacked: false,
  thresholds: [],
  later: { kept: true },
};

const drawn = vi.mocked(drawChart);
const onEdit = vi.fn();
let engine: Engine;
let layer: ChartLayer;
let keys: GridKeys;

beforeAll(async () => {
  const path = createRequire(import.meta.url).resolve("@ironcalc/wasm/wasm_bg.wasm");
  await init({ module_or_path: readFileSync(path) });
});

function start(charts: SheetChart[] = [STATS], readOnly = false): void {
  document.body.innerHTML = `<div class="ic-workbook-container"><div class="ic-worksheet-wrapper">
    <div class="ic-worksheet-sheet-container"></div></div></div>`;
  const grid = document.querySelector<HTMLElement>(".ic-workbook-container") as HTMLElement;
  const model = new Model("Test", "en", "UTC", "en");
  [
    ["Level", "HP"],
    ["Level 1", "10"],
    ["Level 2", "18"],
  ].forEach((row, r) => {
    row.forEach((input, c) => {
      model.setUserInput(0, r + 1, c + 1, input);
    });
  });
  engine = createEngine(model, charts);
  keys = installGridKeys(grid);
  const { model: front, ...rest } = engine;
  layer = createChartLayer({
    grid,
    model: front,
    engine: rest,
    keys,
    language: "en",
    readOnly,
    onEdit,
    onError: () => expect.fail("the layer failed"),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
});
afterEach(() => {
  layer.destroy();
  keys.remove();
  vi.restoreAllMocks();
});

const box = (title = "Health") =>
  document.querySelector<HTMLElement>(`.chart[aria-label^="${title}"]`) as HTMLElement;
const saved = () => engine.getCharts()[0] as Chart;
const spot = () => ({ left: box().style.left, top: box().style.top });
const shown = () => waitFor(() => expect(box()).not.toBeNull());

describe("Charts over the grid", () => {
  it("names each Chart and sums up its values in text", async () => {
    start([{ ...STATS, thresholds: [{ id: "t", label: "Boss", value: 15 }] }]);
    await shown();
    expect(box()).toHaveAccessibleName("Health, line Chart");
    expect(box()).toHaveAccessibleDescription(
      `2 points per series. HP: 10 to 18, lowest 10, highest 18. Threshold Boss: 15. ${en["chart.keys"]}`
    );
  });

  it("draws again only the Charts whose values changed", async () => {
    start([STATS, { ...STATS, id: "other", range: { sheetId: 1, r1: 8, c1: 1, r2: 9, c2: 1 } }]);
    await waitFor(() => expect(drawn).toHaveBeenCalledTimes(1));
    engine.model.setUserInput(0, 20, 1, "far away");
    engine.model.setUserInput(0, 2, 2, "11");
    await waitFor(() => expect(drawn).toHaveBeenCalledTimes(2));
    expect(drawn.mock.lastCall?.[1].data.series).toEqual([{ name: "HP", values: [11, 18] }]);
  });

  it("follows the scroll and leaves with its Sheet", async () => {
    start();
    await shown();
    expect(spot()).toEqual({ left: "300px", top: "100px" });
    engine.model.setTopLeftVisibleCell(3, 2);
    expect(spot()).toEqual({ left: "210px", top: "50px" });
    engine.model.setTopLeftVisibleCell(100, 1);
    expect(box()).toHaveAttribute("data-away");
    engine.model.newSheet();
    engine.model.setSelectedSheet(1);
    expect(document.querySelector(".chart")).toBeNull();
    engine.model.setSelectedSheet(0);
    await shown();
  });

  it("keeps a Chart that starts in frozen rows still and cuts the others at the frozen edge", async () => {
    start([STATS, { ...STATS, id: "top", title: "Pinned", y: 10 }]);
    engine.model.setFrozenRowsCount(0, 2);
    engine.model.setTopLeftVisibleCell(6, 1);
    await waitFor(() => expect(box("Pinned")).not.toBeNull());
    expect(box("Pinned").style.top).toBe("10px");
    expect(box().style.top).toBe("28px");
    expect(box().style.clipPath).toBe("inset(25px 0px 0px)");
  });

  it("says when its cells were deleted, and when they hold no numbers", async () => {
    start();
    await waitFor(() => expect(drawn).toHaveBeenCalledOnce());
    engine.model.rangeClearContents(0, 1, 1, 3, 2);
    await waitFor(() => expect(box()).toHaveTextContent(en["chart.noNumbers"]));
    engine.model.deleteRows(0, 1, 3);
    await waitFor(() => expect(box()).toHaveTextContent(en["chart.noRange"]));
  });

  it("leaves a Chart it does not know untouched", async () => {
    const future = { ...STATS, id: "f", type: "scatter" };
    start([future, STATS]);
    await shown();
    layer.remove("stats");
    expect(engine.getCharts()).toEqual([future]);
  });
});

describe("the keyboard on a Chart", () => {
  async function focused(readOnly = false) {
    start([STATS], readOnly);
    await shown();
    const user = userEvent.setup();
    keys.focusGrid();
    await user.keyboard("{F8}");
    expect(box()).toHaveFocus();
    return user;
  }

  it("moves with arrows and resizes with Shift, one undo step for each held key", async () => {
    const user = await focused();
    await user.keyboard("{ArrowRight>5/}");
    expect(saved()).toEqual({ ...STATS, x: 350 });
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(saved()).toEqual({ ...STATS, x: 350, h: 210 });
    expect(box()).toHaveFocus();

    engine.model.undo();
    expect(saved()).toEqual({ ...STATS, x: 350 });
    engine.model.undo();
    expect(saved()).toEqual(STATS);
    expect(engine.model.canUndo()).toBe(false);
    engine.model.redo();
    expect(spot().left).toBe("350px");
  });

  it("stops at the corner of the Sheet and at the smallest size", async () => {
    const user = await focused();
    await user.keyboard("{ArrowUp>40/}{Shift>}{ArrowLeft>40/}{/Shift}");
    expect(saved()).toMatchObject({ x: 300, y: 0, w: 160, h: 200 });
  });

  it("edits with Enter", async () => {
    const user = await focused();
    await user.keyboard("{Enter}");
    expect(onEdit).toHaveBeenCalledExactlyOnceWith("stats");
  });

  it("removes with Delete, gives focus to the cells, and undo brings it back", async () => {
    const user = await focused();
    await user.keyboard("{Delete}");
    expect(engine.getCharts()).toEqual([]);
    expect(document.querySelector(".ic-workbook-container")).toHaveFocus();
    engine.model.undo();
    expect(saved()).toEqual(STATS);
  });

  it("goes back to the cells with Escape", async () => {
    const user = await focused();
    await user.keyboard("{Escape}");
    expect(document.querySelector(".ic-workbook-container")).toHaveFocus();
  });

  it("changes nothing in a read-only Spreadsheet", async () => {
    const user = await focused(true);
    await user.keyboard("{ArrowRight}{Delete}{Enter}");
    expect(saved()).toEqual(STATS);
    expect(onEdit).not.toHaveBeenCalled();
  });
});

describe("the pointer on a Chart", () => {
  function drag(target: Element, dx: number, dy: number): void {
    fireEvent.pointerDown(target, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(target, { clientX: dx / 2, clientY: dy / 2 });
    fireEvent.pointerMove(target, { clientX: dx, clientY: dy });
  }

  it("drags and resizes, one undo step each", async () => {
    start();
    await shown();
    drag(box(), 40, -30);
    fireEvent.pointerUp(box());
    const handle = box().querySelector('[data-edge="nw"]') as Element;
    drag(handle, 20, 10);
    fireEvent.pointerUp(handle);
    expect(saved()).toEqual({ ...STATS, x: 360, y: 80, w: 280, h: 190 });
    engine.model.undo();
    expect(saved()).toEqual({ ...STATS, x: 340, y: 70 });
    engine.model.undo();
    expect(saved()).toEqual(STATS);
  });

  it("drops the move on Escape and ignores a click", async () => {
    start();
    await shown();
    const before = engine.getCharts();
    drag(box(), 40, 40);
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerUp(box());
    drag(box(), 1, 1);
    fireEvent.pointerUp(box());
    expect(engine.getCharts()).toBe(before);
    expect(spot()).toEqual({ left: "300px", top: "100px" });
  });
});

describe("requests from the page", () => {
  it("adds and replaces a Chart as one undo step, and skips an equal one", () => {
    start([]);
    layer.put(STATS);
    layer.put({ ...STATS, title: "HP" });
    layer.put({ ...STATS, title: "HP" });
    expect(engine.getCharts()).toEqual([{ ...STATS, title: "HP" }]);
    engine.model.undo();
    expect(engine.getCharts()).toEqual([STATS]);
    engine.model.undo();
    expect(engine.getCharts()).toEqual([]);
  });

  it("suggests a Chart from the cells around the selected one, in a free place", () => {
    start();
    engine.model.setSelectedCell(2, 2);
    const chart = layer.suggest();
    expect(chart).toMatchObject({
      sheetId: 1,
      range: { sheetId: 1, r1: 1, c1: 1, r2: 3, c2: 2 },
      title: "",
      headerRow: true,
      headerColumn: true,
      orientation: "columns",
    });
    expect(chart.x >= 600 || chart.y >= 300 || chart.y + chart.h <= 100).toBe(true);
    expect(chart.id).not.toBe(layer.suggest().id);
  });

  it("has a picture only for a Chart with cells", async () => {
    start([STATS, { ...STATS, id: "lost", range: null }]);
    expect(await layer.toPng("stats")).toEqual(new Uint8Array([137]));
    expect(await layer.toPng("lost")).toBeNull();
    expect(await layer.toPng("nope")).toBeNull();
  });
});
