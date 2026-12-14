import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncConflict } from "@/features/sync/types";

const { syncStore } = vi.hoisted(() => {
  const state: { syncStatus: string } = { syncStatus: "idle" };
  const useSyncStore = Object.assign(() => state, {
    getState: () => state,
    setState: (partial: Partial<{ syncStatus: string }>) => Object.assign(state, partial),
  });
  return { syncStore: useSyncStore };
});

vi.mock("@/features/sync/store", () => ({ useSyncStore: syncStore }));

import { useConflictStore } from "@/features/sync/conflict-store";

const conflict: SyncConflict = {
  entityType: "note",
  entityId: "note-1",
  entityTitle: "My Note",
  bookId: "note-1",
  bookTitle: "My Note",
  localUpdatedAt: 1000,
  remoteUpdatedAt: 2000,
};

describe("conflict store", () => {
  beforeEach(() => {
    syncStore.getState().syncStatus = "idle";
    useConflictStore.setState({ activeConflict: null, resolver: null });
  });

  it("holds the conflict and marks the sync as awaiting confirmation", () => {
    void useConflictStore.getState().requestConflict(conflict);

    expect(useConflictStore.getState().activeConflict).toEqual(conflict);
    expect(syncStore.getState().syncStatus).toBe("awaiting-confirmation");
  });

  it("settles the promise with 'pull' and marks the sync as syncing", async () => {
    const pending = useConflictStore.getState().requestConflict(conflict);

    useConflictStore.getState().resolveConflict("pull");

    expect(syncStore.getState().syncStatus).toBe("syncing");
    expect(useConflictStore.getState().activeConflict).toBeNull();
    await expect(pending).resolves.toBe("pull");
  });

  it("settles the promise with 'push' and marks the sync as syncing", async () => {
    const pending = useConflictStore.getState().requestConflict(conflict);

    useConflictStore.getState().resolveConflict("push");

    expect(syncStore.getState().syncStatus).toBe("syncing");
    await expect(pending).resolves.toBe("push");
  });

  it("settles the promise with 'cancel' without marking the sync as syncing", async () => {
    const pending = useConflictStore.getState().requestConflict(conflict);

    useConflictStore.getState().resolveConflict("cancel");

    expect(syncStore.getState().syncStatus).toBe("awaiting-confirmation");
    expect(useConflictStore.getState().activeConflict).toBeNull();
    await expect(pending).resolves.toBe("cancel");
  });
});
