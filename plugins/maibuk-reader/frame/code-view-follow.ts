import type { CodeViewSource, CodeViewState } from "./types";

export interface CodeViewFollower {
  state(): CodeViewState | null;
  follow(token: unknown, load: () => Promise<CodeViewSource | null>, publish: () => void): void;
  reset(): void;
}

export function createCodeViewFollower(): CodeViewFollower {
  let current: CodeViewState | null = null;
  let tracked: unknown = null;
  let generation = 0;
  return {
    state: () => current,
    follow(token, load, publish) {
      if (token === tracked) return;
      tracked = token;
      const mine = ++generation;
      void Promise.resolve()
        .then(load)
        .then(
          (source) => {
            if (mine !== generation) return;
            current = source ? { kind: "source", source } : null;
            publish();
          },
          () => {
            if (mine !== generation) return;
            current = { kind: "unavailable" };
            publish();
          }
        );
    },
    reset() {
      generation += 1;
      tracked = null;
      current = null;
    },
  };
}
