export const AUTOSAVE_DELAY_MS = 600;
export const RETRY_FIRST_MS = 2000;
export const RETRY_LONGEST_MS = 60_000;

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
  let failures = 0;
  let queue: Promise<void> = Promise.resolve();

  function stopTimer(): void {
    if (!hasTimer) return;
    clearTimer(timer);
    timer = null;
    hasTimer = false;
  }

  function startTimer(ms: number): void {
    hasTimer = true;
    timer = setTimer(() => {
      timer = null;
      hasTimer = false;
      void enqueue();
    }, ms);
  }

  async function drain(): Promise<void> {
    while (pending !== null && !hasTimer) {
      const doc = pending.doc;
      pending = null;
      try {
        await options.save(doc);
        failures = 0;
      } catch (error) {
        if (pending === null) pending = { doc };
        if (!hasTimer) startTimer(Math.min(RETRY_FIRST_MS * 2 ** failures, RETRY_LONGEST_MS));
        failures += 1;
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
      startTimer(delayMs);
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
