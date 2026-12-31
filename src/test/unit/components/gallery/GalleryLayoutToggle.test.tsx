import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { GalleryLayoutToggle } from "@/components/gallery/GalleryLayoutToggle";
import type { GalleryLayout } from "@/features/gallery";

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({
    t: (key: string) =>
      ({
        "gallery.layout.group": "Layout",
        "gallery.layout.cards": "Cards",
        "gallery.layout.small": "Small cards",
        "gallery.layout.list": "List",
      })[key] ?? key,
    i18n: { language: "en", resolvedLanguage: "en" },
  }),
}));

const onChange = vi.fn();

function Host() {
  const [layout, setLayout] = useState<GalleryLayout>("cards");
  return (
    <>
      <button type="button">Before</button>
      <GalleryLayoutToggle
        layout={layout}
        onChange={(next) => {
          onChange(next);
          setLayout(next);
        }}
      />
    </>
  );
}

describe("GalleryLayoutToggle", () => {
  it("names the group and the three layouts, with the current one pressed", () => {
    render(<Host />);

    expect(screen.getByRole("group", { name: "Layout" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cards" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Small cards" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "false");
  });

  it("changes the layout with Tab, Enter and Space only", async () => {
    const user = userEvent.setup();
    render(<Host />);

    await user.tab();
    await user.tab();
    await user.tab();
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenLastCalledWith("small");
    expect(screen.getByRole("button", { name: "Small cards" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await user.tab();
    await user.keyboard(" ");
    expect(onChange).toHaveBeenLastCalledWith("list");
    expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
  });

  it("does not report a change when the pressed layout is chosen again", async () => {
    const user = userEvent.setup();
    render(<Host />);

    await user.click(screen.getByRole("button", { name: "Cards" }));

    expect(onChange).not.toHaveBeenCalled();
  });
});
