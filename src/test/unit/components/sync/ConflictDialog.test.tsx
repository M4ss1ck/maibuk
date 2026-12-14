import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConflictDialog } from "@/components/sync/ConflictDialog";
import { runTopBackDismiss } from "@/lib/platform/backDismiss";

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: vi.fn() },
  useTranslation: () => ({ t: (key: string) => key }),
}));

const conflict = {
  entityType: "note" as const,
  entityId: "note-1",
  entityTitle: "My Note",
  bookId: "note-1",
  bookTitle: "My Note",
  localUpdatedAt: 1000,
  remoteUpdatedAt: 2000,
};

describe("ConflictDialog", () => {
  it("offers keep/use remote for an ordinary conflict", () => {
    render(<ConflictDialog conflict={conflict} onResolve={vi.fn()} />);

    expect(screen.getByText("sync.conflictDescription")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "sync.keepLocal" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "sync.useRemote" })).toBeInTheDocument();
  });

  it("offers restore or delete when the remote copy was deleted", async () => {
    const user = userEvent.setup();
    const onResolve = vi.fn();
    render(
      <ConflictDialog conflict={{ ...conflict, remoteDeleted: true }} onResolve={onResolve} />
    );

    expect(screen.getByText("sync.deletedConflictDescription")).toBeInTheDocument();
    expect(screen.getByText("sync.remoteDeletedAt")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "sync.useRemote" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "sync.keepAndRestore" }));
    expect(onResolve).toHaveBeenLastCalledWith("push");

    screen.getByRole("button", { name: "sync.deleteHere" }).focus();
    await user.keyboard("{Enter}");
    expect(onResolve).toHaveBeenLastCalledWith("pull");
  });

  it("does not cancel on Escape", async () => {
    const user = userEvent.setup();
    const onResolve = vi.fn();
    render(
      <ConflictDialog conflict={{ ...conflict, remoteDeleted: true }} onResolve={onResolve} />
    );

    await user.keyboard("{Escape}");

    expect(onResolve).not.toHaveBeenCalled();
  });

  it("does not cancel on a backdrop press", async () => {
    const user = userEvent.setup();
    const onResolve = vi.fn();
    render(<ConflictDialog conflict={conflict} onResolve={onResolve} />);

    const backdrop = document.querySelector(".bg-black\\/50") as HTMLElement;
    expect(backdrop).not.toBeNull();
    await user.click(backdrop);

    expect(onResolve).not.toHaveBeenCalled();
  });

  it("does not cancel on the hardware back gesture", () => {
    const onResolve = vi.fn();
    render(<ConflictDialog conflict={conflict} onResolve={onResolve} />);

    expect(runTopBackDismiss()).toBe(true);
    expect(onResolve).not.toHaveBeenCalled();
  });

  it("cancels only from the explicit Cancel sync button", async () => {
    const user = userEvent.setup();
    const onResolve = vi.fn();
    render(<ConflictDialog conflict={conflict} onResolve={onResolve} />);

    await user.click(screen.getByRole("button", { name: "sync.cancelSync" }));

    expect(onResolve).toHaveBeenCalledWith("cancel");
  });
});
