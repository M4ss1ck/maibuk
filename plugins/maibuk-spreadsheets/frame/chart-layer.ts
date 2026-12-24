import type { Model } from "@ironcalc/wasm";
import { type Chart, isChart, MIN_CHART_HEIGHT, MIN_CHART_WIDTH } from "../charts";
import { baseLanguage, format, translate } from "../i18n";
import { type ChartData, dataRegion, detectHeaders, readChartData } from "./chart-data";
import { chartPng, type Drawing, drawChart, prefersMotion, readTheme } from "./chart-draw";
import type { Engine } from "./engine";
import { type GridKeys, SHEET } from "./grid-keys";
import { createSender } from "./sender";

const SCROLLER = ".ic-worksheet-wrapper";
const FROZEN_GAP = 3;
const TO_CHARTS = "F8";
const KEY_STEP = 10;
const DRAG_THRESHOLD = 3;
const PLACE_STEP = 20;
const DRAFT_WIDTH = 480;
const DRAFT_HEIGHT = 300;
const EDGES = ["n", "ne", "e", "se", "s", "sw", "w", "nw"] as const;
const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};

type Bounds = Pick<Chart, "x" | "y" | "w" | "h">;

interface Pane {
  frozen: number;
  start: number;
  scrolled: number;
}

interface Box {
  element: HTMLElement;
  message: HTMLElement;
  summary: HTMLElement;
  chart: Chart;
  drawing: Drawing | null;
  drawnAs: string;
}

export interface ChartLayerOptions {
  grid: HTMLElement;
  model: Model;
  engine: Omit<Engine, "model">;
  keys: GridKeys;
  language: string;
  readOnly: boolean;
  onEdit(chartId: string): void;
  onError(): void;
}

export interface ChartLayer {
  put(chart: Chart): void;
  remove(chartId: string): void;
  toPng(chartId: string): Promise<Uint8Array | null>;
  suggest(): Chart;
  commit(): void;
  setLanguage(language: string): void;
  destroy(): void;
}

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function overlaps(a: Bounds, b: Bounds): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function sameBounds(a: Bounds, b: Bounds): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function moved(from: Bounds, dx: number, dy: number): Bounds {
  return { ...from, x: Math.max(0, from.x + dx), y: Math.max(0, from.y + dy) };
}

function resized(from: Bounds, edge: string, dx: number, dy: number): Bounds {
  const right = from.x + from.w;
  const bottom = from.y + from.h;
  const next = { ...from };
  if (edge.includes("e")) next.w = Math.max(MIN_CHART_WIDTH, from.w + dx);
  if (edge.includes("s")) next.h = Math.max(MIN_CHART_HEIGHT, from.h + dy);
  if (edge.includes("w")) {
    next.x = Math.max(0, Math.min(from.x + dx, right - MIN_CHART_WIDTH));
    next.w = right - next.x;
  }
  if (edge.includes("n")) {
    next.y = Math.max(0, Math.min(from.y + dy, bottom - MIN_CHART_HEIGHT));
    next.h = bottom - next.y;
  }
  return next;
}

function sum(count: number, size: (index: number) => number): number {
  let total = 0;
  for (let index = 1; index <= count; index += 1) total += size(index);
  return total;
}

function summarize(data: ChartData, language: string): string {
  const number = new Intl.NumberFormat(language);
  const parts = [format(translate(language, "chart.summary"), { points: data.labels.length })];
  for (const { name, values } of data.series) {
    const numbers = values.filter((value) => value !== null);
    if (numbers.length === 0) continue;
    parts.push(
      format(translate(language, "chart.series"), {
        name,
        first: number.format(numbers[0]),
        last: number.format(numbers[numbers.length - 1]),
        low: number.format(numbers.reduce((a, b) => Math.min(a, b))),
        high: number.format(numbers.reduce((a, b) => Math.max(a, b))),
      })
    );
  }
  for (const { label, value } of data.thresholds) {
    parts.push(
      format(translate(language, "chart.threshold"), { label, value: number.format(value) })
    );
  }
  return parts.join(" ");
}

export function createChartLayer(options: ChartLayerOptions): ChartLayer {
  const { grid, model, engine, keys, readOnly } = options;
  let language = baseLanguage(options.language);
  const layer = document.createElement("div");
  layer.className = "charts";
  const hint = document.createElement("span");
  hint.id = "chart-keys";
  hint.hidden = true;
  const boxes = new Map<string, Box>();
  let draft: { id: string; bounds: Bounds } | null = null;

  const charts = () => engine.getCharts().filter(isChart);
  const activeSheetId = () => model.getWorksheetsProperties()[model.getSelectedSheet()].sheet_id;
  const chartsHere = () => {
    const sheetId = activeSheetId();
    return charts().filter((chart) => chart.sheetId === sheetId);
  };

  function panes(): { x: Pane; y: Pane } {
    const sheet = model.getSelectedSheet();
    const width = sum(model.getFrozenColumnsCount(sheet), (at) => model.getColumnWidth(sheet, at));
    const height = sum(model.getFrozenRowsCount(sheet), (at) => model.getRowHeight(sheet, at));
    const pane = (frozen: number, scroll: number): Pane => ({
      frozen,
      start: frozen === 0 ? 0 : frozen + FROZEN_GAP,
      scrolled: Math.max(frozen, scroll),
    });
    return { x: pane(width, model.getScrollX()), y: pane(height, model.getScrollY()) };
  }

  const onScreen = (at: number, pane: Pane) =>
    at < pane.frozen ? at : pane.start + at - pane.scrolled;
  const hiddenBefore = (at: number, pane: Pane) =>
    at < pane.frozen ? 0 : Math.max(0, pane.start - onScreen(at, pane));

  const isOnAxis = (at: number, size: number, pane: Pane, visible: number) =>
    hiddenBefore(at, pane) < size && onScreen(at, pane) < visible;

  function isInView({ x, y, w, h }: Bounds): boolean {
    const pane = panes();
    return isOnAxis(x, w, pane.x, layer.clientWidth) && isOnAxis(y, h, pane.y, layer.clientHeight);
  }

  const boundsOf = (chart: Chart): Bounds => (draft?.id === chart.id ? draft.bounds : chart);

  function place(): void {
    const pane = panes();
    for (const { element, chart } of boxes.values()) {
      const bounds = boundsOf(chart);
      const inView = isInView(bounds);
      const { style } = element;
      element.toggleAttribute("data-away", !inView);
      style.width = `${bounds.w}px`;
      style.height = `${bounds.h}px`;
      style.left = `${inView ? onScreen(bounds.x, pane.x) : 0}px`;
      style.top = `${inView ? onScreen(bounds.y, pane.y) : 0}px`;
      const top = hiddenBefore(bounds.y, pane.y);
      const left = hiddenBefore(bounds.x, pane.x);
      style.clipPath = inView && top + left > 0 ? `inset(${top}px 0 0 ${left}px)` : "";
    }
  }

  function reveal(chart: Chart): void {
    const { x, y, w, h } = boundsOf(chart);
    const pane = panes();
    const scroller = grid.querySelector<HTMLElement>(SCROLLER);
    if (scroller === null) return;
    if (!isOnAxis(x, w, pane.x, layer.clientWidth)) {
      scroller.scrollLeft = Math.max(0, x - pane.x.frozen);
    }
    if (!isOnAxis(y, h, pane.y, layer.clientHeight)) {
      scroller.scrollTop = Math.max(0, y - pane.y.frozen);
    }
  }

  function onGridKey(event: KeyboardEvent): void {
    const first = boxes.values().next().value;
    if (event.key !== TO_CHARTS || event.target !== grid || first === undefined) return;
    event.preventDefault();
    first.element.focus({ preventScroll: true });
  }

  function save(next: readonly unknown[]): void {
    engine.setCharts(next as ReturnType<Engine["getCharts"]>);
    keys.redraw();
  }

  function commit(): void {
    if (draft === null) return;
    const { id, bounds } = draft;
    draft = null;
    const chart = charts().find((one) => one.id === id);
    if (chart === undefined || sameBounds(chart, bounds)) return;
    save(engine.getCharts().map((one) => (one.id === id ? { ...one, ...bounds } : one)));
  }

  function remove(id: string): void {
    commit();
    const next = engine.getCharts().filter((chart) => chart.id !== id);
    if (next.length < engine.getCharts().length) save(next);
  }

  function adjust(box: Box, bounds: Bounds): void {
    draft = { id: box.chart.id, bounds };
    box.drawing?.resize(bounds.w, bounds.h);
    place();
  }

  function onKeyDown(event: KeyboardEvent, box: Box): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    const arrow = ARROWS[event.key];
    const { id } = box.chart;
    if (event.key === "Escape") {
      commit();
      keys.focusGrid();
    } else if (readOnly) {
      return;
    } else if (arrow !== undefined) {
      const from = boundsOf(box.chart);
      const [dx, dy] = arrow;
      adjust(box, event.shiftKey ? resized(from, "se", dx, dy) : moved(from, dx, dy));
      reveal(box.chart);
    } else if (event.key === "Enter") {
      commit();
      options.onEdit(id);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      remove(id);
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  function onPointerDown(event: PointerEvent, box: Box): void {
    event.stopPropagation();
    if (event.button !== 0) return;
    keys.commitEdit();
    commit();
    if (readOnly) return;
    const { element } = box;
    const edge = (event.target as HTMLElement).dataset.edge;
    const from: Bounds = { x: box.chart.x, y: box.chart.y, w: box.chart.w, h: box.chart.h };
    let isDragging = false;

    const onMove = (move: PointerEvent) => {
      const dx = Math.round(move.clientX - event.clientX);
      const dy = Math.round(move.clientY - event.clientY);
      isDragging ||= Math.hypot(dx, dy) >= DRAG_THRESHOLD;
      if (isDragging) adjust(box, edge ? resized(from, edge, dx, dy) : moved(from, dx, dy));
    };
    const stop = () => {
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerup", onUp);
      element.removeEventListener("pointercancel", onCancel);
      document.removeEventListener("keydown", onEscape, true);
    };
    const onUp = () => {
      stop();
      commit();
    };
    const onCancel = () => {
      stop();
      if (isDragging) adjust(box, from);
      draft = null;
    };
    const onEscape = (key: KeyboardEvent) => {
      if (key.key !== "Escape") return;
      key.preventDefault();
      key.stopPropagation();
      onCancel();
    };
    element.setPointerCapture(event.pointerId);
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerup", onUp);
    element.addEventListener("pointercancel", onCancel);
    document.addEventListener("keydown", onEscape, true);
  }

  function createBox(chart: Chart): Box {
    const element = document.createElement("div");
    element.className = "chart";
    element.tabIndex = 0;
    element.setAttribute("role", "group");
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    const message = document.createElement("p");
    const summary = document.createElement("span");
    summary.id = `chart-summary-${chart.id}`;
    summary.hidden = true;
    canvas.setAttribute("aria-describedby", summary.id);
    element.setAttribute("aria-describedby", `${summary.id} ${hint.id}`);
    element.append(canvas, message, summary);
    if (!readOnly) {
      for (const edge of EDGES) {
        const handle = document.createElement("span");
        handle.className = "chart-handle";
        handle.dataset.edge = edge;
        element.append(handle);
      }
    }
    const box: Box = { element, message, summary, chart, drawing: null, drawnAs: "" };
    element.addEventListener("focus", () => reveal(box.chart));
    element.addEventListener("blur", commit);
    element.addEventListener("keydown", (event) => onKeyDown(event, box));
    element.addEventListener("keyup", (event) => {
      if (event.key in ARROWS) commit();
    });
    element.addEventListener("pointerdown", (event) => onPointerDown(event, box));
    element.addEventListener("dblclick", () => {
      if (!readOnly) options.onEdit(box.chart.id);
    });
    return box;
  }

  function draw(box: Box, data: ChartData | null): void {
    const { chart, element, message, summary } = box;
    const { x: _x, y: _y, ...look } = chart;
    const theme = readTheme();
    const drawnAs = JSON.stringify([look, data, theme, language]);
    if (drawnAs === box.drawnAs) return;
    const animate = box.drawnAs === "" && prefersMotion();
    box.drawnAs = drawnAs;
    box.drawing?.destroy();
    box.drawing = null;

    const name = format(translate(language, "chart.name"), {
      title: chart.title || translate(language, "chart.untitled"),
      type: translate(language, `chart.${chart.type}`),
    });
    element.setAttribute("aria-label", name);
    const canvas = element.querySelector("canvas") as HTMLCanvasElement;
    canvas.setAttribute("aria-label", name);

    const hasNumbers = data?.series.some(({ values }) => values.some((value) => value !== null));
    canvas.hidden = !hasNumbers;
    message.hidden = hasNumbers === true;
    if (data === null || !hasNumbers) {
      message.textContent = translate(
        language,
        data === null ? "chart.noRange" : "chart.noNumbers"
      );
      summary.textContent = message.textContent;
      return;
    }
    summary.textContent = summarize(data, language);
    box.drawing = drawChart(canvas, { chart, data, theme, language, animate });
  }

  function syncBoxes(): void {
    const container = grid.querySelector(SHEET);
    if (container !== null && layer.parentNode !== container) container.append(layer);
    const here = chartsHere();
    const kept = new Set(here.map(({ id }) => id));
    for (const [id, box] of boxes) {
      if (kept.has(id)) continue;
      const hadFocus = box.element.contains(document.activeElement);
      boxes.delete(id);
      box.drawing?.destroy();
      box.element.remove();
      if (draft?.id === id) draft = null;
      if (hadFocus) keys.focusGrid();
    }
    for (const chart of here) {
      let box = boxes.get(chart.id);
      if (box === undefined) {
        box = createBox(chart);
        boxes.set(chart.id, box);
        layer.append(box.element);
      } else if (box.chart.w !== chart.w || box.chart.h !== chart.h) {
        box.drawing?.resize(chart.w, chart.h);
      }
      box.chart = chart;
    }
    place();
  }

  const reader = createSender({
    snapshot: () =>
      [...boxes.values()].map((box) => [box, readChartData(model, box.chart)] as const),
    post: (all) => {
      for (const [box, data] of all) draw(box, data);
    },
    onError: options.onError,
  });

  function update(): void {
    syncBoxes();
    if (boxes.size > 0) reader.changed();
  }

  let sheetShown = activeSheetId();
  const offChange = engine.onChange(update);
  const offView = engine.onView(() => {
    const sheetId = activeSheetId();
    if (sheetId === sheetShown) {
      place();
      return;
    }
    sheetShown = sheetId;
    commit();
    update();
  });
  window.addEventListener("resize", update);
  grid.addEventListener("keydown", onGridKey);
  for (const name of ["click", "dblclick", "contextmenu", "copy", "cut", "paste"]) {
    layer.addEventListener(name, (event) => {
      event.stopPropagation();
      if (name === "contextmenu") event.preventDefault();
    });
  }

  function freePlace(avoid: Bounds): Bounds {
    const { x, y } = panes();
    const size = {
      w: Math.max(MIN_CHART_WIDTH, Math.min(DRAFT_WIDTH, layer.clientWidth - x.start)),
      h: Math.max(MIN_CHART_HEIGHT, Math.min(DRAFT_HEIGHT, layer.clientHeight - y.start)),
    };
    const lastX = Math.max(0, layer.clientWidth - x.start - size.w);
    const lastY = Math.max(0, layer.clientHeight - y.start - size.h);
    const taken = chartsHere();
    for (const blocked of [[...taken, avoid], taken]) {
      for (let dy = 0; dy <= lastY; dy += PLACE_STEP) {
        for (let dx = 0; dx <= lastX; dx += PLACE_STEP) {
          const spot = { x: x.scrolled + dx, y: y.scrolled + dy, ...size };
          if (!blocked.some((other) => overlaps(spot, other))) return spot;
        }
      }
    }
    const shift = PLACE_STEP * (taken.length % 10);
    return { x: x.scrolled + shift, y: y.scrolled + shift, ...size };
  }

  hint.textContent = translate(language, "chart.keys");
  layer.append(hint);
  update();

  return {
    put(chart) {
      if (readOnly) return;
      commit();
      const all = engine.getCharts();
      const current = all.find(({ id }) => id === chart.id);
      if (JSON.stringify(current) === JSON.stringify(chart)) return;
      save(current ? all.map((one) => (one === current ? chart : one)) : [...all, chart]);
    },
    remove(id) {
      if (!readOnly) remove(id);
    },
    async toPng(id) {
      const chart = charts().find((one) => one.id === id);
      const data = chart ? readChartData(model, chart) : null;
      return chart && data ? chartPng(chart, data, language) : null;
    },
    suggest() {
      const { sheet, range } = model.getSelectedView();
      const [r1, c1, r2, c2] = range;
      const selected = {
        r1: Math.min(r1, r2),
        c1: Math.min(c1, c2),
        r2: Math.max(r1, r2),
        c2: Math.max(c1, c2),
      };
      const isOneCell = selected.r1 === selected.r2 && selected.c1 === selected.c2;
      const cells = isOneCell ? dataRegion(model, sheet, r1, c1) : selected;
      const sheetId = activeSheetId();
      const source = { ...cells, sheetId };
      const headers = detectHeaders(model, source);
      const rows = cells.r2 - cells.r1 + 1 - Number(headers.headerRow);
      const columns = cells.c2 - cells.c1 + 1 - Number(headers.headerColumn);
      const width = (at: number) => model.getColumnWidth(sheet, at);
      const height = (at: number) => model.getRowHeight(sheet, at);
      const x = sum(cells.c1 - 1, width);
      const y = sum(cells.r1 - 1, height);
      const covered = { x, y, w: sum(cells.c2, width) - x, h: sum(cells.r2, height) - y };
      return {
        id: newId(),
        sheetId,
        range: source,
        type: "line",
        title: "",
        ...freePlace(covered),
        ...headers,
        orientation: columns > rows ? "rows" : "columns",
        horizontal: false,
        stacked: false,
        thresholds: [],
      };
    },
    commit,
    setLanguage(next) {
      language = baseLanguage(next);
      hint.textContent = translate(language, "chart.keys");
      update();
    },
    destroy() {
      reader.stop();
      offChange();
      offView();
      window.removeEventListener("resize", update);
      grid.removeEventListener("keydown", onGridKey);
      for (const { drawing } of boxes.values()) drawing?.destroy();
      boxes.clear();
      layer.remove();
    },
  };
}
