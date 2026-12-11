export const ECHO_HISTORY_LIMIT = 200;

export interface PluginEchoTracker {
  sent(value: string): void;
  shouldApply(remote: string): boolean;
  reset(): void;
}

export function createEchoTracker(historyLimit = ECHO_HISTORY_LIMIT): PluginEchoTracker {
  let pending: string[] = [];
  let history: string[] = [];

  function remember(value: string): void {
    history.push(value);
    if (history.length > historyLimit) history = history.slice(history.length - historyLimit);
  }

  return {
    sent(value) {
      pending.push(value);
      remember(value);
    },
    shouldApply(remote) {
      const index = pending.lastIndexOf(remote);
      if (index !== -1) {
        pending = pending.slice(index + 1);
        if (pending.length === 0) history = [];
        return false;
      }
      if (pending.length > 0 && history.includes(remote)) return false;
      pending = [];
      history = [];
      return true;
    },
    reset() {
      pending = [];
      history = [];
    },
  };
}
