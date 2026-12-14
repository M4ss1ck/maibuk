import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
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

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: vi.fn() },
  useTranslation: () => ({ t: (key: string) => key }),
}));

import { SyncConflictHost } from "@/components/sync/SyncConflictHost";
import { useSyncFlow } from "@/features/sync/useSyncFlow";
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

let pending: Promise<"push" | "pull" | "cancel" | "skip"> | null = null;

function ConflictTrigger() {
  const { onConflict } = useSyncFlow();
  useEffect(() => {
    pending = onConflict(conflict);
  }, [onConflict]);
  return <div data-testid="trigger" />;
}

describe("SyncConflictHost", () => {
  beforeEach(() => {
    syncStore.getState().syncStatus = "idle";
    useConflictStore.setState({ activeConflict: null, resolver: null });
    pending = null;
  });

  it("renders nothing while no conflict is active", () => {
    render(<SyncConflictHost />);

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps the conflict dialog alive after the screen that started it unmounts", async () => {
    const user = userEvent.setup();
    render(<SyncConflictHost />);
    const trigger = render(<ConflictTrigger />);

    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();

    trigger.unmount();

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "sync.keepLocal" }));

    await expect(pending).resolves.toBe("push");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
