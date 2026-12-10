import { useModalStore } from "@/components/ui/modal-store";
import { isTutorialStatusActive, useTutorialStore } from "@/features/tutorial/store";
import { getCommand, type CommandId } from "@/lib/shortcut-registry";

export type CommandRunSource = "voice" | "palette";
export type CommandRunOutcome =
  | "ran"
  | "unavailable"
  | "refused-dialog"
  | "refused-dialog-close"
  | "refused-tutorial";

export interface RunnableBinding {
  id: CommandId;
  enabled?: boolean;
  onTrigger: (event?: KeyboardEvent) => void;
}

const sources: Array<() => readonly RunnableBinding[]> = [];
const bindingListeners = new Set<() => void>();

export function notifyCommandBindingsChanged(): void {
  for (const listener of [...bindingListeners]) listener();
}

export function registerCommandSource(getBindings: () => readonly RunnableBinding[]): () => void {
  sources.push(getBindings);
  notifyCommandBindingsChanged();
  return () => {
    const index = sources.indexOf(getBindings);
    if (index >= 0) {
      sources.splice(index, 1);
      notifyCommandBindingsChanged();
    }
  };
}

function subscribeCommandBindings(listener: () => void): () => void {
  bindingListeners.add(listener);
  return () => {
    bindingListeners.delete(listener);
  };
}

export function waitForCommandAvailable(id: CommandId): Promise<void> {
  if (commandState(id) !== "hidden") return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = subscribeCommandBindings(() => {
      if (commandState(id) === "hidden") return;
      unsubscribe();
      resolve();
    });
  });
}

export function waitForCommandBindingOrSettle(id: CommandId): Promise<void> {
  if (commandState(id) !== "hidden") return Promise.resolve();
  return new Promise((resolve) => {
    let settleQueued = false;
    const unsubscribe = subscribeCommandBindings(() => {
      if (commandState(id) !== "hidden") {
        unsubscribe();
        resolve();
        return;
      }
      if (settleQueued) return;
      settleQueued = true;
      queueMicrotask(() => {
        unsubscribe();
        resolve();
      });
    });
  });
}

export function isTutorialRunnable(id: CommandId): boolean {
  return id === "tutorial.skip" || id.startsWith("focus.");
}

function findBinding(id: CommandId): RunnableBinding | undefined {
  for (let i = sources.length - 1; i >= 0; i--) {
    const binding = sources[i]().find(
      (candidate) => candidate.id === id && candidate.enabled !== false
    );
    if (binding) return binding;
  }
  return undefined;
}

export type CommandState = "runnable" | "disabled" | "hidden";
export function commandState(id: CommandId): CommandState {
  let seenDisabled = false;
  for (const getBindings of sources) {
    for (const binding of getBindings()) {
      if (binding.id !== id) continue;
      if (binding.enabled !== false) return "runnable";
      seenDisabled = true;
    }
  }
  return seenDisabled ? "disabled" : "hidden";
}
export function commandStates(): Map<CommandId, Exclude<CommandState, "hidden">> {
  const states = new Map<CommandId, Exclude<CommandState, "hidden">>();
  for (const getBindings of sources) {
    for (const binding of getBindings()) {
      if (states.get(binding.id) === "runnable") continue;
      states.set(binding.id, binding.enabled !== false ? "runnable" : "disabled");
    }
  }
  return states;
}

export async function runCommand(
  id: CommandId,
  _options: { source: CommandRunSource }
): Promise<CommandRunOutcome> {
  void _options;
  if (isTutorialStatusActive(useTutorialStore.getState().status) && !isTutorialRunnable(id)) {
    return "refused-tutorial";
  }
  if (!findBinding(id)) return "unavailable";
  if (useModalStore.getState().modalIds.length > 0) {
    if (id.startsWith("focus.")) {
      findBinding(id)?.onTrigger();
      return "ran";
    }
    const command = getCommand(id);
    const isGlobal = command.contexts.includes("global");
    if (isGlobal && !command.navigates) {
      findBinding(id)?.onTrigger();
      return "ran";
    }
    if (isGlobal && command.navigates) {
      for (;;) {
        const { modalIds, closers } = useModalStore.getState();
        if (modalIds.length === 0) break;
        const topmost = modalIds[modalIds.length - 1];
        const close = closers[topmost];
        if (!close) return "refused-dialog-close";
        close();
        let closed = !useModalStore.getState().modalIds.includes(topmost);
        for (let attempt = 0; !closed && attempt < 10; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          closed = !useModalStore.getState().modalIds.includes(topmost);
        }
        if (!closed) return "refused-dialog-close";
      }
      const binding = findBinding(id);
      if (!binding) return "unavailable";
      binding.onTrigger();
      return "ran";
    }
    return "refused-dialog";
  }
  findBinding(id)?.onTrigger();
  return "ran";
}
