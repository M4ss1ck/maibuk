import { type Area, Model } from "@ironcalc/wasm";
import { remapChart, type SheetChart } from "../charts";
import { type Decimal, convertNumber, numberFormat } from "../csv";
import { usedRange } from "./chart-data";
import {
  LAST_COLUMN,
  LAST_ROW,
  type AxisEdit,
  type CellRange,
  formatTarget,
  parseTarget,
  remapRange,
  sameRange,
} from "./refs";
import { labelAt } from "./series";

export type Charts = readonly SheetChart[];

export interface Engine {
  readonly model: Model;
  getCharts(): Charts;
  setCharts(next: Charts): void;
  onChange(listener: () => void): () => void;
  onView(listener: () => void): () => void;
  snapshot(): { bytes: Uint8Array; charts: Charts };
  importSheet(name: string, rows: readonly (readonly string[])[], decimal: Decimal): void;
}

interface HistoryItem {
  before: Model;
  after: Model;
  chartsBefore: Charts;
  chartsAfter: Charts;
  isEngineStep: boolean;
  forkBytes: number;
}

type AnyMethod = (...args: unknown[]) => unknown;
type Sheet = { id: number; name: string };

const IDLE_QUEUE_BYTES = 1;
const TEXT_CELL = 2;
const DELETED_TARGET = "#REF!";
const MAX_FORKS = 50;
const MAX_FORK_BYTES = 8_000_000;
const SHEET_NAME_LENGTH = 31;
const FALLBACK_SHEET_NAME = "CSV";
const KEPT_AS_TEXT = /^(?:[=']|[+-]?0\d|\d{16,}$)/;
const NOT_WRAPPED = /^(?:constructor|free|__.*)$/;
const READS = /^(?:evaluate|(?:get|can|is|to|copy|flush|cycle|resolve)[A-Z].*)$/;

function createListeners() {
  const listeners = new Set<() => void>();
  return {
    add(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    notify() {
      for (const listener of [...listeners]) listener();
    },
  };
}

function freeSheetName(wanted: string, taken: readonly string[]): string {
  const clean = wanted
    .replace(/[[\]:\\/?*]+/g, " ")
    .slice(0, SHEET_NAME_LENGTH)
    .replace(/^[\s']+|[\s']+$/g, "");
  const base = clean || FALLBACK_SHEET_NAME;
  const used = new Set(taken.map((name) => name.toLowerCase()));
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n += 1) {
    const suffix = ` (${n})`;
    name = `${base.slice(0, SHEET_NAME_LENGTH - suffix.length)}${suffix}`;
  }
  return name;
}

function copyView(from: Model, to: Model) {
  const active = Math.min(from.getSelectedSheet(), from.getWorksheetsProperties().length - 1);
  from.getWorksheetsProperties().forEach((_, sheet) => {
    from.setSelectedSheet(sheet);
    to.setSelectedSheet(sheet);
    const view = from.getSelectedView();
    to.setSelectedCell(view.row, view.column);
    to.setSelectedRange(...view.range);
    to.setTopLeftVisibleCell(view.top_row, view.left_column);
  });
  from.setSelectedSheet(active);
  to.setSelectedSheet(active);
}

export function createEngine(
  model: Model,
  initialCharts: Charts = [],
  { maxForkBytes = MAX_FORK_BYTES }: { maxForkBytes?: number } = {}
): Engine {
  const changes = createListeners();
  const views = createListeners();
  const past: HistoryItem[] = [];
  let future: HistoryItem[] = [];
  let charts = initialCharts;
  let paused = false;
  let windowWidth: number | null = null;
  let windowHeight: number | null = null;

  const prototype = Object.getPrototypeOf(model) as Record<string, AnyMethod>;
  const front = model as unknown as Record<string, AnyMethod>;

  function direct(target: Model): Model {
    return new Proxy(target, {
      get: (_, name: string) => prototype[name].bind(target),
    });
  }

  let current = model;
  let live = direct(model);

  function switchTo(next: Model) {
    const language = live.getLanguage();
    current = next;
    live = direct(next);
    live.setLanguage(language);
    if (windowWidth !== null) live.setWindowWidth(windowWidth);
    if (windowHeight !== null) live.setWindowHeight(windowHeight);
    if (paused) live.pauseEvaluation();
    else live.resumeEvaluation();
  }

  const viewKey = () => JSON.stringify(live.getSelectedView());
  let view = viewKey();

  function notify(changed: boolean) {
    const nextView = viewKey();
    const viewChanged = nextView !== view;
    view = nextView;
    if (changed) changes.notify();
    if (viewChanged) views.notify();
  }

  const takeEdits = () => live.flushSendQueue().length > IDLE_QUEUE_BYTES;

  function dropOldForks() {
    const forks = past.filter((item) => item.before !== item.after);
    let bytes = forks.reduce((total, item) => total + item.forkBytes, 0);
    while (forks.length > MAX_FORKS || (forks.length > 1 && bytes > maxForkBytes)) {
      const oldest = forks.shift();
      if (!oldest) return;
      bytes -= oldest.forkBytes;
      past.splice(0, past.indexOf(oldest) + 1);
      oldest.before.free();
    }
  }

  function record(item: Omit<HistoryItem, "after" | "chartsAfter">) {
    past.push({ ...item, after: current, chartsAfter: charts });
    for (const { before, after } of future) if (before !== after) after.free();
    future = [];
    dropOldForks();
    notify(true);
  }

  function editInPlace(call: () => unknown): unknown {
    try {
      return call();
    } finally {
      if (takeEdits()) {
        record({ before: current, chartsBefore: charts, isEngineStep: true, forkBytes: 0 });
      } else {
        notify(false);
      }
    }
  }

  function editOnFork(call: () => void, follow?: () => void) {
    const before = current;
    const chartsBefore = charts;
    const bytes = live.toBytes();
    const fork = Model.fromBytes(bytes, live.getLanguage());
    copyView(live, fork);
    if (!paused) fork.evaluate();
    fork.flushSendQueue();
    switchTo(fork);
    let applied = false;
    try {
      live.pauseEvaluation();
      call();
      if (takeEdits()) {
        follow?.();
        applied = true;
      }
    } finally {
      if (!applied) {
        switchTo(before);
        charts = chartsBefore;
        fork.free();
      }
    }
    if (!applied) return;
    if (!paused) {
      live.resumeEvaluation();
      live.evaluate();
    }
    live.flushSendQueue();
    record({ before, chartsBefore, isEngineStep: false, forkBytes: bytes.length });
  }

  function restore(target: Model, nextCharts: Charts, replayStep: (() => void) | null) {
    if (target !== current) switchTo(target);
    replayStep?.();
    live.flushSendQueue();
    charts = nextCharts;
    notify(true);
  }

  function sheetAt(index: number): Sheet | undefined {
    const sheet = live.getWorksheetsProperties()[index];
    return sheet && { id: sheet.sheet_id, name: sheet.name };
  }

  function retarget(sheet: Sheet, remap: (range: CellRange) => CellRange | null) {
    charts = charts.map((chart) => remapChart(chart, sheet.id, remap));
    for (const { name, scope = null, formula } of live.getDefinedNameList()) {
      const target = parseTarget(formula);
      if (target?.sheet.toLowerCase() !== sheet.name.toLowerCase()) continue;
      const range = remap(target.range);
      if (range && sameRange(range, target.range)) continue;
      const next = range ? formatTarget(sheet.name, range) : DELETED_TARGET;
      live.updateDefinedName(name, scope, name, scope, next);
    }
  }

  function editAxis(sheetIndex: number, change: AxisEdit, call: () => void) {
    editOnFork(call, () => {
      const sheet = sheetAt(sheetIndex);
      if (sheet) retarget(sheet, (range) => remapRange(range, change));
    });
  }

  function continueLabels(area: Area, axis: "row" | "column", to: number) {
    const { sheet } = area;
    const from = area[axis];
    const direction = Math.sign(to - from);
    const lanes = axis === "row" ? area.width : area.height;
    for (let lane = 0; lane < lanes; lane += 1) {
      const row = axis === "row" ? from : area.row + lane;
      const column = axis === "row" ? area.column + lane : from;
      if (live.getCellType(sheet, row, column) !== TEXT_CELL) continue;
      const source = live.getCellContent(sheet, row, column);
      for (let offset = direction; from + offset !== to + direction; offset += direction) {
        const label = labelAt(source, offset);
        if (label === null) break;
        const [r, c] = axis === "row" ? [row + offset, column] : [row, column + offset];
        live.setUserInput(sheet, r, c, label);
      }
    }
  }

  for (const name of Object.getOwnPropertyNames(prototype)) {
    if (NOT_WRAPPED.test(name)) continue;
    const call = (args: unknown[]) => prototype[name].apply(current, args);
    front[name] = READS.test(name)
      ? (...args) => call(args)
      : (...args) => editInPlace(() => call(args));
  }

  for (const axis of ["row", "column"] as const) {
    const plural = axis === "row" ? "Rows" : "Columns";
    for (const kind of ["insert", "delete"] as const) {
      const name = `${kind}${plural}` as const;
      model[name] = (sheet: number, at: number, count: number) =>
        editAxis(sheet, { axis, kind, at, count }, () => live[name](sheet, at, count));
    }
    const move = `move${plural}` as const;
    model[move] = (sheet: number, at: number, count: number, delta: number) =>
      editAxis(sheet, { axis, kind: "move", at, count, delta }, () =>
        live[move](sheet, at, count, delta)
      );
    const fill = `autoFill${plural}` as const;
    model[fill] = (area: Area, to: number) =>
      editOnFork(
        () => live[fill](area, to),
        () => {
          const isSingle = (axis === "row" ? area.height : area.width) === 1;
          if (isSingle) continueLabels(area, axis, to);
        }
      );
  }

  model.pasteFromClipboard = (...args) => editOnFork(() => live.pasteFromClipboard(...args));
  model.pasteCsvText = (...args) => editOnFork(() => live.pasteCsvText(...args));
  model.deleteSheet = (index) => {
    const sheet = sheetAt(index);
    editOnFork(
      () => {
        for (const { name, scope } of live.getDefinedNameList()) {
          if (scope === index) live.deleteDefinedName(name, scope);
        }
        live.deleteSheet(index);
        const last = live.getWorksheetsProperties().length - 1;
        if (live.getSelectedSheet() > last) live.setSelectedSheet(last);
      },
      () => {
        if (!sheet) return;
        charts = charts.filter((chart) => chart.sheetId !== sheet.id);
        retarget(sheet, () => null);
      }
    );
  };

  function lastUsedCell(sheet: number): [row: number, column: number] {
    const { row, column } = live.getSelectedView();
    const start = { r1: 1, c1: 1, r2: LAST_ROW, c2: LAST_COLUMN };
    const used = usedRange(live, sheet, start);
    return used ? [used.r2, used.c2] : [row, column];
  }

  model.onNavigateToEdgeInDirection = (direction) => {
    if (direction !== "Home" && direction !== "End") {
      live.onNavigateToEdgeInDirection(direction);
    } else {
      const [row, column] = direction === "Home" ? [1, 1] : lastUsedCell(live.getSelectedSheet());
      live.setSelectedCell(row, column);
      if (direction === "Home") live.setTopLeftVisibleCell(1, 1);
    }
    notify(false);
  };

  model.canUndo = () => past.length > 0;
  model.canRedo = () => future.length > 0;
  model.undo = () => {
    const item = past.pop();
    if (!item) return;
    future.push(item);
    restore(item.before, item.chartsBefore, item.isEngineStep ? () => live.undo() : null);
  };
  model.redo = () => {
    const item = future.pop();
    if (!item) return;
    past.push(item);
    restore(item.after, item.chartsAfter, item.isEngineStep ? () => live.redo() : null);
  };
  model.pauseEvaluation = () => {
    paused = true;
    live.pauseEvaluation();
  };
  model.resumeEvaluation = () => {
    paused = false;
    live.resumeEvaluation();
    live.evaluate();
  };
  model.setWindowWidth = (width) => {
    windowWidth = width;
    live.setWindowWidth(width);
  };
  model.setWindowHeight = (height) => {
    windowHeight = height;
    live.setWindowHeight(height);
  };

  live.flushSendQueue();

  function importSheet(wanted: string, rows: readonly (readonly string[])[], decimal: Decimal) {
    const numbers = numberFormat(live.getLocale());
    editOnFork(() => {
      const taken = live.getWorksheetsProperties().map((sheet) => sheet.name);
      live.newSheet();
      const sheet = taken.length;
      live.renameSheet(sheet, freeSheetName(wanted, taken));
      live.setSelectedSheet(sheet);
      rows.forEach((values, row) => {
        values.forEach((value, column) => {
          if (value === "") return;
          const input = KEPT_AS_TEXT.test(value) ? null : convertNumber(value, decimal, numbers);
          live.setUserInput(sheet, row + 1, column + 1, input ?? `'${value}`);
          if (input !== null && live.getCellContent(sheet, row + 1, column + 1).startsWith("=")) {
            live.setUserInput(sheet, row + 1, column + 1, `'${value}`);
          }
        });
      });
    });
  }

  return {
    model,
    importSheet,
    getCharts: () => charts,
    setCharts: (next) => {
      if (next === charts) return;
      const chartsBefore = charts;
      charts = next;
      record({ before: current, chartsBefore, isEngineStep: false, forkBytes: 0 });
    },
    onChange: changes.add,
    onView: views.add,
    snapshot: () => ({ bytes: live.toBytes(), charts }),
  };
}
