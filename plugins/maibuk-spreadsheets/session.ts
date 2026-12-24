import type { PluginFrame } from "@/plugin-sdk";
import { createAutosave } from "./autosave";
import { type Chart, isChart, newId, type SheetChart } from "./charts";
import type { Decimal } from "./csv";
import {
  type FrameCommand,
  type FrameFailure,
  type FrameInbound,
  readFrameOutbound,
  type SpreadsheetView,
  type TableResult,
} from "./frame-protocol";
import type { Spreadsheet, SpreadsheetContent, SpreadsheetStore } from "./spreadsheets";

export const FLUSH_TIMEOUT_MS = 2000;
export const REQUEST_TIMEOUT_MS = 5000;
export const IMPORT_TIMEOUT_MS = 60_000;
export const RANGE_CHOICE = "range";

export type SessionFailure = FrameFailure | "deleted";
export type SaveStatus = "saved" | "saving" | "failed";

export interface SessionState {
  title: string;
  save: SaveStatus;
  failure: SessionFailure | null;
  view: SpreadsheetView | null;
  chartForm: { chart: Chart; isNew: boolean } | null;
  insertForm: { choice: string } | null;
  chartFailed: boolean;
}

export interface SpreadsheetSession {
  readonly id: string;
  readonly hasPending: boolean;
  getState(): SessionState;
  subscribe(listener: () => void): () => void;
  attach(frame: PluginFrame): void;
  setLanguage(language: string): void;
  run(command: FrameCommand): void;
  rename(title: string): Promise<void>;
  save(): Promise<void>;
  leave(): Promise<void>;
  requestChart(): Promise<Chart>;
  chartPng(chartId: string): Promise<Uint8Array | null>;
  insertChart(): Promise<void>;
  putChart(chart: Chart): void;
  removeChart(chartId: string): void;
  closeChartForm(): void;
  charts(): SheetChart[];
  openInsertForm(choice: string): void;
  closeInsertForm(): void;
  exportCsv(): Promise<{ sheet: string; text: string }>;
  importCsv(name: string, rows: string[][], decimal: Decimal): Promise<boolean>;
  readRange(): Promise<TableResult>;
}

export interface SessionOptions {
  store: SpreadsheetStore;
  doc: Spreadsheet;
  language: string;
}

export function createSession({ store, doc, language }: SessionOptions): SpreadsheetSession {
  const { id } = doc;
  const listeners = new Set<() => void>();
  let content = { bytes: doc.bytes, charts: doc.charts as SheetChart[] };
  let port: MessagePort | null = null;
  let isLive = false;
  let onFlushed: (() => void) | null = null;
  const pending = new Map<string, { resolve(value: unknown): void; reject(error: Error): void }>();
  let isInserting = false;
  let state: SessionState = {
    title: doc.title,
    save: "saved",
    failure: null,
    view: null,
    chartForm: null,
    insertForm: null,
    chartFailed: false,
  };

  function update(patch: Partial<SessionState>): void {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  }

  const send = (message: FrameInbound) => port?.postMessage(message);

  function request<T>(
    message: (requestId: string) => FrameInbound,
    timeout = REQUEST_TIMEOUT_MS
  ): Promise<T> {
    if (!isLive) return Promise.reject(new Error("no-frame"));
    const requestId = newId();
    return new Promise<T>((resolve, reject) => {
      const settle = () => {
        clearTimeout(timer);
        pending.delete(requestId);
      };
      const timer = setTimeout(() => {
        settle();
        reject(new Error("timeout"));
      }, timeout);
      pending.set(requestId, {
        resolve: (value) => {
          settle();
          resolve(value as T);
        },
        reject: (error) => {
          settle();
          reject(error);
        },
      });
      send(message(requestId));
    });
  }

  function cancelRequests(): void {
    for (const waiting of [...pending.values()]) waiting.reject(new Error("frame-gone"));
  }

  function stop(failure: SessionFailure): void {
    isLive = false;
    cancelRequests();
    update({ failure, chartForm: null, insertForm: null });
  }

  const isNotFound = (error: unknown) => error instanceof Error && error.message === "not-found";

  const autosave = createAutosave<SpreadsheetContent>({
    async save(next) {
      try {
        await store.save(id, next);
      } catch (error) {
        if (!isNotFound(error)) throw error;
        stop("deleted");
        return;
      }
      if (!autosave.hasPending) update({ save: "saved" });
    },
    onError: () => update({ save: "failed" }),
  });

  function receive(data: unknown): void {
    const message = readFrameOutbound(data);
    if (message === null) return;
    if (message.kind === "flushed") {
      onFlushed?.();
      return;
    }
    if (message.kind === "ready") {
      isLive = true;
      send({ kind: "load", id, ...content, language, readOnly: false });
      return;
    }
    if (message.id !== id || state.failure !== null) return;
    if (message.kind === "changed") {
      content = { bytes: message.bytes, charts: message.charts };
      autosave.schedule({ bytes: message.bytes, charts: message.charts });
      update({ save: "saving" });
    } else if (message.kind === "view") {
      const { sheet, selection, canUndo, canRedo } = message;
      update({ view: { sheet, sheets: message.sheets, selection, canUndo, canRedo } });
    } else if (message.kind === "failed") {
      stop(message.reason);
    } else if (message.kind === "chart-edit") {
      const chart = content.charts.find((one) => one.id === message.chartId);
      if (isChart(chart)) update({ chartForm: { chart, isNew: false }, chartFailed: false });
    } else if (message.kind === "chart-png") {
      pending.get(message.requestId)?.resolve(message.bytes);
    } else if (message.kind === "suggest-chart") {
      pending.get(message.requestId)?.resolve(message.chart);
    } else if (message.kind === "export-csv") {
      pending.get(message.requestId)?.resolve({ sheet: message.sheet, text: message.text });
    } else if (message.kind === "import-csv") {
      pending.get(message.requestId)?.resolve(message.imported);
    } else if (message.kind === "read-range") {
      pending.get(message.requestId)?.resolve(message.table);
    }
  }

  function collect(): Promise<void> {
    if (!isLive) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        onFlushed = null;
        resolve();
      };
      const timer = setTimeout(done, FLUSH_TIMEOUT_MS);
      onFlushed = done;
      send({ kind: "flush" });
    });
  }

  const requestChart = () => request<Chart>((requestId) => ({ kind: "suggest-chart", requestId }));

  return {
    id,
    requestChart,
    chartPng: (chartId) =>
      request<Uint8Array | null>((requestId) => ({ kind: "chart-png", chartId, requestId })),
    async insertChart() {
      if (isInserting || state.chartForm !== null) return;
      isInserting = true;
      update({ chartFailed: false });
      try {
        const chart = await requestChart();
        update({ chartForm: { chart, isNew: true } });
      } catch (error) {
        const wasLeft = error instanceof Error && error.message === "frame-gone";
        if (!wasLeft) update({ chartFailed: true });
      } finally {
        isInserting = false;
      }
    },
    putChart(chart) {
      send({ kind: "chart-put", chart });
      update({ chartForm: null });
    },
    removeChart(chartId) {
      send({ kind: "chart-remove", chartId });
      update({ chartForm: null });
    },
    closeChartForm() {
      if (state.chartForm !== null) update({ chartForm: null });
    },
    charts: () => content.charts,
    openInsertForm(choice) {
      update({ insertForm: { choice }, chartForm: null });
    },
    closeInsertForm() {
      if (state.insertForm !== null) update({ insertForm: null });
    },
    exportCsv: () => request((requestId) => ({ kind: "export-csv", requestId })),
    importCsv: (name, rows, decimal) =>
      request(
        (requestId) => ({ kind: "import-csv", requestId, name, rows, decimal }),
        IMPORT_TIMEOUT_MS
      ),
    readRange: () => request((requestId) => ({ kind: "read-range", requestId })),
    get hasPending() {
      return autosave.hasPending;
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    attach(frame) {
      isLive = false;
      cancelRequests();
      if (state.chartForm !== null) update({ chartForm: null });
      port = frame.port;
      port.onmessage = (event) => receive(event.data);
      port.start();
    },
    setLanguage(next) {
      language = next;
      send({ kind: "language", language });
    },
    run: (command) => send({ kind: "command", command }),
    async rename(title) {
      try {
        const entry = await store.rename(id, title);
        update({ title: entry.title });
      } catch (error) {
        if (isNotFound(error)) stop("deleted");
        throw error;
      }
    },
    async save() {
      if (autosave.hasPending) update({ save: "saving" });
      await autosave.flush();
    },
    async leave() {
      cancelRequests();
      if (state.chartForm !== null) update({ chartForm: null });
      await collect();
      await autosave.flush();
    },
  };
}
