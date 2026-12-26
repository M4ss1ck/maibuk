export type ChangeEntity = "book" | "note" | "canvas" | "presentation";
export type ChangeOrigin = "local" | "remote";
export type ChangeKind = "content" | "metadata";

export interface Change {
  entity: ChangeEntity;
  id: string;
  origin: ChangeOrigin;
  kind: ChangeKind;
}

export type BulkReason = "restore" | "resetLibrary" | "databaseLoad";

export interface BulkSignal {
  scope: "all";
  reason: BulkReason;
}

export interface LibraryAvailability {
  available: boolean;
  reason: "tutorial";
}

export type ChangeFeedSignal = Change | BulkSignal | LibraryAvailability;

export interface ChangeFeedMeta {
  viewUpdated?: true;
}

export const STORE_VIEW: ChangeFeedMeta = Object.freeze({ viewUpdated: true });

export type ChangeListener = (
  signal: ChangeFeedSignal,
  meta?: ChangeFeedMeta
) => void | Promise<void>;

export function isEntityChange(signal: ChangeFeedSignal): signal is Change {
  return "entity" in signal;
}

export function isBulkSignal(signal: ChangeFeedSignal): signal is BulkSignal {
  return "scope" in signal;
}

export function isLibraryAvailability(signal: ChangeFeedSignal): signal is LibraryAvailability {
  return "available" in signal;
}

const listeners = new Set<ChangeListener>();

export async function emitChange(signal: ChangeFeedSignal, meta?: ChangeFeedMeta): Promise<void> {
  for (const listener of [...listeners]) {
    try {
      await listener(signal, meta);
    } catch (error) {
      console.error("[change-feed] subscriber failed:", error);
    }
  }
}

export function onChange(listener: ChangeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export type BeforeBulkReplaceHandler = (reason: BulkReason) => void | Promise<void>;

const beforeBulkReplaceHandlers = new Set<BeforeBulkReplaceHandler>();
const bulkReplaceCancelledHandlers = new Set<BeforeBulkReplaceHandler>();

export function onBeforeBulkReplace(handler: BeforeBulkReplaceHandler): () => void {
  beforeBulkReplaceHandlers.add(handler);
  return () => {
    beforeBulkReplaceHandlers.delete(handler);
  };
}

export function onBulkReplaceCancelled(handler: BeforeBulkReplaceHandler): () => void {
  bulkReplaceCancelledHandlers.add(handler);
  return () => {
    bulkReplaceCancelledHandlers.delete(handler);
  };
}

async function runBulkReplaceHandlers(
  handlers: Set<BeforeBulkReplaceHandler>,
  reason: BulkReason,
  label: string
): Promise<void> {
  for (const handler of [...handlers]) {
    try {
      await handler(reason);
    } catch (error) {
      console.error(`[change-feed] ${label} handler failed:`, error);
    }
  }
}

export async function prepareBulkReplace(reason: BulkReason): Promise<void> {
  await runBulkReplaceHandlers(beforeBulkReplaceHandlers, reason, "before-bulk-replace");
}

export async function cancelBulkReplace(reason: BulkReason): Promise<void> {
  await runBulkReplaceHandlers(bulkReplaceCancelledHandlers, reason, "bulk-replace-cancelled");
}

export function resetChangeFeedForTests(): void {
  listeners.clear();
  beforeBulkReplaceHandlers.clear();
  bulkReplaceCancelledHandlers.clear();
}
