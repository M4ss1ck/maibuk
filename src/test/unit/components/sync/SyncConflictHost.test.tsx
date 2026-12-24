import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { Button, Dialog, DialogTrigger, Popover } from "react-aria-components";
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

    await screen.findByRole("alertdialog");

    trigger.unmount();

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "sync.keepLocal" }));

    await expect(pending).resolves.toBe("push");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("answers a conflict by keyboard over an open popover, then hands the popover back", async () => {
    const user = userEvent.setup();
    render(
      <>
        <SyncConflictHost />
        <DialogTrigger>
          <Button>Open panel</Button>
          <Popover>
            <Dialog aria-label="Panel">
              <button type="button">Start sync</button>
            </Dialog>
          </Popover>
        </DialogTrigger>
      </>
    );
    await user.tab();
    await user.keyboard("{Enter}");
    await user.tab();
    expect(screen.getByRole("button", { name: "Start sync" })).toHaveFocus();

    act(() => {
      pending = useConflictStore.getState().requestConflict(conflict);
    });

    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    expect(screen.queryByRole("dialog", { name: "Panel" })).not.toBeInTheDocument();

    const useRemote = screen.getByRole("button", { name: "sync.useRemote" });
    for (let i = 0; i < 5 && document.activeElement !== useRemote; i++) await user.tab();
    expect(useRemote).toHaveFocus();
    await user.keyboard("{Enter}");

    await expect(pending).resolves.toBe("pull");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Start sync" })).toHaveFocus());

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Start sync")).not.toBeInTheDocument());
  });
});
