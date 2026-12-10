import {
  MUTATION_TYPE_INSERT_CHILD,
  MUTATION_TYPE_REMOVE_CHILD,
  type RemoteMutationRecord,
  type RemoteNodeSerialization,
} from "@remote-dom/core";
import { PLUGIN_UI_NODE_LIMIT } from "@/plugin-sdk/ui-node-limit";

let enabled = false;
let active: MountBudget | null = null;
let onLimit: (() => void) | null = null;

export class MountBudget {
  #live = 0;
  #reported = false;
  #disposed = false;

  get live(): number {
    return this.#live;
  }

  add(): void {
    if (this.#disposed) return;
    this.#live += 1;
    if (this.#live > PLUGIN_UI_NODE_LIMIT && !this.#reported) {
      this.#reported = true;
      onLimit?.();
    }
  }

  release(count: number): void {
    this.#live = Math.max(0, this.#live - count);
  }

  dispose(): void {
    this.#disposed = true;
    this.#live = 0;
  }
}

export function createMountBudget(): MountBudget {
  return new MountBudget();
}

export function enableRemoteElementCount(): void {
  enabled = true;
}

export function disableRemoteElementCount(): void {
  enabled = false;
}

export function setRemoteElementLimitHandler(handler: (() => void) | null): void {
  onLimit = handler;
}

export function renderingWithin<T>(budget: MountBudget, render: () => T): T {
  const previous = active;
  active = budget;
  try {
    return render();
  } finally {
    active = previous;
  }
}

export function countRemoteNode(): void {
  if (!enabled || active === null) return;
  active.add();
}

export interface RemovalWatch {
  observe(records: readonly RemoteMutationRecord[]): void;
}

export function createRemovalWatch(budget: MountBudget): RemovalWatch {
  const children = new Map<string, string[]>();

  function index(serialization: RemoteNodeSerialization): void {
    const ids: string[] = [];
    children.set(serialization.id, ids);
    if ("children" in serialization && Array.isArray(serialization.children)) {
      for (const child of serialization.children) {
        ids.push(child.id);
        index(child);
      }
    }
  }

  function forget(id: string): number {
    let count = 1;
    for (const child of children.get(id) ?? []) count += forget(child);
    children.delete(id);
    return count;
  }

  return {
    observe(records) {
      for (const record of records) {
        if (record[0] === MUTATION_TYPE_INSERT_CHILD) {
          const parentId = record[1];
          const serialization = record[2];
          const at = record[3];
          const siblings = children.get(parentId) ?? [];
          children.set(parentId, siblings);
          index(serialization);
          const position = Math.max(0, Math.min(at ?? siblings.length, siblings.length));
          siblings.splice(position, 0, serialization.id);
        } else if (record[0] === MUTATION_TYPE_REMOVE_CHILD) {
          const siblings = children.get(record[1]);
          const childId = siblings?.[record[2]];
          if (siblings !== undefined && childId !== undefined) {
            siblings.splice(record[2], 1);
            budget.release(forget(childId));
          }
        }
      }
    },
  };
}
