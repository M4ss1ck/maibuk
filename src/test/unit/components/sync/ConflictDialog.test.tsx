import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConflictDialog } from "@/components/sync/ConflictDialog";
import { runTopBackDismiss } from "@/lib/platform/backDismiss";

const { t } = vi.hoisted(() => {
  const translations: Record<string, string> = {
    "sync.entityBook": "book",
    "sync.entityNote": "note",
    "sync.entityCanvas": "canvas",
    "sync.untitledItem": "Untitled {{entity}}",
    "sync.localLastModified": "Local last modified: {{date}}",
    "sync.conflictDescription":
      'The {{entity}} "{{title}}" has different versions locally and on the server.',
    "sync.deletedConflictDescription":
      'The {{entity}} "{{title}}" was deleted on another device, but it changed here since the last sync.',
  };
  const t = (key: string, vars?: Record<string, unknown>) => {
    const template = translations[key] ?? key;
    if (!vars) return template;
    return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(vars[name] ?? ""));
  };
  return { t };
});

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: vi.fn() },
  useTranslation: () => ({ t }),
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

    expect(screen.getByText(/different versions locally/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "sync.keepLocal" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "sync.useRemote" })).toBeInTheDocument();
  });

  it("offers restore or delete when the remote copy was deleted", async () => {
    const user = userEvent.setup();
    const onResolve = vi.fn();
    render(
      <ConflictDialog conflict={{ ...conflict, remoteDeleted: true }} onResolve={onResolve} />
    );

    expect(screen.getByText(/was deleted on another device/)).toBeInTheDocument();
    expect(screen.getByText("sync.remoteDeletedAt")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "sync.useRemote" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "sync.keepAndRestore" }));
    expect(onResolve).toHaveBeenLastCalledWith("push");

    screen.getByRole("button", { name: "sync.deleteHere" }).focus();
    await user.keyboard("{Enter}");
    expect(onResolve).toHaveBeenLastCalledWith("pull");
  });

  it("names an untitled item when the title is blank", () => {
    render(
      <ConflictDialog
        conflict={{ ...conflict, entityType: "canvas", entityTitle: "", bookTitle: "" }}
        onResolve={vi.fn()}
      />
    );

    expect(screen.getByText(/Untitled canvas/)).toBeInTheDocument();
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
