import { useRef, useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BookStatusMenu } from "@/components/project/BookStatusMenu";
import type { BookStatus } from "@/features/books/types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string>) =>
      params?.title ? `${key} ${params.title}` : key,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

function Harness({
  status,
  onStatusChange,
}: {
  status: BookStatus;
  onStatusChange: (status: BookStatus) => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(true);
  return (
    <>
      <button ref={triggerRef} type="button">
        Trigger
      </button>
      <BookStatusMenu
        title="Night Ferry"
        status={status}
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom end"
        onStatusChange={onStatusChange}
      />
    </>
  );
}

describe("BookStatusMenu", () => {
  it("lists the four statuses and reports the one chosen with the keyboard", async () => {
    const user = userEvent.setup();
    const onStatusChange = vi.fn();
    render(<Harness status="draft" onStatusChange={onStatusChange} />);
    const list = await screen.findByRole("listbox", { name: "books.changeStatus Night Ferry" });
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(4);
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onStatusChange).toHaveBeenCalledWith("in-progress");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  });

  it("does not report the status that is already set", async () => {
    const user = userEvent.setup();
    const onStatusChange = vi.fn();
    render(<Harness status="draft" onStatusChange={onStatusChange} />);
    await screen.findByRole("listbox");
    await user.keyboard("{Enter}");
    expect(onStatusChange).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  });
});
