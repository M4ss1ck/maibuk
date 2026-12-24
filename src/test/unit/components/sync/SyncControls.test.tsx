import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SyncControls } from "@/components/sync/SyncControls";
import { useSyncStore } from "@/features/sync/store";

const { t } = vi.hoisted(() => {
  const translations: Record<string, string> = {
    "sync.entityBook": "book",
    "sync.entityNote": "note",
    "sync.entityCanvas": "canvas",
    "sync.untitledItem": "Untitled {{entity}}",
    "sync.localLastModified": "Local last modified: {{date}}",
  };
  const t = (key: string, vars?: Record<string, unknown>) => {
    const template = translations[key] ?? key;
    if (!vars) return template;
    return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(vars[name] ?? ""));
  };
  return { t };
});

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: vi.fn(),
  },
  useTranslation: () => ({ t }),
}));

describe("SyncControls", () => {
  beforeEach(() => {
    useSyncStore.setState({
      syncStatus: "idle",
      syncError: null,
      pendingDeletions: [],
      syncLog: [],
    });
  });

  it("collapses the log without clearing entries", async () => {
    const user = userEvent.setup();
    useSyncStore.setState({
      syncLog: [
        {
          id: "log-1",
          timestamp: 100,
          level: "success",
          event: "pull",
          message: "Pulled note",
        },
      ],
    });

    render(<SyncControls onSync={vi.fn()} />);

    expect(screen.getByText("Pulled note")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /sync.logTitle/ }));

    expect(screen.queryByText("Pulled note")).not.toBeInTheDocument();
    expect(useSyncStore.getState().syncLog).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: /sync.logTitle/ }));

    expect(screen.getByText("Pulled note")).toBeInTheDocument();
  });

  it("keeps focus on Sync while syncing and ignores a second press", async () => {
    const user = userEvent.setup();
    const onSync = vi.fn(async () => {
      useSyncStore.setState({ syncStatus: "syncing" });
    });
    render(<SyncControls onSync={onSync} />);

    const sync = screen.getByRole("button", { name: "sync.syncAll" });
    act(() => sync.focus());
    await user.keyboard("{Enter}");

    expect(sync).toHaveAccessibleName("sync.syncing");
    expect(sync).toHaveAttribute("aria-disabled", "true");
    expect(sync).not.toHaveAttribute("disabled");
    expect(sync).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onSync).toHaveBeenCalledTimes(1);
  });

  it("marks each log level with its own icon", () => {
    useSyncStore.setState({
      syncLog: [
        {
          id: "log-error",
          timestamp: 100,
          level: "error",
          event: "error",
          message: "Push failed",
        },
        {
          id: "log-warning",
          timestamp: 200,
          level: "warning",
          event: "compare",
          message: "Partial result",
        },
        {
          id: "log-success",
          timestamp: 300,
          level: "success",
          event: "pull",
          message: "Pulled note",
        },
        {
          id: "log-info",
          timestamp: 400,
          level: "info",
          event: "scope",
          message: "Started sync",
        },
      ],
    });

    const { container } = render(<SyncControls onSync={vi.fn()} />);

    expect(container.querySelector(".lucide-circle-x")).toBeInTheDocument();
    expect(container.querySelector(".lucide-triangle-alert")).toBeInTheDocument();
    expect(container.querySelector(".lucide-circle-check")).toBeInTheDocument();
    expect(screen.getByText("Push failed").querySelector(".lucide-circle-x")).not.toBeNull();
    expect(
      screen.getByText("Partial result").querySelector(".lucide-triangle-alert")
    ).not.toBeNull();
    expect(screen.getByText("Pulled note").querySelector(".lucide-circle-check")).not.toBeNull();
    expect(screen.getByText("Started sync").querySelector("svg")).toBeNull();
  });

  it("clears the log only through the explicit clear action", async () => {
    const user = userEvent.setup();
    useSyncStore.setState({
      syncLog: [
        {
          id: "log-1",
          timestamp: 100,
          level: "info",
          event: "scope",
          message: "Started sync",
        },
      ],
    });

    render(<SyncControls onSync={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "sync.clearLog" }));

    expect(useSyncStore.getState().syncLog).toEqual([]);
    expect(screen.queryByText("Started sync")).not.toBeInTheDocument();
  });
});

describe("SyncControls deletion review", () => {
  const localItem = {
    id: "book:book-1",
    entityType: "book" as const,
    entityId: "book-1",
    title: "Deleted here",
    deletedAt: 100,
  };
  const remoteItem = {
    id: "note:note-1",
    entityType: "note" as const,
    entityId: "note-1",
    title: "Deleted elsewhere",
    deletedAt: 200,
    deletedRemotely: true,
  };

  beforeEach(() => {
    useSyncStore.setState({
      syncStatus: "idle",
      syncError: null,
      pendingDeletions: [],
      syncLog: [],
    });
  });

  it("labels deletions from another device as removing this device's copy", () => {
    useSyncStore.setState({ pendingDeletions: [remoteItem] });

    render(<SyncControls onSync={vi.fn()} />);

    expect(screen.getByText("sync.remoteDeletionsTitle")).toBeInTheDocument();
    expect(screen.queryByText("sync.pendingDeletionsTitle")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "sync.confirmLocalDeletions" })).toBeInTheDocument();
  });

  it("keeps local and remote deletions apart and confirms both by keyboard", async () => {
    const user = userEvent.setup();
    const onSync = vi.fn().mockResolvedValue(undefined);
    const confirmPendingDeletions = vi.fn().mockResolvedValue(undefined);
    useSyncStore.setState({ pendingDeletions: [localItem, remoteItem], confirmPendingDeletions });

    render(<SyncControls onSync={onSync} />);

    expect(screen.getByText("sync.pendingDeletionsTitle")).toBeInTheDocument();
    expect(screen.getByText("sync.remoteDeletionsTitle")).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "sync.confirmDeletions" });
    confirm.focus();
    await user.keyboard("{Enter}");

    expect(confirmPendingDeletions).toHaveBeenCalledWith(["book:book-1", "note:note-1"]);
    expect(onSync).toHaveBeenCalledWith({
      scope: "all",
      direction: "bidirectional",
      confirmedDeletionIds: ["book:book-1", "note:note-1"],
    });
  });

  it("names an untitled canvas and shows when it was last modified here", () => {
    useSyncStore.setState({
      pendingDeletions: [
        {
          id: "canvas:canvas-1",
          entityType: "canvas",
          entityId: "canvas-1",
          title: "",
          deletedAt: 300,
          deletedRemotely: true,
          localUpdatedAt: 1700000000,
        },
      ],
    });

    render(<SyncControls onSync={vi.fn()} />);

    expect(screen.getByText("Untitled canvas")).toBeInTheDocument();
    expect(screen.getByText(/Local last modified: /)).toBeInTheDocument();
  });
});
