import { createAsyncQueue, type AsyncQueue } from "@/lib/async-queue";

export type EditSessionStatus = "idle" | "saving" | "saved" | "error";

export interface EditSessionClock {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface EditSessionOptions<T> {
  initial: T;
  save: (content: T) => Promise<T>;
  onExternal?: (content: T) => void;
  beforeFlush?: () => void;
  queue?: AsyncQueue;
  clock?: EditSessionClock;
  equals?: (a: T, b: T) => boolean;
  saveDelayMs?: number;
  savedStatusMs?: number;
}

export interface EditSession<T> {
  update(content: T): void;
  externalContent(content: T): void;
  save(): Promise<void>;
  flush(): Promise<void>;
  dispose(): Promise<void>;
  getContent(): T;
  getStatus(): EditSessionStatus;
  hasUnsavedChanges(): boolean;
  isDisposed(): boolean;
  subscribe(listener: (status: EditSessionStatus) => void): () => void;
  subscribePending(listener: (pending: boolean) => void): () => void;
}

const SAVE_DELAY_MS = 1000;
const SAVED_STATUS_MS = 2000;

const systemClock: EditSessionClock = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const ignore = () => {};

export function createEditSession<T>(options: EditSessionOptions<T>): EditSession<T> {
  const clock = options.clock ?? systemClock;
  const queue = options.queue ?? createAsyncQueue();
  const equals = options.equals ?? Object.is;
  const saveDelayMs = options.saveDelayMs ?? SAVE_DELAY_MS;
  const savedStatusMs = options.savedStatusMs ?? SAVED_STATUS_MS;
  const listeners = new Set<(status: EditSessionStatus) => void>();
  const pendingListeners = new Set<(pending: boolean) => void>();
  let notifiedPending = false;

  let content = options.initial;
  let stored = options.initial;
  let edits = 0;
  let savedEdits = 0;
  let status: EditSessionStatus = "idle";
  let saveTimer: unknown = null;
  let statusTimer: unknown = null;
  let savesInFlight = 0;
  let pendingIncoming: { content: T } | null = null;
  let disposed = false;
  let disposal: Promise<void> | null = null;

  function setStatus(next: EditSessionStatus) {
    if (statusTimer !== null) {
      clock.clearTimeout(statusTimer);
      statusTimer = null;
    }
    if (next !== status) {
      status = next;
      for (const listener of listeners) listener(status);
    }
    if (next === "saved" && !disposed) {
      statusTimer = clock.setTimeout(() => {
        statusTimer = null;
        setStatus("idle");
      }, savedStatusMs);
    }
  }

  function hasPendingChanges() {
    return edits !== savedEdits;
  }

  function notifyPending() {
    const next = hasPendingChanges();
    if (next === notifiedPending) return;
    notifiedPending = next;
    for (const listener of pendingListeners) listener(next);
  }

  function cancelScheduledSave() {
    if (saveTimer !== null) {
      clock.clearTimeout(saveTimer);
      saveTimer = null;
    }
  }

  function runSave(): Promise<void> {
    savesInFlight += 1;
    const task = queue.enqueue(async () => {
      const editsAtStart = edits;
      const text = content;
      setStatus("saving");
      let result: T;
      try {
        result = await options.save(text);
      } catch (error) {
        setStatus("error");
        throw error;
      }
      stored = result;
      if (savedEdits < editsAtStart) savedEdits = editsAtStart;
      setStatus("saved");
      notifyPending();
    });
    const settle = () => {
      savesInFlight -= 1;
      decidePendingIncoming();
    };
    task.then(settle, settle);
    return task;
  }

  function decidePendingIncoming() {
    if (pendingIncoming === null) return;
    if (equals(pendingIncoming.content, stored)) {
      pendingIncoming = null;
      return;
    }
    if (savesInFlight > 0) return;
    const incoming = pendingIncoming.content;
    pendingIncoming = null;
    adoptIfOutside(incoming);
  }

  function adoptIfOutside(incoming: T) {
    if (disposed || equals(incoming, stored)) return;
    options.beforeFlush?.();
    stored = incoming;
    if (equals(incoming, content) || edits !== savedEdits) {
      return;
    }
    cancelScheduledSave();
    content = incoming;
    savedEdits = edits;
    notifyPending();
    options.onExternal?.(incoming);
  }

  async function flush(): Promise<void> {
    options.beforeFlush?.();
    cancelScheduledSave();
    if (savesInFlight > 0) {
      await queue.enqueue(async () => {});
    }
    if (edits !== savedEdits) await runSave();
  }

  return {
    update(next) {
      content = next;
      edits += 1;
      notifyPending();
      if (disposed) {
        void runSave().catch(ignore);
        return;
      }
      cancelScheduledSave();
      saveTimer = clock.setTimeout(() => {
        saveTimer = null;
        void runSave().catch(ignore);
      }, saveDelayMs);
    },

    externalContent(incoming) {
      if (disposed) return;
      if (savesInFlight > 0) {
        pendingIncoming = equals(incoming, stored) ? null : { content: incoming };
        return;
      }
      adoptIfOutside(incoming);
    },

    save() {
      options.beforeFlush?.();
      cancelScheduledSave();
      return runSave();
    },

    flush,

    dispose() {
      if (disposal) return disposal;
      disposed = true;
      pendingIncoming = null;
      if (statusTimer !== null) {
        clock.clearTimeout(statusTimer);
        statusTimer = null;
      }
      disposal = flush();
      return disposal;
    },

    getContent: () => content,
    getStatus: () => status,
    hasUnsavedChanges: hasPendingChanges,
    isDisposed: () => disposed,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    subscribePending(listener) {
      pendingListeners.add(listener);
      return () => {
        pendingListeners.delete(listener);
      };
    },
  };
}
