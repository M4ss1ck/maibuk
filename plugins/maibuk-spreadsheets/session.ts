import type { PluginFrame } from "@/plugin-sdk";
import { createAutosave } from "./autosave";
import type { SheetChart } from "./charts";
import {
  type FrameCommand,
  type FrameFailure,
  type FrameInbound,
  readFrameOutbound,
  type SpreadsheetView,
} from "./frame-protocol";
import type { Spreadsheet, SpreadsheetContent, SpreadsheetStore } from "./spreadsheets";

export const FLUSH_TIMEOUT_MS = 2000;

export type SaveStatus = "saved" | "saving" | "failed";

export interface SessionState {
  title: string;
  save: SaveStatus;
  failure: FrameFailure | null;
  view: SpreadsheetView | null;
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
  let state: SessionState = { title: doc.title, save: "saved", failure: null, view: null };

  function update(patch: Partial<SessionState>): void {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  }

  const send = (message: FrameInbound) => port?.postMessage(message);

  const autosave = createAutosave<SpreadsheetContent>({
    async save(next) {
      try {
        await store.save(id, next);
      } catch (error) {
        const wasDeleted = error instanceof Error && error.message === "not-found";
        if (!wasDeleted) throw error;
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
      update({ view: { sheet, selection, canUndo, canRedo } });
    } else if (message.kind === "failed") {
      isLive = false;
      update({ failure: message.reason });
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

  return {
    id,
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
      const entry = await store.rename(id, title);
      update({ title: entry.title });
    },
    async save() {
      if (autosave.hasPending) update({ save: "saving" });
      await autosave.flush();
    },
    async leave() {
      await collect();
      await autosave.flush();
    },
  };
}
