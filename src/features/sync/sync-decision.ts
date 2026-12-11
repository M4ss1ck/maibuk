import type { SyncDirection } from "@/features/sync/types";

export interface SyncBase {
  localChecksum: string;
  remoteChecksum: string;
}

export type SyncDecision = "in-sync" | "unchanged" | "push" | "pull" | "conflict";

export interface SyncDecisionInput {
  localChecksum: string;
  remoteChecksum: string;
  base: SyncBase | null;
  direction: SyncDirection;
  localUpdatedAt: number;
  remoteUpdatedAt: number;
}

export function decideSyncAction({
  localChecksum,
  remoteChecksum,
  base,
  direction,
  localUpdatedAt,
  remoteUpdatedAt,
}: SyncDecisionInput): SyncDecision {
  if (localChecksum === remoteChecksum) return "in-sync";
  if (direction === "push") return "push";
  if (direction === "pull") return "pull";

  if (base) {
    const localChanged = localChecksum !== base.localChecksum;
    const remoteChanged = remoteChecksum !== base.remoteChecksum;
    if (localChanged && remoteChanged) return "conflict";
    if (localChanged) return "push";
    if (remoteChanged) return "pull";
    return "unchanged";
  }

  return localUpdatedAt > remoteUpdatedAt ? "push" : "conflict";
}
