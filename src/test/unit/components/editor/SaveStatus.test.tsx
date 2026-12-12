import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SaveStatus } from "@/components/editor/SaveStatus";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

describe("SaveStatus", () => {
  it("shows a save button when idle and calls onSave when clicked", () => {
    const onSave = vi.fn();
    render(<SaveStatus status="idle" onSave={onSave} />);

    const button = screen.getByRole("button");
    fireEvent.click(button);

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("disables the save button when disabled", () => {
    render(<SaveStatus status="idle" onSave={vi.fn()} disabled />);

    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("shows the saving indicator and no button while saving", () => {
    render(<SaveStatus status="saving" onSave={vi.fn()} />);

    expect(screen.getByText("editor.saving")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says the text is not saved after a failure and offers to retry", () => {
    const onSave = vi.fn();
    render(<SaveStatus status="error" onSave={onSave} />);

    expect(screen.getByText("editor.notSaved")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "editor.retrySave" }));

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("retries a failed save from the keyboard", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<SaveStatus status="error" onSave={onSave} />);

    await user.tab();
    expect(screen.getByRole("button", { name: "editor.retrySave" })).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");

    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("exposes pending while a save is debounced, before any status change", () => {
    const { container } = render(<SaveStatus status="idle" pending onSave={vi.fn()} />);

    expect(container.querySelector("[data-save-state]")?.getAttribute("data-save-state")).toBe(
      "pending"
    );
  });

  it("exposes idle when nothing is pending and no save is running", () => {
    const { container } = render(<SaveStatus status="idle" onSave={vi.fn()} />);

    expect(container.querySelector("[data-save-state]")?.getAttribute("data-save-state")).toBe(
      "idle"
    );
  });

  it("exposes a running save as pending and a failed save as error", () => {
    const saving = render(<SaveStatus status="saving" onSave={vi.fn()} />);
    expect(
      saving.container.querySelector("[data-save-state]")?.getAttribute("data-save-state")
    ).toBe("pending");
    saving.unmount();

    const error = render(<SaveStatus status="error" pending onSave={vi.fn()} />);
    expect(
      error.container.querySelector("[data-save-state]")?.getAttribute("data-save-state")
    ).toBe("error");
  });

  it("exposes saved only when nothing is pending", () => {
    const pending = render(<SaveStatus status="saved" pending onSave={vi.fn()} />);
    expect(
      pending.container.querySelector("[data-save-state]")?.getAttribute("data-save-state")
    ).toBe("pending");
    pending.unmount();

    const saved = render(<SaveStatus status="saved" onSave={vi.fn()} />);
    expect(
      saved.container.querySelector("[data-save-state]")?.getAttribute("data-save-state")
    ).toBe("saved");
  });

  it("shows the saved indicator when saved", () => {
    render(<SaveStatus status="saved" onSave={vi.fn()} />);

    expect(screen.getByText("editor.saved")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
