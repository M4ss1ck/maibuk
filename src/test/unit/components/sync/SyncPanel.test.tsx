import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SyncPanel } from "@/components/sync/SyncPanel";
import { emitChange } from "@/features/sync/change-feed";
import { useSyncStore } from "@/features/sync/store";

const { isNoteOutOfSync, fetchRemoteNoteState } = vi.hoisted(() => ({
  isNoteOutOfSync: vi.fn(),
  fetchRemoteNoteState: vi.fn(),
}));

vi.mock("@/features/sync/sync-engine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/sync/sync-engine")>()),
  isNoteOutOfSync,
  fetchRemoteNoteState,
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: vi.fn(),
  },
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) =>
      values?.email ? `${key} ${values.email}` : key,
  }),
}));

describe("SyncPanel", () => {
  beforeEach(() => {
    useSyncStore.setState({
      userEmail: "writer@example.com",
      lastSyncedAt: null,
      syncError: null,
      syncStatus: "idle",
      pendingDeletions: [],
      syncLog: [],
    });
  });

  it("stays open when selecting a sync dropdown option", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<SyncPanel onClose={onClose} onSync={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /sync.scopeAll/ }));
    await user.click(screen.getByRole("option", { name: "sync.scopeNotes" }));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /sync.scopeNotes/ })).toBeInTheDocument();
  });

  it("logs out and closes the panel", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const logout = vi.fn();
    useSyncStore.setState({ logout });

    render(<SyncPanel onClose={onClose} onSync={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "sync.logout" }));

    expect(logout).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  describe("Sync this Note", () => {
    const seen = { remotes: [], deletions: [] };
    const button = () => screen.getByRole("button", { name: "sync.syncThisNote" });
    const renderPanel = (onSyncNote = vi.fn().mockResolvedValue(undefined)) => {
      render(
        <SyncPanel onClose={vi.fn()} onSync={vi.fn()} noteId="note-1" onSyncNote={onSyncNote} />
      );
      return onSyncNote;
    };

    beforeEach(() => {
      isNoteOutOfSync.mockReset().mockResolvedValue(false);
      fetchRemoteNoteState.mockReset().mockRejectedValue(new Error("offline"));
    });

    it("is absent when no Note is open", () => {
      render(<SyncPanel onClose={vi.fn()} onSync={vi.fn()} />);
      expect(screen.queryByRole("button", { name: "sync.syncThisNote" })).toBeNull();
    });

    it("runs from the keyboard on local edits, even offline, and keeps focus", async () => {
      const user = userEvent.setup();
      isNoteOutOfSync.mockResolvedValue(true);
      const onSyncNote = renderPanel();
      await waitFor(() => expect(button()).not.toHaveAttribute("aria-disabled"));

      await user.tab();
      expect(button()).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(onSyncNote).toHaveBeenCalledExactlyOnceWith("note-1");

      act(() => useSyncStore.setState({ syncStatus: "syncing" }));
      await user.keyboard("{Enter}");
      expect(onSyncNote).toHaveBeenCalledTimes(1);

      isNoteOutOfSync.mockResolvedValue(false);
      act(() => useSyncStore.setState({ syncStatus: "success" }));
      await waitFor(() => expect(button()).toHaveAttribute("aria-disabled", "true"));
      expect(button()).toHaveFocus();
    });

    it("does nothing while the Note is in sync", async () => {
      const user = userEvent.setup();
      const onSyncNote = renderPanel();
      await waitFor(() => expect(isNoteOutOfSync).toHaveBeenCalled());

      await user.tab();
      await user.keyboard("{Enter}");
      await user.click(button());

      expect(onSyncNote).not.toHaveBeenCalled();
    });

    it("turns on when the server has a change from another device", async () => {
      fetchRemoteNoteState.mockResolvedValue(seen);
      isNoteOutOfSync.mockImplementation(async (_id, remote) => remote === seen);
      renderPanel();

      await waitFor(() => expect(button()).not.toHaveAttribute("aria-disabled"));
    });

    it("turns on when a pending edit to this Note is saved", async () => {
      renderPanel();
      await waitFor(() => expect(isNoteOutOfSync).toHaveBeenCalled());
      expect(button()).toHaveAttribute("aria-disabled", "true");

      isNoteOutOfSync.mockResolvedValue(true);
      await act(() =>
        emitChange({ entity: "note", id: "note-1", origin: "local", kind: "content" })
      );

      await waitFor(() => expect(button()).not.toHaveAttribute("aria-disabled"));
    });
  });
});
