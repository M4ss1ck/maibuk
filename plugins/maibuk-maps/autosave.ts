export const AUTOSAVE_DELAY_MS = 600;

export interface AutosaveOptions<Doc> {
  save(doc: Doc): Promise<void>;
  delayMs?: number;
  onError?: (error: unknown) => void;
  setTimer?: (callback: () => void, delayMs: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface Autosave<Doc> {
  schedule(doc: Doc): void;
  flush(): Promise<void>;
  readonly hasPending: boolean;
}

export function createAutosave<Doc>(options: AutosaveOptions<Doc>): Autosave<Doc> {
  const delayMs = options.delayMs ?? AUTOSAVE_DELAY_MS;
  const setTimer =
    options.setTimer ?? ((callback: () => void, ms: number) => setTimeout(callback, ms));
  const clearTimer =
    options.clearTimer ??
    ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let timer: unknown = null;
  let hasTimer = false;
  let pending: { doc: Doc } | null = null;
  let queue: Promise<void> = Promise.resolve();

  function stopTimer(): void {
    if (!hasTimer) return;
    clearTimer(timer);
    timer = null;
    hasTimer = false;
  }

  async function drain(): Promise<void> {
    while (pending !== null && !hasTimer) {
      const doc = pending.doc;
      pending = null;
      try {
        await options.save(doc);
      } catch (error) {
        if (pending === null) pending = { doc };
        options.onError?.(error);
        return;
      }
    }
  }

  function enqueue(): Promise<void> {
    queue = queue.then(drain).catch(() => {});
    return queue;
  }

  return {
    schedule(doc) {
      pending = { doc };
      stopTimer();
      hasTimer = true;
      timer = setTimer(() => {
        timer = null;
        hasTimer = false;
        void enqueue();
      }, delayMs);
    },

    flush() {
      stopTimer();
      return enqueue();
    },

    get hasPending() {
      return pending !== null;
    },
  };
}
