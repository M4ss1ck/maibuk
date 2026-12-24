/** @jsxImportSource react */
import { IronCalc, type IronCalcHandle, Model, init } from "@ironcalc/workbook";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  type FrameCommand,
  type FrameFailure,
  type FrameOutbound,
  type LoadMessage,
  readFrameInbound,
  refusedLoadId,
} from "../frame-protocol";
import type { Decimal } from "../csv";
import { baseLanguage, translate } from "../i18n";
import { announcement, selectionText } from "./cell-text";
import { type ChartLayer, createChartLayer } from "./chart-layer";
import { type Engine, createEngine } from "./engine";
import { installGridAccess } from "./grid-access";
import { installGridKeys } from "./grid-keys";
import { createSender } from "./sender";
import { rangeTable, sheetCsv } from "./transfer";

const GRID = ".ic-workbook-container";
const UNDO_KEYS: Readonly<Record<FrameCommand, string>> = { undo: "z", redo: "y" };

export interface FrameOptions {
  port: MessagePort;
  wasm: BufferSource;
  mount: HTMLElement;
  live: HTMLElement;
}

function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function newModel(language: "en" | "es"): Model {
  try {
    return new Model("Spreadsheet", language, localTimeZone(), language);
  } catch {
    return new Model("Spreadsheet", language, "UTC", language);
  }
}

function isEditingText(): boolean {
  return document.hasFocus() && document.activeElement?.matches("input, textarea") === true;
}

export async function startFrame({ port, wasm, mount, live }: FrameOptions): Promise<void> {
  const post = (message: FrameOutbound) => port.postMessage(message);
  let close: (() => void) | null = null;
  let command: (name: FrameCommand) => void = () => {};
  let setLanguage: (language: string) => void = () => {};
  let sendPending: () => void = () => {};
  let commitEdit: () => void = () => {};
  let redraw: () => void = () => {};
  let charts: ChartLayer | null = null;
  let openId = "";
  let opened: Pick<Engine, "model" | "importSheet"> | null = null;

  function finish(): void {
    commitEdit();
    sendPending();
  }

  async function sendPng(chartId: string, requestId: string): Promise<void> {
    const id = openId;
    const bytes = (await charts?.toPng(chartId).catch(() => null)) ?? null;
    post({ kind: "chart-png", id, requestId, bytes });
  }

  function reset(): void {
    close?.();
    close = null;
    command = () => {};
    setLanguage = () => {};
    sendPending = () => {};
    commitEdit = () => {};
    redraw = () => {};
    charts = null;
    opened = null;
    live.textContent = "";
  }

  function open(message: LoadMessage): void {
    reset();
    const { id } = message;
    let engine: Engine;
    try {
      const language = baseLanguage(message.language) === "es" ? "es" : "en";
      const model =
        message.bytes === null ? newModel(language) : Model.fromBytes(message.bytes, language);
      engine = createEngine(model, message.charts);
    } catch {
      post({ kind: "failed", id, reason: "unreadable" });
      return;
    }
    show(engine, message);
  }

  function show({ model, ...engine }: Engine, message: LoadMessage): void {
    const { id, readOnly } = message;
    let language = message.language;
    let handle: IronCalcHandle | null = null;
    let layer: ChartLayer | null = null;

    function fail(reason: FrameFailure): void {
      reset();
      post({ kind: "failed", id, reason });
    }

    const sender = createSender({
      snapshot: engine.snapshot,
      post: ({ bytes, charts }) => post({ kind: "changed", id, bytes, charts: [...charts] }),
      onError: () => fail("engine"),
    });

    function describe(): void {
      live.textContent = announcement(model, translate(language, "grid.emptyCell"));
      const sheets = model.getWorksheetsProperties();
      const { name } = sheets[model.getSelectedSheet()];
      post({
        kind: "view",
        id,
        sheet: name,
        sheets: sheets.map((sheet) => ({ id: sheet.sheet_id, name: sheet.name })),
        selection: selectionText(model),
        canUndo: model.canUndo(),
        canRedo: model.canRedo(),
      });
    }

    const surface = document.createElement("div");
    mount.replaceChildren(surface);
    const root: Root = createRoot(surface, { onUncaughtError: () => fail("engine") });
    flushSync(() => {
      root.render(
        <IronCalc
          model={model}
          canEdit={!readOnly}
          ref={(next) => {
            handle = next;
          }}
        />
      );
    });
    const grid = surface.querySelector<HTMLElement>(GRID);
    if (grid === null) return;

    function applyLanguage(next: string): void {
      language = next;
      handle?.setLanguage(baseLanguage(next) === "es" ? "es-ES" : "en-US");
      document.documentElement.lang = baseLanguage(next);
      grid?.setAttribute("aria-label", translate(next, "editor.frameTitle"));
      grid?.setAttribute("aria-description", translate(next, "grid.keys"));
      describe();
      layer?.setLanguage(next);
      access.setLanguage(next);
    }

    const keys = installGridKeys(grid);
    const access = installGridAccess(grid, language);
    const offChange = engine.onChange(() => {
      sender.changed();
      describe();
    });
    const offView = engine.onView(describe);

    grid.setAttribute("role", "application");
    applyLanguage(language);
    layer = createChartLayer({
      grid,
      model,
      engine,
      keys,
      language,
      readOnly,
      onEdit: (chartId) => post({ kind: "chart-edit", id, chartId }),
      onError: () => fail("engine"),
    });
    charts = layer;
    openId = id;
    opened = { model, importSheet: engine.importSheet };

    setLanguage = applyLanguage;
    command = (name) => {
      if (isEditingText()) return;
      layer?.commit();
      grid.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: UNDO_KEYS[name],
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
    };
    sendPending = sender.flush;
    redraw = keys.redraw;
    commitEdit = () => {
      keys.commitEdit();
      layer?.commit();
    };
    close = () => {
      sender.stop();
      layer?.destroy();
      offChange();
      offView();
      keys.remove();
      access.remove();
      surface.remove();
      queueMicrotask(() => root.unmount());
    };
  }

  function importCsv(requestId: string, name: string, rows: string[][], decimal: Decimal): void {
    if (opened === null) return;
    finish();
    let imported = true;
    try {
      opened.importSheet(name, rows, decimal);
      redraw();
    } catch {
      imported = false;
    }
    post({ kind: "import-csv", id: openId, requestId, imported });
  }

  port.onmessage = (event: MessageEvent) => {
    const message = readFrameInbound(event.data);
    const refusedId = message === null ? refusedLoadId(event.data) : null;
    if (refusedId !== null) {
      reset();
      post({ kind: "failed", id: refusedId, reason: "unreadable" });
      return;
    }
    switch (message?.kind) {
      case "load":
        open(message);
        break;
      case "language":
        setLanguage(message.language);
        break;
      case "command":
        command(message.command);
        break;
      case "flush":
        finish();
        post({ kind: "flushed" });
        break;
      case "chart-put":
        commitEdit();
        charts?.put(message.chart);
        break;
      case "chart-remove":
        charts?.remove(message.chartId);
        break;
      case "chart-png":
        void sendPng(message.chartId, message.requestId);
        break;
      case "import-csv":
        importCsv(message.requestId, message.name, message.rows, message.decimal);
        break;
      case "export-csv": {
        if (opened === null) break;
        finish();
        const { model } = opened;
        const { name } = model.getWorksheetsProperties()[model.getSelectedSheet()];
        const { requestId } = message;
        post({ kind: "export-csv", id: openId, requestId, sheet: name, text: sheetCsv(model) });
        break;
      }
      case "read-range": {
        if (opened === null) break;
        finish();
        const { requestId } = message;
        post({ kind: "read-range", id: openId, requestId, table: rangeTable(opened.model) });
        break;
      }
      case "suggest-chart":
        commitEdit();
        if (charts !== null) {
          const { requestId } = message;
          post({ kind: "suggest-chart", id: openId, requestId, chart: charts.suggest() });
        }
    }
  };
  window.addEventListener("blur", () => sendPending());
  window.addEventListener("pagehide", finish);
  new MutationObserver(() => window.dispatchEvent(new Event("resize"))).observe(
    document.documentElement,
    { attributes: true, attributeFilter: ["style"] }
  );

  await init({ module_or_path: wasm });
  port.start();
  post({ kind: "ready" });
}
