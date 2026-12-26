export const HISTORY_LIMIT = 100;

export interface History<T> {
  readonly current: T;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  commit(next: T): void;
  amend(next: T): void;
  rewrite(next: T, change: (entry: T) => T): void;
  undo(): void;
  redo(): void;
}

export function createHistory<T>(initial: T): History<T> {
  let current = initial;
  const past: T[] = [];
  const future: T[] = [];

  return {
    get current() {
      return current;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    commit(next) {
      if (next === current) return;
      past.push(current);
      if (past.length > HISTORY_LIMIT) past.shift();
      current = next;
      future.length = 0;
    },
    amend(next) {
      current = next;
      future.length = 0;
    },
    rewrite(next, change) {
      current = next;
      past.splice(0, past.length, ...past.map(change));
      future.splice(0, future.length, ...future.map(change));
    },
    undo() {
      if (past.length === 0) return;
      const previous = past.pop() as T;
      future.unshift(current);
      current = previous;
    },
    redo() {
      if (future.length === 0) return;
      const next = future.shift() as T;
      past.push(current);
      if (past.length > HISTORY_LIMIT) past.shift();
      current = next;
    },
  };
}
