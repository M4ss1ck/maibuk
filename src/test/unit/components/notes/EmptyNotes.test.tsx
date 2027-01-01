import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmptyNotes } from "@/components/notes/EmptyNotes";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

it.each(["click", "Enter"])(
  "New note asks for a Note without passing the %s event",
  async (how) => {
    const user = userEvent.setup();
    const onCreateNote = vi.fn();
    render(<EmptyNotes onCreateNote={onCreateNote} />);

    const button = screen.getByRole("button", { name: "notes.newNote" });
    if (how === "click") {
      await user.click(button);
    } else {
      await user.tab();
      expect(button).toHaveFocus();
      await user.keyboard("{Enter}");
    }

    expect(onCreateNote.mock.calls).toEqual([[]]);
  }
);
