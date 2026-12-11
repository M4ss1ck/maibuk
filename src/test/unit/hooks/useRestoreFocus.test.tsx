import { type RefObject, useEffect, useRef, useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useRestoreFocus } from "@/hooks/useRestoreFocus";

function Harness({ unmountDialog = false }: { unmountDialog?: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = () => setIsOpen(false);

  return (
    <>
      <button ref={triggerRef} type="button" onClick={() => setIsOpen(true)}>
        Open
      </button>
      <button type="button">Elsewhere</button>
      {unmountDialog ? (
        isOpen && <Dialog triggerRef={triggerRef} onClose={close} />
      ) : (
        <Dialog triggerRef={triggerRef} isOpen={isOpen} onClose={close} />
      )}
    </>
  );
}

function Dialog({
  triggerRef,
  isOpen = true,
  onClose,
  getTarget,
}: {
  triggerRef: RefObject<HTMLButtonElement | null>;
  isOpen?: boolean;
  onClose: () => void;
  getTarget?: () => HTMLElement | null;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const trigger = triggerRef.current;
    if (trigger) trigger.disabled = true;
    return () => {
      if (trigger) trigger.disabled = false;
    };
  }, [isOpen, triggerRef]);
  useRestoreFocus(isOpen, { getTarget });

  if (!isOpen) return null;
  return (
    <div role="dialog" aria-label="Dialog">
      <button type="button" autoFocus onClick={onClose}>
        Close
      </button>
    </div>
  );
}

function RemovedTargetHarness() {
  const [isOpen, setIsOpen] = useState(false);
  const [showFirst, setShowFirst] = useState(true);
  const firstRef = useRef<HTMLButtonElement>(null);
  const secondRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        Open
      </button>
      {showFirst && (
        <button ref={firstRef} type="button">
          First
        </button>
      )}
      <button ref={secondRef} type="button">
        Second
      </button>
      <Dialog
        triggerRef={secondRef}
        isOpen={isOpen}
        onClose={() => {
          setShowFirst(false);
          setIsOpen(false);
        }}
        getTarget={() => (showFirst ? firstRef.current : secondRef.current)}
      />
    </>
  );
}

function DisabledTargetHarness() {
  const [isOpen, setIsOpen] = useState(false);
  const [customized, setCustomized] = useState(true);
  const openerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <input ref={searchRef} aria-label="Search" />
      <button ref={openerRef} type="button" disabled={!customized} onClick={() => setIsOpen(true)}>
        Reset all
      </button>
      <Dialog
        triggerRef={useRef<HTMLButtonElement>(null)}
        isOpen={isOpen}
        onClose={() => {
          setCustomized(false);
          setIsOpen(false);
        }}
        getTarget={() => (customized ? null : searchRef.current)}
      />
    </>
  );
}

function HandoffHarness() {
  const [isOpen, setIsOpen] = useState(false);
  const editorRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        Open
      </button>
      <button ref={editorRef} type="button">
        Editor
      </button>
      <Dialog
        triggerRef={editorRef}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        getTarget={() => editorRef.current}
      />
    </>
  );
}

function ClosingPopoverHarness() {
  const [isOpen, setIsOpen] = useState(false);

  useRestoreFocus(isOpen, { onlyFromBody: true });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        Open
      </button>
      {isOpen && (
        <div role="dialog" aria-label="Overlay">
          <button type="button">Inside</button>
        </div>
      )}
      <button type="button">Field</button>
    </>
  );
}

describe("useRestoreFocus", () => {
  it("restores focus to an explicit target instead of the element that opened the dialog", async () => {
    const user = userEvent.setup();
    render(<HandoffHarness />);

    await user.tab();
    expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Editor" })).toHaveFocus();
  });

  it("returns focus to the trigger once the page outside the dialog is interactive again", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open" });

    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("resolves the target again when the one captured on open is gone", async () => {
    const user = userEvent.setup();
    render(<RemovedTargetHarness />);

    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "First" })).toBeNull();
    expect(screen.getByRole("button", { name: "Second" })).toHaveFocus();
  });

  it("resolves the target again when the dialog's action disabled the one captured on open", async () => {
    const user = userEvent.setup();
    render(<DisabledTargetHarness />);

    await user.tab();
    await user.tab();
    expect(screen.getByRole("button", { name: "Reset all" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(screen.getByRole("button", { name: "Reset all" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Search" })).toHaveFocus();
  });

  it("restores focus without scrolling the page under the dialog when focusing the editor scrolls its scroller to the top and ProseMirror scrolls the caret back in from below", async () => {
    const user = userEvent.setup();
    render(<HandoffHarness />);
    const editor = screen.getByRole("button", { name: "Editor" });
    const focus = vi.spyOn(editor, "focus");

    await user.tab();
    await user.keyboard("{Enter}");
    await user.keyboard("{Enter}");

    expect(editor).toHaveFocus();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("restores focus when the dialog component itself unmounts", async () => {
    const user = userEvent.setup();
    render(<Harness unmountDialog />);
    const trigger = screen.getByRole("button", { name: "Open" });

    await user.tab();
    await user.keyboard("{Enter}");
    await user.keyboard("{Enter}");

    expect(trigger).toHaveFocus();
  });

  it("keeps focus a field outside the closing overlay took", async () => {
    const user = userEvent.setup();
    render(<ClosingPopoverHarness />);
    const trigger = screen.getByRole("button", { name: "Open" });
    const field = screen.getByRole("button", { name: "Field" });

    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    field.focus();
    await user.keyboard("{Escape}");

    expect(field).toHaveFocus();
    expect(trigger).not.toHaveFocus();
  });

  it("restores focus that fell to the body when the overlay closes", async () => {
    const user = userEvent.setup();
    render(<ClosingPopoverHarness />);

    await user.tab();
    await user.keyboard("{Enter}");
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    await user.keyboard("{Escape}");

    expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
  });
});
